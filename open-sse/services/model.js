import REGISTRY from "../providers/registry/index.js";
import { splitProviderAccountTag } from "../../src/shared/utils/accountIsolation.js";

// Alias→id derived from registry single-source: id→id, alias→id, aliases[]→id.
// Media-only providers without a registry transport entry keep explicit aliases here.
const MEDIA_ONLY_ALIASES = {
  el: "elevenlabs",
  jina: "jina-ai",
  "jina-ai": "jina-ai",
  polly: "aws-polly",
  "aws-polly": "aws-polly",
};

const ALIAS_TO_PROVIDER_ID = { ...MEDIA_ONLY_ALIASES };
for (const entry of REGISTRY) {
  ALIAS_TO_PROVIDER_ID[entry.id] = entry.id;
  if (entry.alias) ALIAS_TO_PROVIDER_ID[entry.alias] = entry.id;
  for (const a of entry.aliases || []) ALIAS_TO_PROVIDER_ID[a] = entry.id;
}

const BUILTIN_MODEL_ALIASES = {
  "grok-build": "gcli/grok-build",
};

/**
 * Resolve provider alias to provider ID
 */
export function resolveProviderAlias(aliasOrId) {
  return ALIAS_TO_PROVIDER_ID[aliasOrId] || aliasOrId;
}

function withNullAccountTag(result) {
  Object.defineProperty(result, "accountTag", {
    value: null,
    enumerable: false,
    configurable: true,
  });
  return result;
}

/**
 * Parse model string: "alias/model", "provider/model", "provider@tag/model", or just alias
 */
export function parseModel(modelStr) {
  if (!modelStr) {
    return withNullAccountTag({ provider: null, model: null, isAlias: false, providerAlias: null });
  }

  // Check if standard format: provider/model or alias/model or provider@tag/model
  if (modelStr.includes("/")) {
    const firstSlash = modelStr.indexOf("/");
    const rawProviderPart = modelStr.slice(0, firstSlash);
    const model = modelStr.slice(firstSlash + 1);
    const { providerAlias, accountTag, hasAccountTag } = splitProviderAccountTag(rawProviderPart);
    const provider = resolveProviderAlias(providerAlias);
    if (hasAccountTag) {
      return { provider, model, isAlias: false, providerAlias, accountTag };
    }
    return withNullAccountTag({ provider, model, isAlias: false, providerAlias });
  }

  // Alias format (model alias, not provider alias)
  return withNullAccountTag({
    provider: null,
    model: modelStr,
    isAlias: true,
    providerAlias: null,
  });
}

/**
 * Resolve model alias from aliases object
 * Format: { "alias": "provider/model" | "provider@tag/model" }
 */
export function resolveModelAliasFromMap(alias, aliases) {
  if (!aliases) return null;

  // Check if alias exists
  const resolved = aliases[alias];
  if (!resolved) return null;

  // Resolved value is "provider/model" or "provider@tag/model" format
  if (typeof resolved === "string" && resolved.includes("/")) {
    const firstSlash = resolved.indexOf("/");
    const rawProviderPart = resolved.slice(0, firstSlash);
    const { providerAlias, accountTag, hasAccountTag } = splitProviderAccountTag(rawProviderPart);
    return {
      provider: resolveProviderAlias(providerAlias),
      model: resolved.slice(firstSlash + 1),
      ...(hasAccountTag ? { accountTag } : {}),
    };
  }

  // Or object { provider, model, accountTag? }
  if (typeof resolved === "object" && resolved.provider && resolved.model) {
    const { providerAlias, accountTag: parsedTag, hasAccountTag } = splitProviderAccountTag(String(resolved.provider));
    const explicitTag = resolved.accountTag !== undefined && resolved.accountTag !== null
      ? String(resolved.accountTag).trim().toLowerCase()
      : null;
    const finalTag = hasAccountTag ? parsedTag : explicitTag;
    return {
      provider: resolveProviderAlias(providerAlias),
      model: resolved.model,
      ...(finalTag !== null && finalTag !== undefined ? { accountTag: finalTag } : {}),
    };
  }

  return null;
}

/**
 * Get full model info (parse or resolve)
 * @param {string} modelStr - Model string
 * @param {object|function} aliasesOrGetter - Aliases object or async function to get aliases
 */
export async function getModelInfoCore(modelStr, aliasesOrGetter) {
  const parsed = parseModel(modelStr);

  if (!parsed.isAlias) {
    return {
      provider: parsed.provider,
      model: parsed.model,
      ...(parsed.accountTag !== null && parsed.accountTag !== undefined
        ? { accountTag: parsed.accountTag }
        : {}),
    };
  }

  // Get aliases (from object or function)
  const aliases =
    typeof aliasesOrGetter === "function"
      ? await aliasesOrGetter()
      : aliasesOrGetter;

  // Resolve alias
  const resolved =
    resolveModelAliasFromMap(parsed.model, aliases) ||
    resolveModelAliasFromMap(parsed.model, BUILTIN_MODEL_ALIASES);
  if (resolved) {
    return resolved;
  }

  // Fallback: infer provider from model name prefix
  return {
    provider: inferProviderFromModelName(parsed.model),
    model: parsed.model,
  };
}

// Config-driven prefix → provider inference (first match wins, fallback "openai").
const MODEL_PREFIX_PROVIDERS = [
  // Codex CLI sends this bare virtual model for auto-review - keep it on OAuth Codex (#1398).
  [/^codex-auto-review$/, "codex"],
  // Codex-only GPT model slugs: present in backend-api/codex/models but not on the
  // OpenAI API.  Without these rules a bare model id (e.g. "gpt-5.6-terra" from the
  // Codex CLI /model picker) resolves to provider "openai", which 404s for users that
  // only have a Codex OAuth account and no OpenAI API key (#4405).
  // Ranges covered: gpt-5.x, gpt-6.x, gpt-daybreak-*, gpt-reserve* — all are
  // Codex-backend models.  Plain "gpt-4*" / "gpt-3.5*" / "gpt-4o*" fall through to
  // the generic gpt-* → openai rule below.
  [/^gpt-[56]\./, "codex"],
  [/^gpt-6-/, "codex"],
  [/^gpt-daybreak-/, "codex"],
  [/^gpt-reserve/, "codex"],
  [/^claude-/, "anthropic"],
  // Bedrock inference profile IDs: us.anthropic.*, global.anthropic.*, eu.anthropic.*, etc.
  // Claude Code stores the Bedrock model ID directly (e.g. us.anthropic.claude-sonnet-4-6),
  // so bare usage without a provider/ prefix must route to bedrock, not fall through to openai.
  [/^(us|eu|ap|global)\.(anthropic|meta|amazon|mistral|xai)\./, "bedrock"],
  [/^gemini-/, "gemini"],
  [/^gpt-/, "openai"],
  [/^o[134]/, "openai"],
  [/^deepseek-/, "openrouter"],
];

/**
 * Infer provider from model name prefix
 * Used as fallback when no provider prefix or alias is given
 */
function inferProviderFromModelName(modelName) {
  if (!modelName) return "openai";
  const m = modelName.toLowerCase();
  return MODEL_PREFIX_PROVIDERS.find(([re]) => re.test(m))?.[1] || "openai";
}
