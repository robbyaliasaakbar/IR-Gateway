// Per-API-key token limit & periodic reset: shared constants.
// Used by pure helpers, DB repos, the /api/keys routes, and the SSE enforcement gate.

export const KEY_LIMIT_PERIODS = Object.freeze([
  "unlimited",
  "lifetime",
  "daily",
  "weekly",
  "monthly",
]);

export const TOKENS_PER_MILLION = 1_000_000;

export const KEY_LIMIT_MAX_TOKENS = Number.MAX_SAFE_INTEGER;

export const KEY_LIMIT_UNLIMITED = Object.freeze({
  resetPeriod: "unlimited",
  tokenLimit: null,
});

export const KEY_EXPIRATION_PRESET_DAYS = Object.freeze([7, 14, 28]);

/**
 * Safe client-facing 401 error message for expired API keys.
 * Never includes the raw API key or key name.
 */
export function keyExpiredMessage(expiresAt) {
  if (expiresAt) {
    return `API key expired at ${expiresAt}.`;
  }
  return "API key expired.";
}

/**
 * Safe client-facing 429 error message.
 * Never includes the raw API key or key name.
 */
export function keyLimitExceededMessage(limit) {
  const period = limit?.resetPeriod;
  const tokenLimit = limit?.tokenLimit;
  const tokensUsed = limit?.tokensUsed ?? 0;

  if (period === "lifetime" && tokenLimit != null) {
    return `API key token limit exceeded (${tokensUsed}/${tokenLimit} lifetime tokens used).`;
  }
  if ((period === "daily" || period === "weekly" || period === "monthly") && tokenLimit != null) {
    const resetSuffix = limit?.nextResetAt ? ` Resets at ${limit.nextResetAt}.` : "";
    return `API key token limit exceeded (${tokensUsed}/${tokenLimit} ${period} tokens used).${resetSuffix}`;
  }
  return "API key token limit exceeded.";
}
