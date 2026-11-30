// Per-API-key token limit & periodic reset: pure helpers (no DB, no request objects),
// shared by the DB layer, API routes, and the SSE enforcement gate.
import {
  KEY_LIMIT_MAX_TOKENS,
  KEY_LIMIT_PERIODS,
  keyExpiredMessage,
  keyLimitExceededMessage,
} from "@/shared/constants/keyLimit.js";

export { keyExpiredMessage, keyLimitExceededMessage };

const PERIODIC_RESET_SET = new Set(["daily", "weekly", "monthly"]);

function toValidDate(now = new Date()) {
  if (now instanceof Date) {
    return Number.isNaN(now.getTime()) ? new Date() : now;
  }
  const d = new Date(now);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/**
 * Local-time start of the current reset window for periodic modes.
 * Returns null for "unlimited" and "lifetime".
 */
export function getPeriodWindowStart(resetPeriod, now = new Date()) {
  const d = toValidDate(now);
  if (resetPeriod === "daily") {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  }
  if (resetPeriod === "weekly") {
    // Monday-anchored week: Sunday (0) steps back 6 days; Mon..Sat step back (day - 1) days.
    const day = d.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMonday, 0, 0, 0, 0);
  }
  if (resetPeriod === "monthly") {
    return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
  }
  return null;
}

/**
 * ISO timestamp for the next automatic reset (local midnight boundary),
 * or null for "unlimited" / "lifetime".
 */
export function getNextPeriodResetAt(resetPeriod, now = new Date()) {
  const start = getPeriodWindowStart(resetPeriod, now);
  if (!start) return null;
  if (resetPeriod === "daily") {
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1, 0, 0, 0, 0).toISOString();
  }
  if (resetPeriod === "weekly") {
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, 0).toISOString();
  }
  if (resetPeriod === "monthly") {
    return new Date(start.getFullYear(), start.getMonth() + 1, 1, 0, 0, 0, 0).toISOString();
  }
  return null;
}

/**
 * True when a periodic key has no valid periodStart or its periodStart
 * falls before the start of the current local period window.
 */
export function needsPeriodRollover(resetPeriod, periodStart, now = new Date()) {
  if (!PERIODIC_RESET_SET.has(resetPeriod)) return false;
  const winStart = getPeriodWindowStart(resetPeriod, now);
  if (!winStart) return false;
  if (!periodStart) return true;
  const ts = typeof periodStart === "number" ? periodStart : Date.parse(periodStart);
  if (!Number.isFinite(ts)) return true;
  return ts < winStart.getTime();
}

/**
 * Compute standardized limit status object from an apiKeys DB row (or partial object).
 * Automatically reflects lazy rollover (tokensUsed = 0) if the window expired.
 */
export function computeKeyLimitStatus(row, now = new Date()) {
  const refNow = toValidDate(now);
  const rawPeriod = row?.resetPeriod;
  const resetPeriod = KEY_LIMIT_PERIODS.includes(rawPeriod) ? rawPeriod : "unlimited";

  const rawLimit = row?.tokenLimit;
  const tokenLimit = resetPeriod !== "unlimited"
    && typeof rawLimit === "number"
    && Number.isSafeInteger(rawLimit)
    && rawLimit >= 1
    ? rawLimit
    : null;

  const rolledOver = needsPeriodRollover(resetPeriod, row?.periodStart, refNow);
  const winStart = getPeriodWindowStart(resetPeriod, refNow);

  const rawUsed = Number(row?.tokensUsed);
  const tokensUsed = rolledOver
    ? 0
    : (Number.isFinite(rawUsed) && rawUsed > 0 ? Math.floor(rawUsed) : 0);

  let periodStart = null;
  if (rolledOver && winStart) {
    periodStart = winStart.toISOString();
  } else if (typeof row?.periodStart === "string" && Number.isFinite(Date.parse(row.periodStart))) {
    periodStart = new Date(Date.parse(row.periodStart)).toISOString();
  } else if (winStart) {
    periodStart = winStart.toISOString();
  }

  const lastResetAt = typeof row?.lastResetAt === "string" && Number.isFinite(Date.parse(row.lastResetAt))
    ? new Date(Date.parse(row.lastResetAt)).toISOString()
    : null;

  const nextResetAt = getNextPeriodResetAt(resetPeriod, refNow);
  const isExceeded = tokenLimit !== null && tokensUsed >= tokenLimit;
  const remainingTokens = tokenLimit !== null ? Math.max(0, tokenLimit - tokensUsed) : null;

  return {
    resetPeriod,
    tokenLimit,
    tokensUsed,
    periodStart,
    lastResetAt,
    nextResetAt,
    isExceeded,
    remainingTokens,
  };
}

/**
 * Validate client input for key limit configuration ({ resetPeriod, tokenLimit }).
 * Rejects malformed inputs rather than silently repairing wrong types.
 * @returns {{ ok: true, value: { resetPeriod: string, tokenLimit: number | null } } | { ok: false, error: string }}
 */
export function validateKeyLimitInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "limit must be an object { resetPeriod, tokenLimit }" };
  }

  const extra = Object.keys(input).filter((k) => k !== "resetPeriod" && k !== "tokenLimit");
  if (extra.length > 0) {
    return { ok: false, error: `limit: unexpected field(s) ${extra.join(", ")}` };
  }

  if (typeof input.resetPeriod !== "string" || !KEY_LIMIT_PERIODS.includes(input.resetPeriod)) {
    return {
      ok: false,
      error: `limit.resetPeriod must be one of: ${KEY_LIMIT_PERIODS.join(", ")}`,
    };
  }

  if (input.resetPeriod === "unlimited") {
    if (input.tokenLimit !== undefined && input.tokenLimit !== null) {
      return { ok: false, error: "limit.tokenLimit must be null when resetPeriod is unlimited" };
    }
    return { ok: true, value: { resetPeriod: "unlimited", tokenLimit: null } };
  }

  if (
    typeof input.tokenLimit !== "number"
    || !Number.isSafeInteger(input.tokenLimit)
    || input.tokenLimit < 1
    || input.tokenLimit > KEY_LIMIT_MAX_TOKENS
  ) {
    return {
      ok: false,
      error: "limit.tokenLimit must be a positive safe integer",
    };
  }

  return {
    ok: true,
    value: { resetPeriod: input.resetPeriod, tokenLimit: input.tokenLimit },
  };
}

/**
 * Normalize a key expiration timestamp to an ISO-8601 UTC string, or null.
 */
export function normalizeExpiresAt(expiresAt) {
  if (expiresAt == null || expiresAt === "") return null;
  if (typeof expiresAt === "string") {
    const ts = Date.parse(expiresAt);
    if (Number.isFinite(ts)) {
      return new Date(ts).toISOString();
    }
  }
  return null;
}

/**
 * True when an API key has a valid expiration timestamp at or before `now`.
 */
export function isApiKeyExpired(expiresAt, now = new Date()) {
  if (!expiresAt || typeof expiresAt !== "string") return false;
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return false;
  return toValidDate(now).getTime() >= ts;
}

/**
 * Validate client input for key expiration (`expiresAt`: ISO date string or null).
 * @param {unknown} input
 * @param {{ allowPast?: boolean, now?: Date | string | number }} [options]
 * @returns {{ ok: true, value: string | null } | { ok: false, error: string }}
 */
export function validateKeyExpiresAtInput(input, options = {}) {
  const { allowPast = false, now = new Date() } = options;
  if (input === null) return { ok: true, value: null };
  if (typeof input !== "string" || !input.trim()) {
    return { ok: false, error: "expiresAt must be an ISO date string or null" };
  }
  const ts = Date.parse(input);
  if (!Number.isFinite(ts)) {
    return { ok: false, error: "expiresAt must be a valid date string or null" };
  }
  if (!allowPast && ts <= toValidDate(now).getTime()) {
    return { ok: false, error: "expiresAt must be in the future" };
  }
  return { ok: true, value: new Date(ts).toISOString() };
}
