import {
  KEY_EXPIRATION_PRESET_DAYS,
  KEY_LIMIT_MAX_TOKENS,
  KEY_LIMIT_PERIODS,
  TOKENS_PER_MILLION,
} from "@/shared/constants/keyLimit";

export const MILLION_PRESETS = [0.5, 1, 2, 5, 10, 50];

export const EXPIRATION_PRESETS = KEY_EXPIRATION_PRESET_DAYS.map((days) => ({
  value: `${days}d`,
  days,
  label: `${days}D`,
}));

export const EXPIRATION_MODES = [
  "never",
  ...EXPIRATION_PRESETS.map((preset) => preset.value),
  "custom",
];

export const LIMIT_PERIOD_META = {
  unlimited: {
    value: "unlimited",
    label: "Unlimited",
    icon: "all_inclusive",
    shortDesc: "No limit",
    scheduleText: "No token limit — requests will not be blocked by token quota.",
  },
  daily: {
    value: "daily",
    label: "Daily",
    icon: "today",
    shortDesc: "Resets daily at 00:00",
    scheduleText: "Resets daily at 00:00",
  },
  weekly: {
    value: "weekly",
    label: "Weekly",
    icon: "date_range",
    shortDesc: "Resets weekly (Mon 00:00)",
    scheduleText: "Resets weekly (Mon 00:00)",
  },
  monthly: {
    value: "monthly",
    label: "Monthly",
    icon: "calendar_month",
    shortDesc: "Resets monthly (day 1, 00:00)",
    scheduleText: "Resets monthly (day 1, 00:00)",
  },
  lifetime: {
    value: "lifetime",
    label: "Lifetime",
    icon: "hourglass_top",
    shortDesc: "Manual reset only",
    scheduleText: "Lifetime total (manual reset only)",
  },
};

export const LIMIT_PERIOD_OPTIONS = [
  LIMIT_PERIOD_META.unlimited,
  LIMIT_PERIOD_META.daily,
  LIMIT_PERIOD_META.weekly,
  LIMIT_PERIOD_META.monthly,
  LIMIT_PERIOD_META.lifetime,
];

/**
 * Convert an integer token count into a human-friendly Million (M) input string
 * without scientific notation (e.g. 1_000_000 -> "1", 500_000 -> "0.5", 1 -> "0.000001").
 */
export function tokensToMillionsString(tokenLimit) {
  if (typeof tokenLimit !== "number" || !Number.isFinite(tokenLimit) || tokenLimit <= 0) {
    return "1";
  }
  const millions = tokenLimit / TOKENS_PER_MILLION;
  const trimmed = millions.toFixed(6).replace(/\.?0+$/, "");
  return trimmed || "0.000001";
}

/**
 * Compact Million shorthand label for display badges (e.g. 1_000_000 -> "1M", 500_000 -> "0.5M").
 */
export function formatMillionLabel(tokenLimit) {
  if (typeof tokenLimit !== "number" || !Number.isFinite(tokenLimit) || tokenLimit <= 0) {
    return "";
  }
  const millions = tokenLimit / TOKENS_PER_MILLION;
  if (millions >= 0.01) {
    return `${Number(millions.toFixed(2))}M`;
  }
  return `${tokensToMillionsString(tokenLimit)}M`;
}

/**
 * Validate client-side limit input in Million tokens and build the API payload.
 */
export function parseAndValidateLimitInput(resetPeriod, millionsInput) {
  if (!KEY_LIMIT_PERIODS.includes(resetPeriod)) {
    return { ok: false, error: "Please select a valid reset period." };
  }

  if (resetPeriod === "unlimited") {
    return {
      ok: true,
      limit: { resetPeriod: "unlimited", tokenLimit: null },
      tokenLimit: null,
    };
  }

  const trimmed = String(millionsInput ?? "").trim();
  if (!trimmed) {
    return { ok: false, error: "Please enter a token limit in millions (e.g. 1 for 1M)." };
  }

  const parsed = Number(trimmed);
  if (!/^(?:-?\d+\.?\d*|-?\.\d+)$/.test(trimmed) || !Number.isFinite(parsed)) {
    return { ok: false, error: "Enter a valid number (e.g. 0.5, 1, or 2.5)." };
  }

  if (parsed <= 0) {
    return { ok: false, error: "Token limit must be greater than 0." };
  }

  const tokenLimit = Math.round(parsed * TOKENS_PER_MILLION);
  if (!Number.isSafeInteger(tokenLimit) || tokenLimit < 1) {
    return { ok: false, error: "Token limit must equal at least 1 token." };
  }

  if (tokenLimit > KEY_LIMIT_MAX_TOKENS) {
    return { ok: false, error: "Token limit exceeds the maximum supported value." };
  }

  return {
    ok: true,
    limit: { resetPeriod, tokenLimit },
    tokenLimit,
  };
}

/**
 * Format ISO timestamp for next periodic reset as compact local time (e.g. "Resets Dec 1, 00:00").
 */
export function formatNextResetLabel(nextResetAt) {
  if (!nextResetAt) return null;
  const date = new Date(nextResetAt);
  if (Number.isNaN(date.getTime())) return null;

  try {
    const formatted = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date);
    return `Resets ${formatted}`;
  } catch {
    return null;
  }
}

/**
 * Normalize an API key's `limit` object into display-ready usage metrics.
 */
export function getLimitUsageMetrics(limit) {
  const rawPeriod = limit?.resetPeriod;
  const resetPeriod = KEY_LIMIT_PERIODS.includes(rawPeriod) ? rawPeriod : "unlimited";
  const tokenLimit = typeof limit?.tokenLimit === "number" && limit.tokenLimit > 0
    ? limit.tokenLimit
    : null;
  const tokensUsed = typeof limit?.tokensUsed === "number" && Number.isFinite(limit.tokensUsed) && limit.tokensUsed > 0
    ? Math.floor(limit.tokensUsed)
    : 0;
  const isLimited = resetPeriod !== "unlimited" && tokenLimit !== null;
  const rawPct = isLimited ? (tokensUsed / tokenLimit) * 100 : 0;
  const clampedPct = isLimited ? Math.min(100, Math.max(0, rawPct)) : 0;
  const isExceeded = Boolean(limit?.isExceeded) || (isLimited && tokensUsed >= tokenLimit);
  const isNearLimit = isLimited && !isExceeded && rawPct >= 80;
  const remainingTokens = isLimited
    ? (typeof limit?.remainingTokens === "number"
        ? Math.max(0, limit.remainingTokens)
        : Math.max(0, tokenLimit - tokensUsed))
    : null;

  let pctLabel = "0";
  if (isLimited && rawPct > 0) {
    if (rawPct >= 100) {
      pctLabel = String(Math.round(rawPct));
    } else if (rawPct < 0.1) {
      pctLabel = "<0.1";
    } else {
      pctLabel = String(Number(rawPct.toFixed(1)));
    }
  }

  return {
    resetPeriod,
    tokenLimit,
    tokensUsed,
    isLimited,
    rawPct,
    clampedPct,
    pctLabel,
    isExceeded,
    isNearLimit,
    remainingTokens,
    nextResetAt: limit?.nextResetAt || null,
  };
}

function toValidDate(dateLike = new Date()) {
  if (dateLike instanceof Date) {
    return Number.isNaN(dateLike.getTime()) ? new Date() : dateLike;
  }
  const parsed = new Date(dateLike);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function parseLocalDateParts(dateStr) {
  if (typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year
    || check.getMonth() !== month - 1
    || check.getDate() !== day
  ) {
    return null;
  }

  return {
    year,
    month,
    day,
    normalized: trimmed,
  };
}

/**
 * Convert a Date or ISO timestamp into local YYYY-MM-DD for <input type="date">.
 */
export function toLocalDateInputValue(dateLike) {
  if (dateLike == null || dateLike === "") return "";
  if (typeof dateLike === "string") {
    const trimmed = dateLike.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return parseLocalDateParts(trimmed)?.normalized || "";
    }
  }
  const date = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Add N local calendar days to baseDate and return local YYYY-MM-DD.
 */
export function addDaysToLocalDateInput(days, baseDate = new Date()) {
  const ref = toValidDate(baseDate);
  const offset = Number.isFinite(Number(days)) ? Math.trunc(Number(days)) : 0;
  const target = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + offset);
  return toLocalDateInputValue(target);
}

/**
 * Convert a local YYYY-MM-DD calendar date to local end-of-day (23:59:59.999) ISO UTC string.
 */
export function localDateInputToEndOfDayIso(dateStr) {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) return null;
  const localEndOfDay = new Date(parts.year, parts.month - 1, parts.day, 23, 59, 59, 999);
  if (Number.isNaN(localEndOfDay.getTime())) return null;
  return localEndOfDay.toISOString();
}

/**
 * Detect whether a YYYY-MM-DD local date matches one of the 7D / 14D / 28D presets.
 */
export function detectExpiryPreset(dateStr, baseDate = new Date()) {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) return "custom";
  for (const preset of EXPIRATION_PRESETS) {
    if (addDaysToLocalDateInput(preset.days, baseDate) === parts.normalized) {
      return preset.value;
    }
  }
  return "custom";
}

/**
 * Validate client-side key expiration mode & calendar date input and build the API expiresAt value.
 * Preserves initialExpiresAt verbatim in edit mode when the calendar date is unchanged.
 */
export function parseAndValidateExpiryInput(mode, dateStr, options = {}) {
  const { initialExpiresAt = null, initialDateInput, now = new Date() } = options || {};

  if (!EXPIRATION_MODES.includes(mode)) {
    return { ok: false, error: "Please select a valid expiration option." };
  }

  if (mode === "never") {
    return { ok: true, expiresAt: null };
  }

  const parts = parseLocalDateParts(String(dateStr ?? ""));
  if (!parts) {
    return { ok: false, error: "Please select a valid expiration date." };
  }

  const hasValidInitial = typeof initialExpiresAt === "string"
    && initialExpiresAt.trim() !== ""
    && Number.isFinite(Date.parse(initialExpiresAt));
  const resolvedInitialDate = initialDateInput !== undefined
    ? (parseLocalDateParts(String(initialDateInput ?? ""))?.normalized || "")
    : (hasValidInitial ? toLocalDateInputValue(initialExpiresAt) : "");

  if (hasValidInitial && resolvedInitialDate && parts.normalized === resolvedInitialDate) {
    return { ok: true, expiresAt: initialExpiresAt };
  }

  const refNow = toValidDate(now);
  const todayStr = toLocalDateInputValue(refNow);
  if (parts.normalized < todayStr) {
    return { ok: false, error: "Expiration date cannot be in the past." };
  }

  const iso = localDateInputToEndOfDayIso(parts.normalized);
  if (!iso || Date.parse(iso) <= refNow.getTime()) {
    return { ok: false, error: "Expiration time must be in the future. Pick tomorrow or a later date." };
  }

  return { ok: true, expiresAt: iso };
}

/**
 * Normalize an API key's expiration timestamp into display-ready status metrics.
 */
export function getKeyExpiryMetrics(expiresAt, isExpiredFlag = false, now = new Date()) {
  const refNow = toValidDate(now);
  const parsedTs = typeof expiresAt === "string" && expiresAt.trim()
    ? Date.parse(expiresAt)
    : NaN;

  if (!Number.isFinite(parsedTs)) {
    return {
      hasExpiry: false,
      expiresAt: null,
      isExpired: false,
      isExpiringSoon: false,
      daysRemaining: null,
      formattedDate: null,
      formattedDateTime: null,
      countdownText: "Never expires",
    };
  }

  const expDate = new Date(parsedTs);
  const isExpired = Boolean(isExpiredFlag) || refNow.getTime() >= parsedTs;

  const todayUtcDay = Date.UTC(refNow.getFullYear(), refNow.getMonth(), refNow.getDate());
  const expUtcDay = Date.UTC(expDate.getFullYear(), expDate.getMonth(), expDate.getDate());
  const calendarDayDiff = Math.round((expUtcDay - todayUtcDay) / 86_400_000);

  const daysRemaining = isExpired ? 0 : Math.max(0, calendarDayDiff);
  const isExpiringSoon = !isExpired && daysRemaining <= 3;

  let formattedDate = null;
  let formattedDateTime = null;
  try {
    formattedDate = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(expDate);
    const formattedTime = new Intl.DateTimeFormat(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(expDate);
    formattedDateTime = `${formattedDate} at ${formattedTime}`;
  } catch {
    formattedDate = toLocalDateInputValue(expDate) || expDate.toISOString().slice(0, 10);
    formattedDateTime = formattedDate;
  }

  let countdownText;
  if (isExpired) {
    if (calendarDayDiff === 0) {
      countdownText = "expired today";
    } else if (calendarDayDiff === -1) {
      countdownText = "expired 1 day ago";
    } else if (calendarDayDiff < -1) {
      countdownText = `expired ${Math.abs(calendarDayDiff)} days ago`;
    } else {
      countdownText = "expired";
    }
  } else if (daysRemaining === 0) {
    countdownText = "expires today";
  } else if (daysRemaining === 1) {
    countdownText = "in 1 day";
  } else {
    countdownText = `in ${daysRemaining} days`;
  }

  return {
    hasExpiry: true,
    expiresAt: expDate.toISOString(),
    isExpired,
    isExpiringSoon,
    daysRemaining,
    formattedDate,
    formattedDateTime,
    countdownText,
  };
}
