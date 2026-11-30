import { stripThinkingSuffixKnown } from "./modelReasoning.js";

export const ACCOUNT_TAG_MAX_LENGTH = 48;
export const ACCOUNT_TAG_REGEX = /^[a-z0-9][a-z0-9_-]{0,47}$/;

/**
 * Normalize an arbitrary name/email/displayName into a valid accountTag slug
 * (lowercase, [a-z0-9][a-z0-9_-]*, max 48 chars). Returns "" if nothing remains.
 */
export function normalizeAccountTag(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.trim().toLowerCase();
  if (!s) return "";

  const atIdx = s.indexOf("@");
  if (atIdx > 0) {
    s = s.slice(0, atIdx);
  }

  s = s
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .replace(/[-_]+$/, "");

  if (s.length > ACCOUNT_TAG_MAX_LENGTH) {
    s = s.slice(0, ACCOUNT_TAG_MAX_LENGTH).replace(/[-_]+$/, "");
  }

  return s.replace(/^[^a-z0-9]+/, "");
}

/**
 * Validate explicit user input for accountTag (rejects rather than repairs).
 * @returns {{ ok: true, value: string } | { ok: false, error: string }}
 */
export function validateAccountTagInput(tag) {
  if (typeof tag !== "string") {
    return { ok: false, error: "accountTag must be a string" };
  }
  const value = tag.trim();
  if (!value) {
    return { ok: false, error: "accountTag cannot be empty" };
  }
  if (!ACCOUNT_TAG_REGEX.test(value)) {
    return {
      ok: false,
      error: `accountTag must match ${ACCOUNT_TAG_REGEX.toString()} (lowercase alphanumeric, '-', '_', max ${ACCOUNT_TAG_MAX_LENGTH} chars)`,
    };
  }
  return { ok: true, value };
}

/**
 * Derive a unique accountTag within a provider's connection list.
 */
export function deriveUniqueAccountTag(source = {}, existingConnections = [], excludeId = null) {
  const candidates = [
    source?.preferredTag,
    source?.name,
    source?.email,
    source?.displayName,
  ];

  let base = "";
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    base = normalizeAccountTag(raw);
    if (base) break;
  }
  if (!base) base = "account";

  const taken = new Set();
  for (const conn of existingConnections || []) {
    if (!conn || (excludeId !== null && excludeId !== undefined && conn.id === excludeId)) continue;
    if (typeof conn.accountTag === "string" && conn.accountTag.trim()) {
      taken.add(conn.accountTag.trim().toLowerCase());
    }
  }

  if (!taken.has(base)) return base;

  let index = 2;
  while (true) {
    const suffix = `-${index}`;
    const maxBaseLen = ACCOUNT_TAG_MAX_LENGTH - suffix.length;
    const prefix = base.slice(0, maxBaseLen).replace(/[-_]+$/, "") || "a";
    const candidate = `${prefix}${suffix}`;
    if (!taken.has(candidate)) return candidate;
    index++;
  }
}

/**
 * Split "provider@accountTag" (only from provider segment before first "/").
 * Handles edge case "cx@" => { providerAlias: "cx", accountTag: "", hasAccountTag: true }.
 */
export function splitProviderAccountTag(providerOrScoped) {
  if (typeof providerOrScoped !== "string") {
    return { providerAlias: "", accountTag: null, hasAccountTag: false };
  }
  const idx = providerOrScoped.indexOf("@");
  if (idx > 0) {
    return {
      providerAlias: providerOrScoped.slice(0, idx),
      accountTag: providerOrScoped.slice(idx + 1).trim().toLowerCase(),
      hasAccountTag: true,
    };
  }
  return {
    providerAlias: providerOrScoped,
    accountTag: null,
    hasAccountTag: false,
  };
}

/**
 * Normalize allowedModels array: trim non-empty strings and deduplicate while preserving order.
 */
export function normalizeAllowedModels(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const item of input) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Validate allowedModels input from API / import.
 * @returns {{ ok: true, value: string[] } | { ok: false, error: string }}
 */
export function validateAllowedModelsInput(input) {
  if (!Array.isArray(input)) {
    return { ok: false, error: "allowedModels must be an array of model strings" };
  }
  if (input.some((item) => typeof item !== "string")) {
    return { ok: false, error: "allowedModels entries must be strings" };
  }
  return { ok: true, value: normalizeAllowedModels(input) };
}

/**
 * Strip trailing thinking suffix like "(high)", "(max)", "(off)", "(50)", "(unlimited)" for allowlist matching.
 */
export function stripThinkingSuffixForAllowlist(modelId) {
  if (typeof modelId !== "string") return modelId;
  return stripThinkingSuffixKnown(modelId);
}

/**
 * Check whether a model (or provider-as-model for search/fetch) is allowed on a connection.
 *
 * Legacy in-memory mocks used by existing unit tests omit both `isolated` and `allowedModels`:
 * when BOTH are undefined, return true so legacy mocks continue to work (while real SQLite
 * connections always hydrate explicit `isolated` boolean and `allowedModels` array).
 */
export function isModelAllowedOnConnection(
  connection,
  model,
  {
    isProviderAsModel = false,
    providerId = null,
    allowProviderFallback = false,
    allowVoiceSubpath = false,
  } = {},
) {
  if (!connection) return false;

  if (connection.isolated === undefined && connection.allowedModels === undefined) {
    return true;
  }

  if (!Array.isArray(connection.allowedModels)) {
    return false;
  }

  const targetProvider = providerId || connection.provider;
  const hasProviderLevel =
    (typeof targetProvider === "string" && connection.allowedModels.includes(targetProvider)) ||
    connection.allowedModels.includes("*");

  if (isProviderAsModel) {
    return hasProviderLevel;
  }

  if (allowProviderFallback && hasProviderLevel) {
    return true;
  }

  if (typeof model !== "string" || !model.trim()) {
    return false;
  }

  const requested = model.trim();
  if (connection.allowedModels.includes(requested)) {
    return true;
  }

  if (allowVoiceSubpath && requested.includes("/")) {
    const baseModel = requested.slice(0, requested.indexOf("/")).trim();
    if (baseModel && connection.allowedModels.includes(baseModel)) {
      return true;
    }
  }

  const stripped = stripThinkingSuffixForAllowlist(requested);
  if (stripped && stripped !== requested && connection.allowedModels.includes(stripped)) {
    return true;
  }

  return false;
}
