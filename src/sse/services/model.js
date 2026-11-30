// Re-export from open-sse with localDb integration
import { getModelAliases, getComboByName, getProviderNodes, getProviderConnections } from "@/lib/localDb";
import { parseModel as parseModelCore, resolveModelAliasFromMap, getModelInfoCore } from "open-sse/services/model.js";
import REGISTRY from "open-sse/providers/registry/index.js";
import { isModelAllowedOnConnection } from "@/shared/utils/accountIsolation.js";

// Local provider alias overrides (HMR-friendly, applied on top of open-sse map)
const LOCAL_PROVIDER_ALIASES = {
  xmtp: "xiaomi-tokenplan",
  "xiaomi-tokenplan": "xiaomi-tokenplan",
};

const RESERVED_PROVIDER_PREFIXES = new Set(Object.keys(LOCAL_PROVIDER_ALIASES));
for (const entry of REGISTRY) {
  RESERVED_PROVIDER_PREFIXES.add(entry.id);
  if (entry.alias) RESERVED_PROVIDER_PREFIXES.add(entry.alias);
  for (const alias of entry.aliases || []) RESERVED_PROVIDER_PREFIXES.add(alias);
}

export function parseModel(modelStr) {
  const parsed = parseModelCore(modelStr);
  if (parsed?.providerAlias && LOCAL_PROVIDER_ALIASES[parsed.providerAlias]) {
    const next = { ...parsed, provider: LOCAL_PROVIDER_ALIASES[parsed.providerAlias] };
    if (parsed.accountTag === null) {
      Object.defineProperty(next, "accountTag", {
        value: null,
        enumerable: false,
        configurable: true,
      });
    }
    return next;
  }
  return parsed;
}

/**
 * Resolve model alias from localDb
 */
export async function resolveModelAlias(alias) {
  const aliases = await getModelAliases();
  return resolveModelAliasFromMap(alias, aliases);
}

async function resolveProviderNodeByPrefix(providerPrefix, model, accountTag) {
  if (!providerPrefix || RESERVED_PROVIDER_PREFIXES.has(providerPrefix)) return null;
  const tagProp = accountTag !== null && accountTag !== undefined ? { accountTag } : {};

  const openaiNodes = await getProviderNodes({ type: "openai-compatible" });
  const matchedOpenAI = openaiNodes.find((node) => node.prefix === providerPrefix);
  if (matchedOpenAI) {
    return { provider: matchedOpenAI.id, model, ...tagProp };
  }

  const anthropicNodes = await getProviderNodes({ type: "anthropic-compatible" });
  const matchedAnthropic = anthropicNodes.find((node) => node.prefix === providerPrefix);
  if (matchedAnthropic) {
    return { provider: matchedAnthropic.id, model, ...tagProp };
  }

  const embeddingNodes = await getProviderNodes({ type: "custom-embedding" });
  const matchedEmbedding = embeddingNodes.find((node) => node.prefix === providerPrefix);
  if (matchedEmbedding) {
    return { provider: matchedEmbedding.id, model, ...tagProp };
  }

  return null;
}

/**
 * Get full model info (parse or resolve)
 */
export async function getModelInfo(modelStr) {
  const parsed = parseModel(modelStr);

  if (!parsed.isAlias) {
    const tagProp = parsed.accountTag !== null && parsed.accountTag !== undefined
      ? { accountTag: parsed.accountTag }
      : {};
    // Provider-node prefixes are user-defined. They must not override built-in
    // provider ids/aliases such as `cf`, `cloudflare-ai`, `openai`, or `hf`.
    const matchedNode = await resolveProviderNodeByPrefix(parsed.providerAlias, parsed.model, parsed.accountTag);
    if (matchedNode) {
      return matchedNode;
    }
    return {
      provider: parsed.provider,
      model: parsed.model,
      ...tagProp,
    };
  }

  // Check if this is a combo name before resolving as alias
  // This prevents combo names from being incorrectly routed to providers
  const combo = await getComboByName(parsed.model);
  if (combo) {
    // Return null provider to signal this should be handled as combo
    // The caller (handleChat) will detect this and handle it as combo
    return { provider: null, model: parsed.model };
  }

  const resolved = await getModelInfoCore(modelStr, getModelAliases);
  if (resolved?.provider) {
    if (LOCAL_PROVIDER_ALIASES[resolved.provider]) {
      resolved.provider = LOCAL_PROVIDER_ALIASES[resolved.provider];
    } else {
      const matchedNode = await resolveProviderNodeByPrefix(resolved.provider, resolved.model, resolved.accountTag);
      if (matchedNode) return matchedNode;
    }
  }
  return fallbackToClaudeOAuth(resolved);
}

/**
 * Check if model is a combo and get models list
 * @returns {Promise<string[]|null>} Array of models or null if not a combo
 */
export async function getComboModels(modelStr) {
  // Only check if it's not in provider/model format
  if (modelStr.includes("/")) return null;

  const combo = await getComboByName(modelStr);
  if (combo && combo.models && combo.models.length > 0) {
    return combo.models;
  }
  return null;
}

// A bare `claude-*` id infers provider "anthropic" (API key). When no anthropic
// connection is active but a Claude OAuth connection is, use "claude" instead of
// failing with "No active credentials for provider: anthropic" (same idea as the
// Codex-only gpt-* rules in open-sse/services/model.js).
async function fallbackToClaudeOAuth(info) {
  if (info?.provider !== "anthropic") return info;
  if (info?.accountTag !== undefined && info?.accountTag !== null) return info;
  const hasActiveUsable = async (provider) => {
    const connections = await getProviderConnections({ provider, isActive: true });
    return connections.some((c) => c.isolated !== true && isModelAllowedOnConnection(c, info.model));
  };
  if (await hasActiveUsable("anthropic")) return info;
  if (!(await hasActiveUsable("claude"))) return info;
  return { ...info, provider: "claude" };
}
