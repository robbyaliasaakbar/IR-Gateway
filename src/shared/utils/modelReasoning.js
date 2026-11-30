import {
  CUSTOM_REASONING_SCHEMAS,
  PROBE_STATUS_SET,
  REASONING_BEHAVIOR_SET,
  REASONING_DEFAULT_OFF_KEYWORD,
  REASONING_DISCRETE_LEVEL_SET,
  REASONING_OFF_KEYWORDS,
  REASONING_OFF_STRING_SET,
  REASONING_SCHEMA_SET,
  REASONING_UNLIMITED_MODE_SET,
  VALID_REASONING_STRING_VALUES,
} from "../constants/modelReasoning.js";

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

/**
 * Parse a trailing thinking suffix "model(value)" only when the suffix is a
 * recognized thinking override. Leaves non-thinking parenthesized identifiers
 * such as "model(v2)" intact.
 */
export function parseThinkingSuffix(model) {
  if (typeof model !== "string") return { cleanModel: model, override: null };
  const m = model.match(/^(.*)\(([^()]+)\)\s*$/);
  if (!m) return { cleanModel: model, override: null };

  const cleanModel = m[1].trim();
  const raw = m[2].trim().toLowerCase();

  if (raw === "none" || raw === "off") return { cleanModel, override: { mode: "none" } };
  if (raw === "auto") return { cleanModel, override: { mode: "auto" } };
  if (raw === "unlimited" || raw === "-1") return { cleanModel, override: { mode: "unlimited" } };
  if (raw === "ultra") return { cleanModel, override: { mode: "level", level: "ultra" } };
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (num >= 1 && num <= 100) return { cleanModel, override: { mode: "numeric", value: num } };
    if (num > 100) return { cleanModel, override: { mode: "budget", budget: num } };
    return { cleanModel: model, override: null };
  }
  if (["minimal", "low", "medium", "high", "xhigh", "max"].includes(raw)) {
    return { cleanModel, override: { mode: "level", level: raw } };
  }

  return { cleanModel: model, override: null };
}

/**
 * Strip only a recognized thinking suffix (plus "(default)") from modelId.
 * Preserves non-thinking parentheses such as "model(v2)".
 */
export function stripThinkingSuffixKnown(model) {
  if (typeof model !== "string") return model;
  const trimmed = model.trim();
  const parsed = parseThinkingSuffix(trimmed);
  if (parsed.override !== null) return parsed.cleanModel;
  const defaultMatch = trimmed.match(/^(.*)\(\s*default\s*\)\s*$/i);
  if (defaultMatch) return defaultMatch[1].trim();
  return trimmed;
}

/**
 * Parse a combo seat model string into its base seat model and thinking value.
 * Returns thinkingValue="default" when no recognized thinking suffix is present,
 * without mangling non-thinking suffixes like "model(v2)".
 */
export function parseComboSeatModel(seatStr) {
  if (typeof seatStr !== "string") {
    return { rawModel: "", baseSeatModel: "", thinkingValue: "default" };
  }
  const trimmed = seatStr.trim();
  if (!trimmed) {
    return { rawModel: "", baseSeatModel: "", thinkingValue: "default" };
  }

  const m = trimmed.match(/^(.*)\(([^()]+)\)\s*$/);
  if (m) {
    const base = m[1].trim();
    const raw = m[2].trim().toLowerCase();
    if (raw === "default") {
      return { rawModel: trimmed, baseSeatModel: base, thinkingValue: "default" };
    }
    if (raw === "-1" || raw === "unlimited") {
      return { rawModel: trimmed, baseSeatModel: base, thinkingValue: "unlimited" };
    }
    const parsed = parseThinkingSuffix(trimmed);
    if (parsed.override !== null) {
      return { rawModel: trimmed, baseSeatModel: base, thinkingValue: raw };
    }
  }

  return { rawModel: trimmed, baseSeatModel: trimmed, thinkingValue: "default" };
}

/**
 * Format a combo seat model with a thinking suffix (or strip suffix when "default"/empty).
 */
export function formatComboSeatModel(baseSeatModel, thinkingValue) {
  const { baseSeatModel: cleanBase } = parseComboSeatModel(baseSeatModel);
  if (!cleanBase) return "";
  if (thinkingValue === undefined || thinkingValue === null) return cleanBase;
  const normalized = String(thinkingValue).trim().toLowerCase();
  if (!normalized || normalized === "default") return cleanBase;
  return `${cleanBase}(${normalized})`;
}

/**
 * Convert a rule's defaultValue into a unified thinking config object.
 */
export function defaultValueToConfig(defaultValue) {
  if (defaultValue === undefined || defaultValue === null || defaultValue === "") {
    return null;
  }

  if (typeof defaultValue === "number") {
    if (!Number.isInteger(defaultValue)) return null;
    if (defaultValue === -1) return { mode: "unlimited" };
    if (defaultValue >= 1 && defaultValue <= 100) return { mode: "numeric", value: defaultValue };
    if (defaultValue >= 256) return { mode: "budget", budget: defaultValue };
    return null;
  }

  if (typeof defaultValue === "string") {
    const s = defaultValue.trim().toLowerCase();
    if (!s) return null;
    if (REASONING_OFF_STRING_SET.has(s)) return { mode: "none" };
    if (s === "enabled" || s === "auto") return { mode: "auto" };
    if (s === "unlimited" || s === "-1") return { mode: "unlimited" };
    if (/^-?\d+$/.test(s)) {
      const n = Number(s);
      if (n === -1) return { mode: "unlimited" };
      if (n >= 1 && n <= 100) return { mode: "numeric", value: n };
      if (n >= 256) return { mode: "budget", budget: n };
      return null;
    }
    if (REASONING_DISCRETE_LEVEL_SET.has(s)) {
      return { mode: "level", level: s };
    }
  }

  return null;
}

function validateAndNormalizeDefaultValue(rawValue, schema, modelKey) {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return { ok: true, value: undefined };
  }

  let candidate = rawValue;
  if (typeof candidate === "string") {
    const trimmed = candidate.trim().toLowerCase();
    if (!trimmed) return { ok: true, value: undefined };
    if (/^-?\d+$/.test(trimmed)) {
      candidate = Number(trimmed);
    } else {
      if (!VALID_REASONING_STRING_VALUES.has(trimmed)) {
        return {
          ok: false,
          error: `modelReasoning["${modelKey}"].defaultValue "${rawValue}" is not a valid reasoning level`,
        };
      }
      return { ok: true, value: trimmed };
    }
  }

  if (typeof candidate === "number") {
    if (!Number.isInteger(candidate)) {
      return {
        ok: false,
        error: `modelReasoning["${modelKey}"].defaultValue must be an integer`,
      };
    }
    if (schema === "numeric_effort") {
      if (candidate !== -1 && (candidate < 1 || candidate > 100)) {
        return {
          ok: false,
          error: `modelReasoning["${modelKey}"].defaultValue for numeric_effort must be an integer 1..100 or -1`,
        };
      }
      return { ok: true, value: candidate };
    }
    if (schema === "anthropic_budget" || schema === "qwen_budget") {
      if (candidate !== -1 && (candidate < 1 || (candidate > 100 && candidate < 256))) {
        return {
          ok: false,
          error: `modelReasoning["${modelKey}"].defaultValue for ${schema} must be >= 256, 1..100, or -1`,
        };
      }
      return { ok: true, value: candidate };
    }
    if (candidate !== -1 && (candidate < 1 || (candidate > 100 && candidate < 256))) {
      return {
        ok: false,
        error: `modelReasoning["${modelKey}"].defaultValue must be an integer 1..100, >= 256, or -1`,
      };
    }
    return { ok: true, value: candidate };
  }

  return {
    ok: false,
    error: `modelReasoning["${modelKey}"].defaultValue must be a valid string level or integer`,
  };
}

function validateAndNormalizeLastProbe(rawProbe, modelKey) {
  if (rawProbe === undefined || rawProbe === null) {
    return { ok: true, value: null };
  }
  if (!isPlainObject(rawProbe)) {
    return {
      ok: false,
      error: `modelReasoning["${modelKey}"].lastProbe must be an object or null`,
    };
  }
  if (typeof rawProbe.status !== "string" || !PROBE_STATUS_SET.has(rawProbe.status)) {
    return {
      ok: false,
      error: `modelReasoning["${modelKey}"].lastProbe.status must be one of verified, ignored, rejected`,
    };
  }
  const normalized = { status: rawProbe.status };
  if (rawProbe.testedValue !== undefined && rawProbe.testedValue !== null) {
    normalized.testedValue = rawProbe.testedValue;
  }
  if (typeof rawProbe.note === "string" && rawProbe.note) {
    normalized.note = rawProbe.note.slice(0, 500);
  }
  if (typeof rawProbe.latencyMs === "number" && Number.isFinite(rawProbe.latencyMs) && rawProbe.latencyMs >= 0) {
    normalized.latencyMs = Math.round(rawProbe.latencyMs);
  }
  if (typeof rawProbe.httpStatus === "number" && Number.isInteger(rawProbe.httpStatus)) {
    normalized.httpStatus = rawProbe.httpStatus;
  }
  if (typeof rawProbe.testedAt === "string" && rawProbe.testedAt.trim()) {
    normalized.testedAt = rawProbe.testedAt.trim();
  }
  return { ok: true, value: normalized };
}

/**
 * Validate and normalize per-model reasoning rules map for a provider connection.
 * Prunes pure default entries ({ schema: "auto", behavior: "default", lastProbe: null }).
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function validateModelReasoningInput(input) {
  if (!isPlainObject(input)) {
    return { ok: false, error: "modelReasoning must be a plain object" };
  }

  const normalizedMap = {};
  for (const [rawKey, rawRule] of Object.entries(input)) {
    if (typeof rawKey !== "string" || !rawKey.trim()) {
      return { ok: false, error: "modelReasoning model key must be a non-empty string" };
    }
    const modelKey = rawKey.trim();

    if (!isPlainObject(rawRule)) {
      return { ok: false, error: `modelReasoning["${modelKey}"] must be an object` };
    }

    const schema = rawRule.schema === undefined ? "auto" : rawRule.schema;
    if (typeof schema !== "string" || !REASONING_SCHEMA_SET.has(schema)) {
      return { ok: false, error: `modelReasoning["${modelKey}"].schema "${String(schema)}" is unknown` };
    }

    const behavior = rawRule.behavior === undefined ? "default" : rawRule.behavior;
    if (typeof behavior !== "string" || !REASONING_BEHAVIOR_SET.has(behavior)) {
      return { ok: false, error: `modelReasoning["${modelKey}"].behavior "${String(behavior)}" is invalid` };
    }

    let offKeyword;
    const allowedOffKeywords = REASONING_OFF_KEYWORDS[schema];
    if (allowedOffKeywords) {
      if (rawRule.offKeyword !== undefined && rawRule.offKeyword !== null && rawRule.offKeyword !== "") {
        if (typeof rawRule.offKeyword !== "string" || !allowedOffKeywords.includes(rawRule.offKeyword)) {
          return {
            ok: false,
            error: `modelReasoning["${modelKey}"].offKeyword "${String(rawRule.offKeyword)}" is invalid for schema "${schema}"`,
          };
        }
        offKeyword = rawRule.offKeyword;
      } else {
        offKeyword = REASONING_DEFAULT_OFF_KEYWORD[schema];
      }
    }

    let unlimitedMode;
    if (schema === "anthropic_budget" || schema === "qwen_budget") {
      if (rawRule.unlimitedMode !== undefined && rawRule.unlimitedMode !== null && rawRule.unlimitedMode !== "") {
        if (typeof rawRule.unlimitedMode !== "string" || !REASONING_UNLIMITED_MODE_SET.has(rawRule.unlimitedMode)) {
          return {
            ok: false,
            error: `modelReasoning["${modelKey}"].unlimitedMode "${String(rawRule.unlimitedMode)}" must be "omit" or "minus_one"`,
          };
        }
        unlimitedMode = rawRule.unlimitedMode;
      } else {
        unlimitedMode = "omit";
      }
    }

    const checkedDefault = validateAndNormalizeDefaultValue(rawRule.defaultValue, schema, modelKey);
    if (!checkedDefault.ok) return checkedDefault;

    const checkedProbe = validateAndNormalizeLastProbe(rawRule.lastProbe, modelKey);
    if (!checkedProbe.ok) return checkedProbe;

    // Prune pure default entries so DB stays clean
    if (schema === "auto" && behavior === "default" && !checkedProbe.value) {
      continue;
    }

    const entry = {
      schema,
      behavior,
    };
    if (offKeyword !== undefined) entry.offKeyword = offKeyword;
    if (unlimitedMode !== undefined) entry.unlimitedMode = unlimitedMode;
    if (checkedDefault.value !== undefined) entry.defaultValue = checkedDefault.value;
    else if (behavior === "fallback" || behavior === "force") entry.defaultValue = "medium";
    if (checkedProbe.value) entry.lastProbe = checkedProbe.value;

    normalizedMap[modelKey] = entry;
  }

  return { ok: true, value: normalizedMap };
}

/**
 * Look up a connection's reasoning rule for modelId (strips recognized thinking suffixes).
 */
export function resolveConnectionModelReasoning(modelReasoningMap, modelId) {
  if (!isPlainObject(modelReasoningMap) || typeof modelId !== "string" || !modelId.trim()) {
    return null;
  }
  const raw = modelId.trim();
  const clean = stripThinkingSuffixKnown(raw);

  const direct = modelReasoningMap[clean] || modelReasoningMap[raw];
  if (isPlainObject(direct)) return direct;

  const cleanLower = clean.toLowerCase();
  for (const [key, val] of Object.entries(modelReasoningMap)) {
    if (typeof key === "string" && key.trim().toLowerCase() === cleanLower && isPlainObject(val)) {
      return val;
    }
  }

  return null;
}

export function isCustomReasoningSchema(schema) {
  return typeof schema === "string" && CUSTOM_REASONING_SCHEMAS.has(schema);
}

export function isActiveModelReasoningRule(rule) {
  if (!isPlainObject(rule)) return false;
  return (rule.schema && rule.schema !== "auto") || rule.behavior === "force" || rule.behavior === "fallback";
}
