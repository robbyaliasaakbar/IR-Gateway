"use client";

import { useState, useEffect, useMemo } from "react";
import PropTypes from "prop-types";
import Modal from "./Modal";
import Button from "./Button";
import Input from "./Input";
import Badge from "./Badge";
import Toggle from "./Toggle";
import Tooltip from "./Tooltip";
import {
  AI_PROVIDERS,
  getProviderAlias,
  isOpenAICompatibleProvider,
  isAnthropicCompatibleProvider,
} from "@/shared/constants/providers";
import {
  getModelsByProviderId,
  getProviderModels,
  getModelKind,
} from "@/shared/constants/models";
import {
  ACCOUNT_TAG_MAX_LENGTH,
  normalizeAccountTag,
  validateAccountTagInput,
  normalizeAllowedModels,
} from "@/shared/utils/accountIsolation";
import {
  REASONING_SCHEMAS,
  REASONING_SCHEMA_META,
  REASONING_OFF_KEYWORDS,
  REASONING_DEFAULT_OFF_KEYWORD,
  REASONING_UNLIMITED_MODES,
  ANTHROPIC_BUDGET_MAP,
  QWEN_BUDGET_MAP,
  NUMERIC_EFFORT_MAP,
} from "@/shared/constants/modelReasoning";
import {
  validateModelReasoningInput,
  isActiveModelReasoningRule,
} from "@/shared/utils/modelReasoning";
import Icon from "./Icon";

const SCHEMA_SHORT_LABELS = {
  auto: "Auto",
  passthrough: "Passthrough",
  effort_string: "Effort",
  nested_effort: "Nested",
  nested_enabled_effort: "Nested+",
  nested_literal: "Literal",
  binary_toggle: "Binary",
  anthropic_budget: "Anthropic",
  qwen_budget: "Qwen",
  numeric_effort: "1-100",
};

const STANDARD_LEVEL_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "minimal", label: "Minimal" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "XHigh" },
  { value: "max", label: "Max" },
  { value: "unlimited", label: "Unlimited" },
];

const BEHAVIOR_OPTIONS = [
  { value: "default", label: "Default (Client controls)" },
  { value: "fallback", label: "Fallback (Inject if client omits)" },
  { value: "force", label: "Force (Always override client)" },
];

const STANDARD_PROBE_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "max", label: "Max" },
  { value: "unlimited", label: "Unlimited" },
];

const BINARY_PROBE_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "enabled", label: "Enabled" },
];

const NUMERIC_PRESETS = [
  { value: "off", label: "Off" },
  { value: 25, label: "Low (25)" },
  { value: 50, label: "Med (50)" },
  { value: 75, label: "High (75)" },
  { value: 100, label: "Max (100)" },
  { value: -1, label: "Unl (-1)" },
];

const REASONING_OFF_LIKE_SET = new Set(["off", "none", "false", "disabled", "disable"]);

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function clampNumericEffort(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 50;
  if (num === -1) return -1;
  return Math.max(1, Math.min(100, Math.round(num)));
}

function numericToDiscreteLevel(num) {
  if (num === -1) return "unlimited";
  if (num <= 15) return "minimal";
  if (num <= 35) return "low";
  if (num <= 65) return "medium";
  if (num <= 85) return "high";
  if (num <= 95) return "xhigh";
  return "max";
}

function coerceDefaultValueForSchema(rawValue, schema) {
  if (schema === "passthrough") return undefined;

  if (schema === "numeric_effort") {
    if (rawValue === undefined || rawValue === null || rawValue === "") return 50;
    if (typeof rawValue === "number") return clampNumericEffort(rawValue);
    const s = String(rawValue).trim().toLowerCase();
    if (REASONING_OFF_LIKE_SET.has(s)) return "off";
    if (s === "unlimited" || s === "-1") return -1;
    if (/^-?\d+$/.test(s)) return clampNumericEffort(Number(s));
    if (s === "enabled") return NUMERIC_EFFORT_MAP.medium;
    return NUMERIC_EFFORT_MAP[s] ?? 50;
  }

  if (schema === "binary_toggle") {
    if (rawValue === undefined || rawValue === null || rawValue === "") return "enabled";
    const s = String(rawValue).trim().toLowerCase();
    return REASONING_OFF_LIKE_SET.has(s) ? "off" : "enabled";
  }

  if (rawValue === undefined || rawValue === null || rawValue === "") return "medium";
  if (typeof rawValue === "number") {
    if ((schema === "anthropic_budget" || schema === "qwen_budget") && rawValue >= 256) {
      return Math.round(rawValue);
    }
    return numericToDiscreteLevel(rawValue);
  }
  const s = String(rawValue).trim().toLowerCase();
  if (REASONING_OFF_LIKE_SET.has(s)) return "off";
  if (s === "-1" || s === "unlimited") return "unlimited";
  if (s === "ultra") return "max";
  if (s === "enabled" || s === "auto") return "medium";
  if (/^-?\d+$/.test(s)) {
    const n = Number(s);
    if ((schema === "anthropic_budget" || schema === "qwen_budget") && n >= 256) {
      return Math.round(n);
    }
    return numericToDiscreteLevel(n);
  }
  if (["minimal", "low", "medium", "high", "xhigh", "max"].includes(s)) return s;
  return "medium";
}

function sanitizeReasoningRule(rawRule) {
  const schema = rawRule?.schema && REASONING_SCHEMA_META[rawRule.schema] ? rawRule.schema : "auto";
  const behavior =
    schema === "passthrough"
      ? "default"
      : (BEHAVIOR_OPTIONS.some((b) => b.value === rawRule?.behavior) ? rawRule.behavior : "default");

  const entry = { schema, behavior };

  const allowedOff = REASONING_OFF_KEYWORDS[schema];
  if (allowedOff) {
    entry.offKeyword = allowedOff.includes(rawRule?.offKeyword)
      ? rawRule.offKeyword
      : REASONING_DEFAULT_OFF_KEYWORD[schema];
  }

  if (schema === "anthropic_budget" || schema === "qwen_budget") {
    entry.unlimitedMode = REASONING_UNLIMITED_MODES.includes(rawRule?.unlimitedMode)
      ? rawRule.unlimitedMode
      : "omit";
  }

  if (schema !== "passthrough" && (behavior === "fallback" || behavior === "force")) {
    entry.defaultValue = coerceDefaultValueForSchema(rawRule?.defaultValue, schema);
  }

  if (isPlainObject(rawRule?.lastProbe) && ["verified", "ignored", "rejected"].includes(rawRule.lastProbe.status)) {
    const probe = { status: rawRule.lastProbe.status };
    if (rawRule.lastProbe.testedValue !== undefined && rawRule.lastProbe.testedValue !== null) {
      probe.testedValue = rawRule.lastProbe.testedValue;
    }
    if (typeof rawRule.lastProbe.note === "string" && rawRule.lastProbe.note) {
      probe.note = rawRule.lastProbe.note.slice(0, 500);
    }
    if (typeof rawRule.lastProbe.latencyMs === "number" && Number.isFinite(rawRule.lastProbe.latencyMs) && rawRule.lastProbe.latencyMs >= 0) {
      probe.latencyMs = Math.round(rawRule.lastProbe.latencyMs);
    }
    if (typeof rawRule.lastProbe.httpStatus === "number" && Number.isInteger(rawRule.lastProbe.httpStatus)) {
      probe.httpStatus = rawRule.lastProbe.httpStatus;
    }
    if (typeof rawRule.lastProbe.testedAt === "string" && rawRule.lastProbe.testedAt.trim()) {
      probe.testedAt = rawRule.lastProbe.testedAt.trim();
    }
    entry.lastProbe = probe;
  }

  return entry;
}

function normalizeInitialModelReasoning(rawMap) {
  if (!isPlainObject(rawMap)) return {};
  const next = {};
  for (const [key, val] of Object.entries(rawMap)) {
    const modelId = typeof key === "string" ? key.trim() : "";
    if (!modelId || !isPlainObject(val)) continue;
    next[modelId] = sanitizeReasoningRule(val);
  }
  return next;
}

function buildCleanModelReasoningPayload(reasoningMap) {
  if (!isPlainObject(reasoningMap)) return { ok: true, value: {} };
  const cleaned = {};
  for (const [key, rawRule] of Object.entries(reasoningMap)) {
    const modelId = typeof key === "string" ? key.trim() : "";
    if (!modelId || !isPlainObject(rawRule)) continue;
    const rule = sanitizeReasoningRule(rawRule);
    if (rule.schema === "auto" && rule.behavior === "default" && !rule.lastProbe) {
      continue;
    }
    cleaned[modelId] = rule;
  }
  return validateModelReasoningInput(cleaned);
}

function formatShortDefaultValue(rule) {
  const val = rule?.defaultValue;
  if (val === undefined || val === null || val === "") return "";
  if (val === -1 || val === "-1") return "unl";
  return String(val);
}

function getReasoningBadgeInfo(rawRule) {
  if (!isPlainObject(rawRule)) return null;
  const rule = sanitizeReasoningRule(rawRule);
  const isActive = isActiveModelReasoningRule(rule);
  const probeStatus = rule.lastProbe?.status || null;
  if (!isActive && !probeStatus) return null;

  const schemaShort = SCHEMA_SHORT_LABELS[rule.schema] || rule.schema;
  const defaultShort = formatShortDefaultValue(rule);

  let primaryText = "";
  let secondaryText = "";
  let valueText = "";

  if (rule.schema === "passthrough") {
    primaryText = "Passthrough";
  } else if (rule.behavior === "force" || rule.behavior === "fallback") {
    const modeWord = rule.behavior === "force" ? "Force" : "Fallback";
    if (rule.schema === "auto") {
      primaryText = modeWord;
      valueText = defaultShort;
    } else {
      primaryText = schemaShort;
      secondaryText = modeWord;
      valueText = defaultShort;
    }
  } else if (rule.schema !== "auto") {
    primaryText = schemaShort;
  } else if (probeStatus) {
    primaryText = "Probe";
    valueText = probeStatus === "verified" ? "Verified" : probeStatus === "ignored" ? "Ignored" : "Rejected";
  }

  let variant = "primary";
  if (probeStatus === "verified") variant = "success";
  else if (probeStatus === "ignored") variant = "warning";
  else if (probeStatus === "rejected") variant = "error";

  return {
    primaryText,
    secondaryText,
    valueText,
    variant,
    hasDot: Boolean(probeStatus),
  };
}

function getDefaultProbeTestValue(rule) {
  const schema = rule?.schema || "auto";
  if (schema === "numeric_effort") {
    if (rule?.behavior !== "default" && rule?.defaultValue !== undefined) {
      return coerceDefaultValueForSchema(rule.defaultValue, "numeric_effort");
    }
    return 75;
  }
  if (schema === "binary_toggle") {
    if (rule?.behavior !== "default" && rule?.defaultValue !== undefined) {
      return coerceDefaultValueForSchema(rule.defaultValue, "binary_toggle");
    }
    return "enabled";
  }
  if (schema !== "passthrough" && rule?.behavior !== "default" && typeof rule?.defaultValue === "string") {
    const lower = rule.defaultValue.toLowerCase();
    if (STANDARD_PROBE_OPTIONS.some((opt) => opt.value === lower)) {
      return lower;
    }
  }
  return "high";
}

function ModelReasoningPanel({
  modelId,
  rule,
  probeTestValue,
  onChangeProbeTestValue,
  onRuleChange,
  onResetRule,
  onTestReasoning,
  isProbing,
  isDirtyForTest,
  isConnectionDisabled,
  saving,
  onCollapse,
}) {
  const safeRule = sanitizeReasoningRule(rule);
  const schema = safeRule.schema;
  const behavior = safeRule.behavior;
  const schemaMeta = REASONING_SCHEMA_META[schema] || REASONING_SCHEMA_META.auto;
  const offKeywords = REASONING_OFF_KEYWORDS[schema] || null;
  const isBudgetSchema = schema === "anthropic_budget" || schema === "qwen_budget";
  const showDefaultValue = schema !== "passthrough" && (behavior === "fallback" || behavior === "force");
  const isConfiguredOrProbed = isActiveModelReasoningRule(safeRule) || Boolean(safeRule.lastProbe);

  const [isNumericFocused, setIsNumericFocused] = useState(false);
  const [numericDraft, setNumericDraft] = useState("");
  const [probeCustomOpen, setProbeCustomOpen] = useState(false);
  const [isProbeNumericFocused, setIsProbeNumericFocused] = useState(false);
  const [probeNumericDraft, setProbeNumericDraft] = useState("");

  const activeNumericVal =
    typeof safeRule.defaultValue === "number" && safeRule.defaultValue >= 1 && safeRule.defaultValue <= 100
      ? safeRule.defaultValue
      : null;

  const budgetMap = schema === "qwen_budget" ? QWEN_BUDGET_MAP : ANTHROPIC_BUDGET_MAP;
  const activeBudgetTokens = (() => {
    if (!isBudgetSchema || !showDefaultValue) return null;
    if (typeof safeRule.defaultValue === "number" && safeRule.defaultValue >= 256) {
      return safeRule.defaultValue;
    }
    if (typeof safeRule.defaultValue === "string") {
      return budgetMap[safeRule.defaultValue] ?? null;
    }
    return null;
  })();

  const handleSchemaSelect = (nextSchema) => {
    const next = {
      schema: nextSchema,
      behavior: nextSchema === "passthrough" ? "default" : behavior,
    };
    if (REASONING_OFF_KEYWORDS[nextSchema]) {
      next.offKeyword = REASONING_OFF_KEYWORDS[nextSchema].includes(safeRule.offKeyword)
        ? safeRule.offKeyword
        : REASONING_DEFAULT_OFF_KEYWORD[nextSchema];
    }
    if (nextSchema === "anthropic_budget" || nextSchema === "qwen_budget") {
      next.unlimitedMode = REASONING_UNLIMITED_MODES.includes(safeRule.unlimitedMode)
        ? safeRule.unlimitedMode
        : "omit";
    }
    if (nextSchema !== "passthrough" && (next.behavior === "fallback" || next.behavior === "force")) {
      next.defaultValue = coerceDefaultValueForSchema(safeRule.defaultValue, nextSchema);
    }
    if (safeRule.lastProbe && safeRule.schema === nextSchema) {
      next.lastProbe = safeRule.lastProbe;
    }
    onRuleChange(next);
    if (nextSchema !== safeRule.schema) {
      onChangeProbeTestValue(getDefaultProbeTestValue(next));
    }
  };

  const handleBehaviorSelect = (nextBehavior) => {
    if (schema === "passthrough") return;
    const next = {
      ...safeRule,
      behavior: nextBehavior,
    };
    if (nextBehavior === "fallback" || nextBehavior === "force") {
      next.defaultValue = coerceDefaultValueForSchema(safeRule.defaultValue, schema);
    } else {
      delete next.defaultValue;
    }
    onRuleChange(next);
  };

  const updateDefaultValue = (nextValue) => {
    onRuleChange({
      ...safeRule,
      defaultValue: nextValue,
    });
  };

  const currentProbeVal =
    probeTestValue !== undefined && probeTestValue !== null && probeTestValue !== ""
      ? probeTestValue
      : getDefaultProbeTestValue(safeRule);

  const numericProbePresetValues = new Set(["off", "25", "50", "75", "100", "-1"]);
  const probeStrVal = String(currentProbeVal).toLowerCase();
  const isCustomNumericProbe =
    schema === "numeric_effort" &&
    (probeCustomOpen || !numericProbePresetValues.has(probeStrVal) || isProbeNumericFocused);
  const numericProbeSelectValue = isCustomNumericProbe ? "custom" : probeStrVal;

  const probeDisabledReason = isConnectionDisabled
    ? "Enable connection first to test"
    : isDirtyForTest
      ? "Save account models first to test"
      : "Send live reasoning probe for this model";

  const lastProbe = safeRule.lastProbe || null;
  const probeBoxStyle = lastProbe?.status === "verified"
    ? "border-[#C5D8C9] bg-[#EAF0EB] text-[#285A48]"
    : lastProbe?.status === "ignored"
      ? "border-[#EBD4B4] bg-[#FFF5E8] text-[#9A5512]"
      : "border-[#FECACA] bg-[#FEF2F2] text-[#B81B22]";
  const probeIcon = lastProbe?.status === "verified"
    ? "verified"
    : lastProbe?.status === "ignored"
      ? "warning"
      : "error";
  const probeStatusLabel = lastProbe?.status === "verified"
    ? "Verified"
    : lastProbe?.status === "ignored"
      ? "Ignored"
      : "Rejected";

  return (
    <div className="mt-1.5 rounded-xl border border-border bg-surface p-3 shadow-xs">
      {/* Mini Panel Header */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Icon name="tune" className="text-[16px] text-primary shrink-0" />
          <span className="text-xs font-semibold text-text-main">Reasoning Config</span>
          <code className="truncate rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text-muted">
            {modelId}
          </code>
        </div>
        <div className="flex items-center gap-1.5">
          {isConfiguredOrProbed && (
            <button
              type="button"
              onClick={onResetRule}
              disabled={saving}
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main disabled:opacity-50"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onCollapse}
            aria-label={`Close reasoning config for ${modelId}`}
            className="rounded p-0.5 text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
          >
            <Icon name="expand_less" className="text-[16px]" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {/* 1. Parameter Schema */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`reasoning-schema-${modelId}`}
            className="text-[11px] font-semibold text-text-main"
          >
            1. Parameter Schema
          </label>
          <select
            id={`reasoning-schema-${modelId}`}
            value={schema}
            onChange={(e) => handleSchemaSelect(e.target.value)}
            disabled={saving}
            className="w-full rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-main outline-none focus:border-brand-500/50 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-50"
          >
            {REASONING_SCHEMAS.map((schemaKey) => (
              <option key={schemaKey} value={schemaKey}>
                {REASONING_SCHEMA_META[schemaKey]?.label || schemaKey}
              </option>
            ))}
          </select>
          <p className="text-[11px] leading-snug text-text-muted">
            {schemaMeta.description}
          </p>
        </div>

        {/* 2. Contextual Sub-options */}
        {offKeywords && (
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-text-main">
              Off Keyword
            </span>
            <div className="flex flex-wrap gap-1.5">
              {offKeywords.map((kw) => {
                const active = safeRule.offKeyword === kw;
                return (
                  <button
                    key={kw}
                    type="button"
                    disabled={saving}
                    onClick={() => onRuleChange({ ...safeRule, offKeyword: kw })}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      active
                        ? "border-brand-500 bg-brand-500/12 font-semibold text-primary"
                        : "border-border bg-surface-2/60 text-text-muted hover:border-border/80 hover:text-text-main"
                    }`}
                  >
                    {kw}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {isBudgetSchema && (
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`reasoning-unlimited-${modelId}`}
              className="text-[11px] font-semibold text-text-main"
            >
              Unlimited Mode
            </label>
            <select
              id={`reasoning-unlimited-${modelId}`}
              value={safeRule.unlimitedMode || "omit"}
              onChange={(e) => onRuleChange({ ...safeRule, unlimitedMode: e.target.value })}
              disabled={saving}
              className="w-full rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-main outline-none focus:border-brand-500/50 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-50"
            >
              <option value="omit">Omit budget field (Best Practice)</option>
              <option value="minus_one">Send -1 literal</option>
            </select>
          </div>
        )}

        {/* 3. Execution Behavior */}
        <div className="flex flex-col gap-1">
          <label
            htmlFor={`reasoning-behavior-${modelId}`}
            className="text-[11px] font-semibold text-text-main"
          >
            Execution Behavior
          </label>
          <select
            id={`reasoning-behavior-${modelId}`}
            value={behavior}
            onChange={(e) => handleBehaviorSelect(e.target.value)}
            disabled={saving || schema === "passthrough"}
            className="w-full rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs text-text-main outline-none focus:border-brand-500/50 focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {BEHAVIOR_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {schema === "passthrough" && (
            <p className="text-[11px] text-text-muted">
              Passthrough always forwards client reasoning fields untouched.
            </p>
          )}
        </div>

        {/* 4. Default Value */}
        {showDefaultValue && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-border-subtle bg-surface-2/40 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-text-main">
                Default Value
              </span>
              {isBudgetSchema && activeBudgetTokens !== null && (
                <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                  <span>Budget:</span>
                  <code className="rounded bg-surface px-1 py-0.5 font-mono text-[10px] text-text-main">
                    {activeBudgetTokens}
                  </code>
                  <span>tokens</span>
                </span>
              )}
              {isBudgetSchema && safeRule.defaultValue === "unlimited" && (
                <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                  <span>Unlimited:</span>
                  <code className="rounded bg-surface px-1 py-0.5 font-mono text-[10px] text-text-main">
                    {safeRule.unlimitedMode === "minus_one" ? "-1" : "omit"}
                  </code>
                </span>
              )}
            </div>

            {schema === "numeric_effort" ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {NUMERIC_PRESETS.map((preset) => {
                    const isSelected = safeRule.defaultValue === preset.value;
                    return (
                      <button
                        key={String(preset.value)}
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setIsNumericFocused(false);
                          updateDefaultValue(preset.value);
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          isSelected
                            ? "border-brand-500 bg-brand-500/12 text-primary"
                            : "border-border bg-surface text-text-muted hover:text-text-main"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2.5">
                  <input
                    type="range"
                    min={1}
                    max={100}
                    step={1}
                    value={activeNumericVal ?? 50}
                    disabled={saving}
                    aria-label={`Default numeric reasoning slider for ${modelId}`}
                    onChange={(e) => {
                      setIsNumericFocused(false);
                      updateDefaultValue(clampNumericEffort(e.target.value));
                    }}
                    className="h-1.5 flex-1 cursor-pointer accent-brand-500"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    placeholder="1-100"
                    disabled={saving}
                    aria-label={`Default numeric reasoning value for ${modelId}`}
                    value={isNumericFocused ? numericDraft : (activeNumericVal !== null ? String(activeNumericVal) : "")}
                    onFocus={() => {
                      setIsNumericFocused(true);
                      setNumericDraft(activeNumericVal !== null ? String(activeNumericVal) : "");
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setNumericDraft(raw);
                      const trimmed = raw.trim();
                      if (/^\d+$/.test(trimmed)) {
                        const n = Number(trimmed);
                        if (n >= 1 && n <= 100) {
                          updateDefaultValue(n);
                        }
                      }
                    }}
                    onBlur={() => {
                      setIsNumericFocused(false);
                      const trimmed = numericDraft.trim();
                      if (!trimmed) return;
                      const n = Number(trimmed);
                      if (!Number.isFinite(n)) return;
                      updateDefaultValue(n === -1 ? -1 : clampNumericEffort(n));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    className="w-16 rounded-md border border-border bg-surface px-2 py-1 text-center font-mono text-xs text-text-main outline-none focus:border-brand-500/50"
                  />
                </div>
              </div>
            ) : schema === "binary_toggle" ? (
              <div className="flex flex-wrap gap-1.5">
                {[
                  { value: "off", label: "Off" },
                  { value: "enabled", label: "Enabled" },
                ].map((opt) => {
                  const active = (safeRule.defaultValue || "enabled") === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={saving}
                      onClick={() => updateDefaultValue(opt.value)}
                      className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-brand-500 bg-brand-500/12 text-primary"
                          : "border-border bg-surface text-text-muted hover:text-text-main"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <select
                  aria-label={`Default reasoning level for ${modelId}`}
                  value={String(safeRule.defaultValue ?? "medium")}
                  onChange={(e) => {
                    const raw = e.target.value;
                    updateDefaultValue(/^\d+$/.test(raw) ? Number(raw) : raw);
                  }}
                  disabled={saving}
                  className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-main outline-none focus:border-brand-500/50 focus:ring-2 focus:ring-brand-500/20 disabled:opacity-50"
                >
                  {STANDARD_LEVEL_OPTIONS.map((opt) => {
                    const tokens = isBudgetSchema ? budgetMap[opt.value] : null;
                    return (
                      <option key={opt.value} value={opt.value}>
                        {tokens ? `${opt.label} (${tokens} tokens)` : opt.label}
                      </option>
                    );
                  })}
                  {typeof safeRule.defaultValue === "number" && safeRule.defaultValue >= 256 && (
                    <option value={String(safeRule.defaultValue)}>
                      {`${safeRule.defaultValue} tokens (custom)`}
                    </option>
                  )}
                </select>
                {isBudgetSchema && (
                  <p className="text-[10px] text-text-muted">
                    <span>Level budgets:</span>{" "}
                    <code className="font-mono">1024 / 4096 / 8192 / 32768</code>{" "}
                    <span>tokens</span>
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* 5. Live Test Reasoning Control */}
        <div className="flex flex-col gap-2 border-t border-border-subtle pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-text-main">
              Test Reasoning Control
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {schema === "numeric_effort" ? (
                <>
                  <select
                    aria-label={`Probe test value for ${modelId}`}
                    value={numericProbeSelectValue}
                    disabled={isProbing || saving}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIsProbeNumericFocused(false);
                      if (val === "custom") {
                        const fallback =
                          typeof currentProbeVal === "number" && currentProbeVal >= 1 && currentProbeVal <= 100
                            ? currentProbeVal
                            : 50;
                        setProbeCustomOpen(true);
                        setProbeNumericDraft(String(fallback));
                        onChangeProbeTestValue(fallback);
                        return;
                      }
                      setProbeCustomOpen(false);
                      if (val === "off") {
                        onChangeProbeTestValue("off");
                        return;
                      }
                      onChangeProbeTestValue(Number(val));
                    }}
                    className="rounded-md border border-border bg-surface-2 px-2 py-1 text-xs text-text-main outline-none focus:border-brand-500/50"
                  >
                    <option value="off">Off</option>
                    <option value="25">Low (25)</option>
                    <option value="50">Med (50)</option>
                    <option value="75">High (75)</option>
                    <option value="100">Max (100)</option>
                    <option value="-1">Unl (-1)</option>
                    <option value="custom">Custom (1-100)</option>
                  </select>
                  {isCustomNumericProbe && (
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      aria-label={`Custom numeric probe value for ${modelId}`}
                      value={
                        isProbeNumericFocused
                          ? probeNumericDraft
                          : (typeof currentProbeVal === "number" && currentProbeVal >= 1 && currentProbeVal <= 100
                              ? String(currentProbeVal)
                              : "50")
                      }
                      onFocus={() => {
                        setIsProbeNumericFocused(true);
                        setProbeNumericDraft(
                          typeof currentProbeVal === "number" && currentProbeVal >= 1 && currentProbeVal <= 100
                            ? String(currentProbeVal)
                            : "50"
                        );
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setProbeNumericDraft(raw);
                        if (/^\d+$/.test(raw.trim())) {
                          const n = Number(raw.trim());
                          if (n >= 1 && n <= 100) onChangeProbeTestValue(n);
                        }
                      }}
                      onBlur={() => {
                        setIsProbeNumericFocused(false);
                        const trimmed = probeNumericDraft.trim();
                        if (!trimmed) return;
                        const n = Number(trimmed);
                        if (!Number.isFinite(n)) return;
                        onChangeProbeTestValue(n === -1 ? -1 : clampNumericEffort(n));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-16 rounded-md border border-border bg-surface-2 px-2 py-1 text-center font-mono text-xs text-text-main outline-none focus:border-brand-500/50"
                    />
                  )}
                </>
              ) : schema === "binary_toggle" ? (
                <select
                  aria-label={`Probe test value for ${modelId}`}
                  value={probeStrVal === "off" ? "off" : "enabled"}
                  disabled={isProbing || saving}
                  onChange={(e) => onChangeProbeTestValue(e.target.value)}
                  className="rounded-md border border-border bg-surface-2 px-2 py-1 text-xs text-text-main outline-none focus:border-brand-500/50"
                >
                  {BINARY_PROBE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label={`Probe test value for ${modelId}`}
                  value={
                    STANDARD_PROBE_OPTIONS.some((opt) => opt.value === probeStrVal)
                      ? probeStrVal
                      : "high"
                  }
                  disabled={isProbing || saving}
                  onChange={(e) => onChangeProbeTestValue(e.target.value)}
                  className="rounded-md border border-border bg-surface-2 px-2 py-1 text-xs text-text-main outline-none focus:border-brand-500/50"
                >
                  {STANDARD_PROBE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              <Tooltip text={probeDisabledReason} position="top">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  icon="psychology"
                  loading={isProbing}
                  disabled={isDirtyForTest || isConnectionDisabled || isProbing || saving}
                  onClick={() =>
                    onTestReasoning(
                      schema === "numeric_effort" && typeof currentProbeVal === "number"
                        ? clampNumericEffort(currentProbeVal)
                        : currentProbeVal
                    )
                  }
                >
                  {isProbing ? "Testing..." : "Test Reasoning"}
                </Button>
              </Tooltip>
            </div>
          </div>

          {lastProbe && (
            <div className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${probeBoxStyle}`}>
              <Icon name={probeIcon} className="mt-0.5 shrink-0 text-[15px]" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                  <span>{probeStatusLabel}</span>
                  {lastProbe.testedValue !== undefined && lastProbe.testedValue !== null && (
                    <span className="inline-flex items-center gap-1 font-normal opacity-90">
                      <span>·</span>
                      <span>Tested:</span>
                      <code className="rounded bg-black/10 px-1 py-px font-mono text-[10px] dark:bg-white/10">
                        {String(lastProbe.testedValue)}
                      </code>
                    </span>
                  )}
                  {typeof lastProbe.httpStatus === "number" && lastProbe.status === "rejected" && (
                    <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-normal opacity-90">
                      <span>HTTP</span>
                      <span>{lastProbe.httpStatus}</span>
                    </span>
                  )}
                  {typeof lastProbe.latencyMs === "number" && (
                    <span className="inline-flex items-center font-mono text-[10px] font-normal opacity-90">
                      <span>{lastProbe.latencyMs}</span>
                      <span>ms</span>
                    </span>
                  )}
                </div>
                {lastProbe.note && (
                  <p className="mt-0.5 break-words leading-snug opacity-95">
                    {lastProbe.note}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

ModelReasoningPanel.propTypes = {
  modelId: PropTypes.string.isRequired,
  rule: PropTypes.object,
  probeTestValue: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChangeProbeTestValue: PropTypes.func.isRequired,
  onRuleChange: PropTypes.func.isRequired,
  onResetRule: PropTypes.func.isRequired,
  onTestReasoning: PropTypes.func.isRequired,
  isProbing: PropTypes.bool.isRequired,
  isDirtyForTest: PropTypes.bool.isRequired,
  isConnectionDisabled: PropTypes.bool.isRequired,
  saving: PropTypes.bool.isRequired,
  onCollapse: PropTypes.func.isRequired,
};

const WEB_ONLY_KINDS = new Set(["webSearch", "webFetch"]);
const UNSUPPORTED_TEST_KINDS = new Set(["webSearch", "webFetch", "video", "music", "tts"]);
const LIVE_CATALOG_SET = new Set([
  "cursor",
  "cline",
  "clinepass",
  "zed",
  "claude",
  "commandcode",
  "antigravity",
]);
const SUPPORTS_MODELS_ENDPOINT = new Set([
  ...LIVE_CATALOG_SET,
  "codex",
  "qoder",
  "qoder-cn",
  "gemini-cli",
  "grok-cli",
  "kiro",
  "kimchi",
  "ollama-local",
  "openai",
  "openrouter",
  "anthropic",
  "gemini",
  "github",
  "deepseek",
  "groq",
  "xai",
  "mistral",
  "together",
  "fireworks",
  "cerebras",
  "cohere",
  "nebius",
  "siliconflow",
  "hyperbolic",
  "ollama",
  "chutes",
  "nvidia",
  "synthetic",
  "nous",
]);

function matchesKindFilter(model, kindFilter) {
  if (!kindFilter) return true;
  if (Array.isArray(model?.kinds) && model.kinds.length > 0) {
    return model.kinds.includes(kindFilter);
  }
  return getModelKind(model, "llm") === kindFilter;
}

function normalizeModelEntry(entry, { staticIdSet, fallbackKind = "llm", forceCustom = false } = {}) {
  const id = typeof entry === "string"
    ? entry.trim()
    : String(entry?.id || entry?.slug || entry?.model || "").trim();
  if (!id) return null;
  const rawName = typeof entry === "object" && entry ? (entry.name || entry.displayName || id) : id;
  const kind = typeof entry === "object" && entry
    ? getModelKind(entry, entry.type || fallbackKind)
    : fallbackKind;
  const isCustom = forceCustom || Boolean(entry?.isCustom) || (staticIdSet ? !staticIdSet.has(id) : false);
  return {
    id,
    name: String(rawName || id),
    kind,
    isCustom,
    isProviderFallback: Boolean(entry?.isProviderFallback),
  };
}

function getStaticModelsForProvider(providerId, kindFilter, providerInfo, displayName) {
  const baseStatic = getModelsByProviderId(providerId);
  const filteredStatic = baseStatic.filter((m) => matchesKindFilter(m, kindFilter));
  const merged = [...filteredStatic];
  const seen = new Set(merged.map((m) => m.id));

  if (kindFilter === "tts") {
    const ttsTableModels = getProviderModels(`${providerId}-tts-models`) || [];
    const ttsConfigModels = Array.isArray(providerInfo?.ttsConfig?.models)
      ? providerInfo.ttsConfig.models
      : [];
    for (const m of [...ttsTableModels, ...ttsConfigModels]) {
      if (!m?.id || seen.has(m.id)) continue;
      seen.add(m.id);
      merged.push({ ...m, kind: "tts" });
    }
    // TTS providers without tts models in getModelsByProviderId use provider-level fallback in pickers
    if (filteredStatic.length === 0 && providerId && !seen.has(providerId)) {
      seen.add(providerId);
      merged.push({
        id: providerId,
        name: `${displayName || providerId} (Provider-level / All voices)`,
        kind: "tts",
        isProviderFallback: true,
      });
    }
  } else if (kindFilter === "image" && filteredStatic.length === 0 && providerId && !seen.has(providerId)) {
    seen.add(providerId);
    merged.push({
      id: providerId,
      name: `${displayName || providerId} (Provider-level)`,
      kind: "image",
      isProviderFallback: true,
    });
  }

  return merged;
}

function buildStaticKindMap(providerId, providerInfo) {
  const map = new Map();
  for (const m of getModelsByProviderId(providerId)) {
    if (!m?.id) continue;
    const kinds = Array.isArray(m.kinds) && m.kinds.length > 0
      ? m.kinds
      : [getModelKind(m, "llm")];
    map.set(m.id, new Set(kinds));
  }
  const ttsExtra = [
    ...(getProviderModels(`${providerId}-tts-models`) || []),
    ...(Array.isArray(providerInfo?.ttsConfig?.models) ? providerInfo.ttsConfig.models : []),
  ];
  for (const m of ttsExtra) {
    if (!m?.id) continue;
    if (!map.has(m.id)) map.set(m.id, new Set());
    map.get(m.id).add("tts");
  }
  return map;
}

function ConnectionModelsModalInner({
  isOpen,
  connection,
  providerId,
  providerAlias,
  providerName,
  kindFilter,
  catalogModels,
  onSaved,
  onClose,
}) {
  const effectiveProviderId = providerId || connection?.provider || "";
  const providerInfo = AI_PROVIDERS[effectiveProviderId] || null;
  const displayAlias =
    providerAlias ||
    connection?.providerSpecificData?.prefix ||
    getProviderAlias(effectiveProviderId) ||
    effectiveProviderId;
  const displayName =
    providerName ||
    providerInfo?.name ||
    connection?.providerSpecificData?.nodeName ||
    effectiveProviderId;

  const isCompatible =
    isOpenAICompatibleProvider(effectiveProviderId) ||
    isAnthropicCompatibleProvider(effectiveProviderId);

  const serviceKinds = useMemo(() => (
    Array.isArray(providerInfo?.serviceKinds) && providerInfo.serviceKinds.length > 0
      ? providerInfo.serviceKinds
      : ["llm"]
  ), [providerInfo]);

  const isPureWebProvider = serviceKinds.every((k) => WEB_ONLY_KINDS.has(k));
  const isProviderAsModel =
    kindFilter === "webSearch" ||
    kindFilter === "webFetch" ||
    (!kindFilter && isPureWebProvider);

  const hasParentCatalog = Array.isArray(catalogModels);
  const canAutoFetchLive =
    !isProviderAsModel &&
    !hasParentCatalog &&
    Boolean(connection?.id) &&
    (isCompatible || LIVE_CATALOG_SET.has(effectiveProviderId));
  const canManualFetchLive =
    !isProviderAsModel &&
    Boolean(connection?.id) &&
    (isCompatible || SUPPORTS_MODELS_ENDPOINT.has(effectiveProviderId));

  const savedTag = (connection?.accountTag || "").trim().toLowerCase();
  const savedAllowedModels = useMemo(
    () => normalizeAllowedModels(connection?.allowedModels || []),
    [connection]
  );

  const staticKindMap = useMemo(
    () => buildStaticKindMap(effectiveProviderId, providerInfo),
    [effectiveProviderId, providerInfo]
  );

  const staticModelsList = useMemo(
    () => getStaticModelsForProvider(effectiveProviderId, kindFilter, providerInfo, displayName),
    [effectiveProviderId, kindFilter, providerInfo, displayName]
  );

  const staticIdSet = useMemo(
    () => new Set(staticModelsList.map((m) => m.id)),
    [staticModelsList]
  );

  const [fetchedCustomModels, setFetchedCustomModels] = useState([]);
  const [fetchedLiveModels, setFetchedLiveModels] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(() => !isProviderAsModel && !hasParentCatalog);
  const [fetchingLive, setFetchingLive] = useState(false);
  const [liveFetchNote, setLiveFetchNote] = useState("");

  // Partition saved allowedModels so editing one media kind never wipes out other kinds on multi-kind providers
  const { initialForKind, initialPreservedOther } = useMemo(() => {
    if (!kindFilter) {
      return { initialForKind: savedAllowedModels, initialPreservedOther: [] };
    }
    if (kindFilter === "webSearch" || kindFilter === "webFetch") {
      const preserved = savedAllowedModels.filter((id) => id !== effectiveProviderId && id !== "*");
      return { initialForKind: savedAllowedModels, initialPreservedOther: preserved };
    }
    const forKind = [];
    const preserved = [];
    for (const id of savedAllowedModels) {
      const knownKinds = staticKindMap.get(id);
      if (knownKinds && !knownKinds.has(kindFilter)) {
        preserved.push(id);
      } else if (id === effectiveProviderId && !staticIdSet.has(effectiveProviderId)) {
        // Provider-as-model token from webSearch/webFetch on multi-kind provider
        preserved.push(id);
      } else {
        forKind.push(id);
      }
    }
    return { initialForKind: forKind, initialPreservedOther: preserved };
  }, [kindFilter, savedAllowedModels, effectiveProviderId, staticKindMap, staticIdSet]);

  const [accountTag, setAccountTag] = useState(() => connection?.accountTag || "");
  const [tagTouched, setTagTouched] = useState(false);
  const [isolated, setIsolated] = useState(() => connection?.isolated !== false);
  const [allowProviderAccess, setAllowProviderAccess] = useState(() => (
    savedAllowedModels.includes(effectiveProviderId) || savedAllowedModels.includes("*")
  ));
  const [selectedModels, setSelectedModels] = useState(() => new Set(initialForKind));
  const [manualAddedModels, setManualAddedModels] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [customModelInput, setCustomModelInput] = useState("");
  const [modelReasoning, setModelReasoning] = useState(() =>
    normalizeInitialModelReasoning(connection?.modelReasoning)
  );
  const [expandedReasoningId, setExpandedReasoningId] = useState(null);
  const [probeTestValues, setProbeTestValues] = useState({});
  const [probingIds, setProbingIds] = useState(() => new Set());
  const [testingIds, setTestingIds] = useState(() => new Set());
  const [testResults, setTestResults] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Fetch custom + optional live models when parent didn't pass catalogModels
  useEffect(() => {
    if (isProviderAsModel || hasParentCatalog || !connection?.id) {
      return undefined;
    }
    let cancelled = false;

    const matchingAliases = new Set(
      [effectiveProviderId, getProviderAlias(effectiveProviderId), displayAlias].filter(Boolean)
    );

    const customPromise = fetch("/api/models/custom", { cache: "no-store" })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.models)) return;
        const rows = data.models
          .filter((m) => m?.id && matchingAliases.has(m.providerAlias) && matchesKindFilter(m, kindFilter))
          .map((m) => ({
            id: m.id,
            name: m.name || m.id,
            kind: getModelKind(m, kindFilter || "llm"),
            isCustom: true,
          }));
        setFetchedCustomModels(rows);
      })
      .catch(() => {});

    const livePromise = canAutoFetchLive
      ? fetch(`/api/providers/${connection.id}/models`, { cache: "no-store" })
          .then(async (res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (cancelled || !Array.isArray(data?.models)) return;
            const rows = data.models
              .filter((m) => m?.id && matchesKindFilter(m, kindFilter))
              .map((m) => ({
                id: m.id,
                name: m.name || m.displayName || m.id,
                kind: getModelKind(m, kindFilter || "llm"),
                isCustom: false,
              }));
            setFetchedLiveModels(rows);
          })
          .catch(() => {})
      : Promise.resolve();

    Promise.allSettled([customPromise, livePromise]).finally(() => {
      if (!cancelled) setLoadingCatalog(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    isProviderAsModel,
    hasParentCatalog,
    connection?.id,
    effectiveProviderId,
    displayAlias,
    kindFilter,
    canAutoFetchLive,
  ]);

  // Move any saved model IDs that turned out to be custom models of another kind into preservedOther
  const otherKindCustomIdSet = useMemo(() => {
    if (!kindFilter) return new Set();
    const set = new Set();
    for (const m of fetchedCustomModels) {
      if (m.kind && m.kind !== kindFilter) set.add(m.id);
    }
    return set;
  }, [fetchedCustomModels, kindFilter]);

  // Combined deduplicated model list for checklist
  const allCatalogModels = useMemo(() => {
    if (isProviderAsModel) return [];
    const seen = new Set();
    const out = [];

    const pushEntry = (raw, { forceCustom = false } = {}) => {
      const normalized = normalizeModelEntry(raw, {
        staticIdSet,
        fallbackKind: kindFilter || "llm",
        forceCustom,
      });
      if (!normalized || seen.has(normalized.id)) return;
      seen.add(normalized.id);
      out.push(normalized);
    };

    if (hasParentCatalog) {
      for (const m of catalogModels) {
        if (!matchesKindFilter(m, kindFilter)) continue;
        pushEntry(m);
      }
    } else {
      for (const m of staticModelsList) pushEntry(m);
    }

    for (const m of fetchedLiveModels) pushEntry(m);
    for (const m of fetchedCustomModels) pushEntry(m, { forceCustom: true });
    for (const m of manualAddedModels) pushEntry(m, { forceCustom: true });

    // Ensure every saved model on connection.allowedModels (for this kind) is visible in checklist
    for (const savedId of initialForKind) {
      if (!savedId || otherKindCustomIdSet.has(savedId)) continue;
      pushEntry(
        { id: savedId, name: savedId, kind: kindFilter || "llm" },
        { forceCustom: !staticIdSet.has(savedId) }
      );
    }

    return out;
  }, [
    isProviderAsModel,
    hasParentCatalog,
    catalogModels,
    kindFilter,
    staticModelsList,
    fetchedLiveModels,
    fetchedCustomModels,
    manualAddedModels,
    initialForKind,
    otherKindCustomIdSet,
    staticIdSet,
  ]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allCatalogModels;
    return allCatalogModels.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        (m.name && m.name.toLowerCase().includes(q))
    );
  }, [allCatalogModels, searchQuery]);

  const savedAllowedSet = useMemo(() => new Set(savedAllowedModels), [savedAllowedModels]);
  const tagValidation = useMemo(() => validateAccountTagInput(accountTag), [accountTag]);
  const showTagValidationError =
    !tagValidation.ok && (tagTouched || accountTag.trim().length > 0);
  const previewTag = accountTag.trim() || "...";

  const handleAutoSlug = () => {
    setSaveError("");
    const currentNormalized = normalizeAccountTag(accountTag);
    const sourceFallback =
      normalizeAccountTag(
        connection?.name || connection?.email || connection?.displayName || ""
      ) || "account";
    const nextTag =
      currentNormalized && currentNormalized !== accountTag.trim()
        ? currentNormalized
        : sourceFallback;
    setAccountTag(nextTag);
    setTagTouched(true);
  };

  const handleFetchLiveNow = async () => {
    if (!connection?.id || fetchingLive) return;
    setFetchingLive(true);
    setLiveFetchNote("");
    try {
      const res = await fetch(`/api/providers/${connection.id}/models`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLiveFetchNote(data?.error || `Failed to fetch live models (${res.status})`);
        return;
      }
      const rows = (Array.isArray(data?.models) ? data.models : [])
        .filter((m) => m?.id && matchesKindFilter(m, kindFilter))
        .map((m) => ({
          id: m.id,
          name: m.name || m.displayName || m.id,
          kind: getModelKind(m, kindFilter || "llm"),
          isCustom: false,
        }));
      setFetchedLiveModels(rows);
      if (rows.length === 0) {
        setLiveFetchNote(data?.warning || "No live models returned from account.");
      }
    } catch {
      setLiveFetchNote("Network error fetching live models.");
    } finally {
      setFetchingLive(false);
    }
  };

  const toggleModel = (modelId) => {
    setSelectedModels((prev) => {
      const next = new Set(prev);
      if (next.has(modelId)) next.delete(modelId);
      else next.add(modelId);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedModels((prev) => {
      const next = new Set(prev);
      for (const m of filteredModels) next.add(m.id);
      return next;
    });
  };

  const handleClearAll = () => {
    setSelectedModels(new Set());
  };

  const allFilteredSelected =
    filteredModels.length > 0 && filteredModels.every((m) => selectedModels.has(m.id));

  const handleAddCustomModel = () => {
    let raw = customModelInput.trim();
    if (!raw) return;

    // Strip accidental provider/ or provider@tag/ prefix (skip fal-ai whose real IDs start with fal-ai/)
    const slashIdx = raw.indexOf("/");
    if (slashIdx > 0) {
      const head = raw.slice(0, slashIdx);
      const atIdx = head.indexOf("@");
      const headAlias = (atIdx > 0 ? head.slice(0, atIdx) : head).toLowerCase();
      if (
        (displayAlias && displayAlias !== "fal-ai" && headAlias === displayAlias.toLowerCase()) ||
        (atIdx > 0 && headAlias === effectiveProviderId.toLowerCase())
      ) {
        raw = raw.slice(slashIdx + 1).trim();
      }
    }

    if (!raw) return;

    if (!allCatalogModels.some((m) => m.id === raw)) {
      setManualAddedModels((prev) => [
        ...prev,
        { id: raw, name: raw, kind: kindFilter || "llm", isCustom: true },
      ]);
    }
    setSelectedModels((prev) => {
      const next = new Set(prev);
      next.add(raw);
      return next;
    });
    setCustomModelInput("");
  };

  const handleTestModel = async (model) => {
    if (testingIds.has(model.id)) return;
    const resolvedKind = kindFilter || model.kind || "llm";
    const targetModel = savedTag
      ? `${displayAlias}@${savedTag}/${model.id}`
      : `${displayAlias}/${model.id}`;

    setTestingIds((prev) => new Set(prev).add(model.id));
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: targetModel, kind: resolvedKind }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setTestResults((prev) => ({
          ...prev,
          [model.id]: { status: "ok", latencyMs: data.latencyMs ?? null, error: null },
        }));
      } else {
        setTestResults((prev) => ({
          ...prev,
          [model.id]: {
            status: "error",
            latencyMs: data?.latencyMs ?? null,
            error: data?.error || `HTTP ${res.status}`,
          },
        }));
      }
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [model.id]: { status: "error", latencyMs: null, error: "Network error" },
      }));
    } finally {
      setTestingIds((prev) => {
        const next = new Set(prev);
        next.delete(model.id);
        return next;
      });
    }
  };

  const handleTestReasoning = async (model, testValue) => {
    if (probingIds.has(model.id)) return;
    const targetModel = savedTag
      ? `${displayAlias}@${savedTag}/${model.id}`
      : `${displayAlias}/${model.id}`;
    const currentRuleForModel = sanitizeReasoningRule(modelReasoning[model.id]);

    setProbingIds((prev) => new Set(prev).add(model.id));
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: targetModel,
          kind: "llm",
          reasoningProbe: {
            modelReasoningRule: currentRuleForModel,
            testValue,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      const status =
        data?.probeStatus && ["verified", "ignored", "rejected"].includes(data.probeStatus)
          ? data.probeStatus
          : (res.ok && data?.ok ? "verified" : "rejected");
      const nextProbe = {
        status,
        testedValue:
          data?.testedValue !== undefined && data?.testedValue !== null
            ? data.testedValue
            : testValue,
        note:
          typeof data?.note === "string" && data.note
            ? data.note
            : (typeof data?.error === "string" && data.error ? data.error : `HTTP ${res.status}`),
        ...(typeof data?.latencyMs === "number" && Number.isFinite(data.latencyMs) && data.latencyMs >= 0
          ? { latencyMs: Math.round(data.latencyMs) }
          : {}),
        httpStatus:
          typeof data?.status === "number" && Number.isInteger(data.status)
            ? data.status
            : res.status,
        testedAt: new Date().toISOString(),
      };
      setModelReasoning((prev) => ({
        ...prev,
        [model.id]: {
          ...sanitizeReasoningRule(prev[model.id]),
          lastProbe: nextProbe,
        },
      }));
    } catch {
      setModelReasoning((prev) => ({
        ...prev,
        [model.id]: {
          ...sanitizeReasoningRule(prev[model.id]),
          lastProbe: {
            status: "rejected",
            testedValue: testValue,
            note: "Network error while probing reasoning control",
            testedAt: new Date().toISOString(),
          },
        },
      }));
    } finally {
      setProbingIds((prev) => {
        const next = new Set(prev);
        next.delete(model.id);
        return next;
      });
    }
  };

  const handleSave = async () => {
    setSaveError("");
    const checkedTag = validateAccountTagInput(accountTag);
    if (!checkedTag.ok) {
      setTagTouched(true);
      setSaveError(checkedTag.error);
      return;
    }

    const checkedReasoning = buildCleanModelReasoningPayload(modelReasoning);
    if (!checkedReasoning.ok) {
      setSaveError(checkedReasoning.error);
      return;
    }

    const nextAllowedModels = isProviderAsModel
      ? normalizeAllowedModels(
          allowProviderAccess
            ? [...initialPreservedOther, effectiveProviderId]
            : initialPreservedOther
        )
      : normalizeAllowedModels([
          ...initialPreservedOther,
          ...Array.from(selectedModels),
        ]);

    setSaving(true);
    try {
      const res = await fetch(`/api/providers/${connection.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountTag: checkedTag.value,
          isolated,
          allowedModels: nextAllowedModels,
          modelReasoning: checkedReasoning.value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data?.error || `Failed to save settings (${res.status})`);
        return;
      }
      const updated = data?.connection || {
        ...connection,
        accountTag: checkedTag.value,
        isolated,
        allowedModels: nextAllowedModels,
        modelReasoning: checkedReasoning.value,
      };
      onSaved(updated);
      onClose();
    } catch {
      setSaveError("Network error while saving connection settings");
    } finally {
      setSaving(false);
    }
  };

  const connectionLabel =
    connection?.name?.trim() ||
    connection?.email?.trim() ||
    connection?.displayName?.trim() ||
    connection?.id?.slice(0, 8) ||
    "Account";
  const isConnectionDisabled = connection?.isActive === false;
  const tagChanged = accountTag.trim().toLowerCase() !== savedTag;

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title="Account Models & Isolation"
      size="xl"
      className="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Identity strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-2/60 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Icon name="account_circle" className="text-[18px] text-primary shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-main">{connectionLabel}</p>
              <p className="truncate text-xs text-text-muted">
                {displayName}
                {kindFilter ? ` · ${kindFilter}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isConnectionDisabled ? (
              <Badge variant="default" size="sm" dot>disabled</Badge>
            ) : (
              <Badge variant="success" size="sm" dot>active</Badge>
            )}
            {savedTag && (
              <Badge variant="default" size="sm" className="font-mono">
                @{savedTag}
              </Badge>
            )}
          </div>
        </div>

        {/* 1. Account Tag */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="connection-account-tag" className="text-sm font-semibold text-text-main">
              1. Account Tag
            </label>
            <Button
              type="button"
              size="xs"
              variant="secondary"
              icon="auto_fix_high"
              onClick={handleAutoSlug}
              disabled={saving}
            >
              Auto-slug
            </Button>
          </div>
          <Input
            id="connection-account-tag"
            value={accountTag}
            onChange={(e) => {
              setAccountTag(e.target.value);
              setTagTouched(true);
              if (saveError) setSaveError("");
            }}
            placeholder="e.g. akun1, pribadi, work-key"
            maxLength={ACCOUNT_TAG_MAX_LENGTH}
            error={showTagValidationError ? tagValidation.error : undefined}
            className="font-mono"
            disabled={saving}
          />
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
            <span>Routing format:</span>
            <code className="rounded bg-sidebar px-1.5 py-0.5 font-mono text-[11px] text-text-main break-all">
              {isProviderAsModel
                ? `${effectiveProviderId}@${previewTag}`
                : `${displayAlias}@${previewTag}/<model-id>`}
            </code>
          </div>
        </section>

        {/* 2. Isolation Mode */}
        <section className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-text-main">2. Isolation Mode</span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Isolation Mode">
            <button
              type="button"
              role="radio"
              aria-checked={isolated}
              onClick={() => setIsolated(true)}
              disabled={saving}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                isolated
                  ? "border-brand-500 bg-brand-500/8 ring-1 ring-brand-500/30"
                  : "border-border bg-surface-2/40 hover:border-border/80 hover:bg-surface-2/70"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Icon name="lock" className={`text-[18px] ${isolated ? "text-primary" : "text-text-muted"}`} />
                  <span className="text-sm font-semibold text-text-main">Isolated</span>
                </div>
                <Badge variant={isolated ? "primary" : "default"} size="sm">
                  Default
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-text-muted">
                Only reachable via <code className="font-mono text-text-main">@{previewTag}</code> or when assigned inside a Combo / Alias. Quota is never touched by shared pool calls.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={!isolated}
              onClick={() => setIsolated(false)}
              disabled={saving}
              className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all ${
                !isolated
                  ? "border-brand-500 bg-brand-500/8 ring-1 ring-brand-500/30"
                  : "border-border bg-surface-2/40 hover:border-border/80 hover:bg-surface-2/70"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Icon name="public" className={`text-[18px] ${!isolated ? "text-primary" : "text-text-muted"}`} />
                  <span className="text-sm font-semibold text-text-main">Shared Pool</span>
                </div>
                <Badge variant={!isolated ? "info" : "default"} size="sm">
                  Pool
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-text-muted">
                Joins the shared pool (<code className="font-mono text-text-main">{isProviderAsModel ? effectiveProviderId : `${displayAlias}/<model>`}</code>) for checked models below and appears in <code className="font-mono text-text-main">/v1/models</code>.
              </p>
            </button>
          </div>
        </section>

        {/* 3. Allowed Models */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-text-main">
              <span>3.</span>{" "}
              <span>{isProviderAsModel ? "Allowed Access" : "Allowed Models"}</span>
            </span>
            {!isProviderAsModel && (
              <Badge variant={selectedModels.size > 0 ? "primary" : "warning"} size="sm">
                <span className="inline-flex items-center gap-1">
                  <span>{selectedModels.size}</span>
                  <span>selected</span>
                </span>
              </Badge>
            )}
          </div>

          {isProviderAsModel ? (
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/40 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <Toggle
                checked={allowProviderAccess}
                onChange={setAllowProviderAccess}
                disabled={saving}
                label="Allow Search / Fetch for this account"
                description={
                  allowProviderAccess ? (
                    <span>
                      <span>Enabled for</span>{" "}
                      <code className="font-mono text-text-main">
                        {effectiveProviderId}@{previewTag}
                      </code>
                      {!isolated && (
                        <>
                          {" "}
                          <span>and shared</span>{" "}
                          <code className="font-mono text-text-main">{effectiveProviderId}</code>
                        </>
                      )}
                    </span>
                  ) : (
                    "Blocked — no Search / Fetch requests can route to this account"
                  )
                }
              />
              <Badge variant={allowProviderAccess ? "success" : "warning"} size="sm" className="self-start sm:self-center shrink-0">
                {allowProviderAccess ? "Allowed" : "Blocked"}
              </Badge>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {/* Search + Toolbar */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1 min-w-0">
                  <Input
                    icon="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter models by ID or name..."
                    inputClassName="pr-8"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main"
                    >
                      <Icon name="close" className="text-[16px]" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canManualFetchLive && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon="sync"
                      loading={fetchingLive}
                      onClick={handleFetchLiveNow}
                      disabled={fetchingLive || saving}
                    >
                      {fetchingLive ? "Fetching..." : "Fetch Live"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleSelectAllFiltered}
                    disabled={filteredModels.length === 0 || allFilteredSelected || saving}
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleClearAll}
                    disabled={selectedModels.size === 0 || saving}
                  >
                    Clear All
                  </Button>
                </div>
              </div>

              {liveFetchNote && (
                <p className="text-xs text-amber-600 dark:text-amber-400 break-words">
                  {liveFetchNote}
                </p>
              )}

              {/* Quick Add custom model ID */}
              <div className="flex gap-2">
                <div className="flex-1 min-w-0">
                  <Input
                    value={customModelInput}
                    onChange={(e) => setCustomModelInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomModel();
                      }
                    }}
                    placeholder="Add custom model ID (e.g. gpt-5.5 or vendor/model)"
                    disabled={saving}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  icon="add"
                  onClick={handleAddCustomModel}
                  disabled={!customModelInput.trim() || saving}
                >
                  Add
                </Button>
              </div>

              {/* Checklist */}
              <div className={`overflow-y-auto rounded-xl border border-border bg-surface-2/30 divide-y divide-border-subtle custom-scrollbar ${expandedReasoningId ? "max-h-[420px]" : "max-h-[320px]"}`}>
                {loadingCatalog ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-text-muted">
                    <Icon name="progress_activity" className="animate-spin text-[16px]" />
                    <span>Loading models...</span>
                  </div>
                ) : filteredModels.length === 0 ? (
                  <div className="py-8 px-4 text-center text-xs text-text-muted">
                    {allCatalogModels.length === 0
                      ? "No built-in models for this provider yet. Add a custom model ID above."
                      : "No models match your search filter."}
                  </div>
                ) : (
                  filteredModels.map((model) => {
                    const isChecked = selectedModels.has(model.id);
                    const rowKind = kindFilter || model.kind || "llm";
                    const canConfigureReasoning = rowKind === "llm" && !model.isProviderFallback;
                    const canTestKind =
                      !UNSUPPORTED_TEST_KINDS.has(rowKind) && !model.isProviderFallback;
                    const selectionChanged =
                      selectedModels.has(model.id) !== savedAllowedSet.has(model.id);
                    const isSavedAllowed =
                      savedAllowedSet.has(model.id) || savedAllowedSet.has("*");
                    const isDirtyForTest = tagChanged || selectionChanged || !isSavedAllowed;
                    const isTesting = testingIds.has(model.id);
                    const isProbing = probingIds.has(model.id);
                    const testResult = testResults[model.id] || null;
                    const modelRule = modelReasoning[model.id] || null;
                    const reasoningBadge = canConfigureReasoning
                      ? getReasoningBadgeInfo(modelRule)
                      : null;
                    const isReasoningExpanded =
                      canConfigureReasoning && expandedReasoningId === model.id;
                    const testDisabledReason = isConnectionDisabled
                      ? "Enable connection first to test"
                      : isDirtyForTest
                        ? "Save changes first to test"
                        : "Test model on this account";

                    return (
                      <div
                        key={model.id}
                        className="flex flex-col gap-1 px-3 py-2 transition-colors hover:bg-surface-2/70"
                      >
                        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:flex-nowrap">
                          <label className="flex min-w-[160px] flex-1 cursor-pointer items-start gap-2.5 sm:items-center">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleModel(model.id)}
                              disabled={saving}
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-border text-brand-500 focus:ring-brand-500 sm:mt-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <code className="break-all font-mono text-xs text-text-main">
                                  {model.id}
                                </code>
                                {model.isCustom && (
                                  <Badge variant="info" size="sm">
                                    custom
                                  </Badge>
                                )}
                                {!kindFilter && model.kind && model.kind !== "llm" && (
                                  <Badge variant="default" size="sm">
                                    {model.kind}
                                  </Badge>
                                )}
                              </div>
                              {model.name && model.name !== model.id && (
                                <span className="block truncate text-[11px] text-text-muted">
                                  {model.name}
                                </span>
                              )}
                            </div>
                          </label>

                          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:ml-0">
                            {testResult?.status === "ok" && (
                              <Badge variant="success" size="sm" icon="check_circle">
                                {testResult.latencyMs != null ? `${testResult.latencyMs}ms` : "OK"}
                              </Badge>
                            )}
                            {testResult?.status === "error" && (
                              <Badge variant="error" size="sm" icon="cancel">
                                Error
                              </Badge>
                            )}
                            {reasoningBadge && (
                              <Badge
                                variant={reasoningBadge.variant}
                                size="sm"
                                dot={reasoningBadge.hasDot}
                              >
                                <span className="inline-flex items-center gap-1">
                                  <span>{reasoningBadge.primaryText}</span>
                                  {reasoningBadge.secondaryText && (
                                    <>
                                      <span>·</span>
                                      <span>{reasoningBadge.secondaryText}</span>
                                    </>
                                  )}
                                  {reasoningBadge.valueText && (
                                    <>
                                      <span>:</span>
                                      <span className="font-mono">{reasoningBadge.valueText}</span>
                                    </>
                                  )}
                                </span>
                              </Badge>
                            )}
                            {canConfigureReasoning && (
                              <Tooltip text="Reasoning config" position="left">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedReasoningId((prev) =>
                                      prev === model.id ? null : model.id
                                    )
                                  }
                                  disabled={saving}
                                  aria-label={`Configure reasoning for ${model.id}`}
                                  aria-expanded={isReasoningExpanded}
                                  className={`rounded-md p-1 transition-colors ${
                                    isReasoningExpanded
                                      ? "bg-primary/12 text-primary"
                                      : reasoningBadge
                                        ? "text-primary hover:bg-surface-3"
                                        : "text-text-muted hover:bg-surface-3 hover:text-primary"
                                  }`}
                                >
                                  <Icon name="tune" className="text-[16px]" />
                                </button>
                              </Tooltip>
                            )}
                            {canTestKind && (
                              <Tooltip text={testDisabledReason} position="left">
                                <button
                                  type="button"
                                  onClick={() => handleTestModel(model)}
                                  disabled={isDirtyForTest || isConnectionDisabled || isTesting || saving}
                                  aria-label={`Test ${model.id}`}
                                  className={`rounded-md p-1 transition-colors ${
                                    isDirtyForTest || isConnectionDisabled
                                      ? "text-text-muted/40 cursor-not-allowed"
                                      : "text-text-muted hover:bg-surface-3 hover:text-primary"
                                  }`}
                                >
                                  <Icon name={isTesting ? "progress_activity" : "science"} className={`text-[16px] ${isTesting ? "animate-spin" : ""}`} />
                                </button>
                              </Tooltip>
                            )}
                          </div>
                        </div>

                        {testResult?.status === "error" && testResult?.error && (
                          <p className="pl-6 text-[11px] text-red-500 break-words">
                            {testResult.error}
                          </p>
                        )}

                        {isReasoningExpanded && (
                          <ModelReasoningPanel
                            modelId={model.id}
                            rule={modelRule}
                            probeTestValue={probeTestValues[model.id]}
                            onChangeProbeTestValue={(val) =>
                              setProbeTestValues((prev) => ({ ...prev, [model.id]: val }))
                            }
                            onRuleChange={(nextRule) =>
                              setModelReasoning((prev) => ({
                                ...prev,
                                [model.id]: nextRule,
                              }))
                            }
                            onResetRule={() => {
                              setModelReasoning((prev) => {
                                const next = { ...prev };
                                delete next[model.id];
                                return next;
                              });
                            }}
                            onTestReasoning={(val) => handleTestReasoning(model, val)}
                            isProbing={isProbing}
                            isDirtyForTest={isDirtyForTest}
                            isConnectionDisabled={isConnectionDisabled}
                            saving={saving}
                            onCollapse={() => setExpandedReasoningId(null)}
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </section>

        {/* Inline API Save Error */}
        {saveError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            <Icon name="error" className="text-[16px] shrink-0 mt-0.5" />
            <span className="break-words">{saveError}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

ConnectionModelsModalInner.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  connection: PropTypes.object.isRequired,
  providerId: PropTypes.string,
  providerAlias: PropTypes.string,
  providerName: PropTypes.string,
  kindFilter: PropTypes.string,
  catalogModels: PropTypes.array,
  onSaved: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default function ConnectionModelsModal({
  isOpen,
  connection,
  providerId,
  providerAlias,
  providerName,
  kindFilter = null,
  catalogModels,
  onSaved,
  onClose,
}) {
  if (!isOpen || !connection) return null;

  return (
    <ConnectionModelsModalInner
      key={connection.id || "connection-models"}
      isOpen={isOpen}
      connection={connection}
      providerId={providerId}
      providerAlias={providerAlias}
      providerName={providerName}
      kindFilter={kindFilter}
      catalogModels={catalogModels}
      onSaved={onSaved}
      onClose={onClose}
    />
  );
}

ConnectionModelsModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    provider: PropTypes.string,
    isActive: PropTypes.bool,
    accountTag: PropTypes.string,
    isolated: PropTypes.bool,
    allowedModels: PropTypes.arrayOf(PropTypes.string),
    modelReasoning: PropTypes.object,
    providerSpecificData: PropTypes.object,
  }),
  providerId: PropTypes.string,
  providerAlias: PropTypes.string,
  providerName: PropTypes.string,
  kindFilter: PropTypes.string,
  catalogModels: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string,
      kind: PropTypes.string,
      type: PropTypes.string,
      isCustom: PropTypes.bool,
    })
  ),
  onSaved: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
