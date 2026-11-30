export const REASONING_SCHEMAS = [
  "auto",
  "passthrough",
  "effort_string",
  "nested_effort",
  "nested_enabled_effort",
  "nested_literal",
  "binary_toggle",
  "anthropic_budget",
  "qwen_budget",
  "numeric_effort",
];

export const REASONING_SCHEMA_SET = new Set(REASONING_SCHEMAS);

export const CUSTOM_REASONING_SCHEMAS = new Set([
  "effort_string",
  "nested_effort",
  "nested_enabled_effort",
  "nested_literal",
  "binary_toggle",
  "anthropic_budget",
  "qwen_budget",
  "numeric_effort",
]);

export const REASONING_BEHAVIORS = ["default", "fallback", "force"];
export const REASONING_BEHAVIOR_SET = new Set(REASONING_BEHAVIORS);

export const REASONING_OFF_KEYWORDS = {
  effort_string: ["off", "none"],
  nested_literal: ["false", "none"],
  binary_toggle: ["disabled", "disable"],
};

export const REASONING_DEFAULT_OFF_KEYWORD = {
  effort_string: "off",
  nested_literal: "false",
  binary_toggle: "disabled",
};

export const REASONING_UNLIMITED_MODES = ["omit", "minus_one"];
export const REASONING_UNLIMITED_MODE_SET = new Set(REASONING_UNLIMITED_MODES);

export const ANTHROPIC_BUDGET_MAP = {
  minimal: 1024,
  low: 1024,
  medium: 4096,
  high: 8192,
  xhigh: 32768,
  max: 32768,
};

export const QWEN_BUDGET_MAP = {
  minimal: 1024,
  low: 1024,
  medium: 4096,
  high: 8192,
  xhigh: 32768,
  max: 32768,
};

export const NUMERIC_EFFORT_MAP = {
  minimal: 10,
  low: 25,
  medium: 50,
  high: 75,
  xhigh: 90,
  max: 100,
  auto: 50,
  unlimited: -1,
};

export const REASONING_DEFAULT_VALUES = [
  "off",
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "unlimited",
  "enabled",
];

export const VALID_REASONING_STRING_VALUES = new Set([
  ...REASONING_DEFAULT_VALUES,
  "auto",
  "ultra",
  "false",
  "disabled",
  "disable",
]);

export const THINKING_SUFFIX_OPTIONS = [
  "default",
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "unlimited",
];

export const PROBE_STATUSES = ["verified", "ignored", "rejected"];
export const PROBE_STATUS_SET = new Set(PROBE_STATUSES);

export const REASONING_OFF_STRING_SET = new Set([
  "off",
  "none",
  "false",
  "disabled",
  "disable",
]);

export const REASONING_DISCRETE_LEVEL_SET = new Set([
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
]);

export const REASONING_SCHEMA_META = {
  auto: {
    id: "auto",
    label: "Auto (IR-Gateway Default)",
    description: "Use IR-Gateway built-in capabilities and format translation.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: false,
  },
  passthrough: {
    id: "passthrough",
    label: "Passthrough",
    description: "Forward client reasoning fields untouched without stripping or injecting.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: false,
  },
  effort_string: {
    id: "effort_string",
    label: "Top-level reasoning_effort",
    description: "Top-level reasoning_effort string (off/none, minimal..max).",
    supportsOffKeyword: true,
    supportsUnlimitedMode: false,
  },
  nested_effort: {
    id: "nested_effort",
    label: "Nested reasoning.effort (OpenRouter)",
    description: "Off: { reasoning: { enabled: false } }, On: { reasoning: { effort } }.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: false,
  },
  nested_enabled_effort: {
    id: "nested_enabled_effort",
    label: "Nested reasoning.enabled + effort",
    description: "Off: { reasoning: { enabled: false } }, On: { reasoning: { enabled: true, effort } }.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: false,
  },
  nested_literal: {
    id: "nested_literal",
    label: "Nested reasoning.enabled literal",
    description: "Off: false/none, On: { reasoning: { enabled: level } }.",
    supportsOffKeyword: true,
    supportsUnlimitedMode: false,
  },
  binary_toggle: {
    id: "binary_toggle",
    label: "Thinking binary toggle",
    description: "{ thinking: { type: enabled | disabled/disable } }.",
    supportsOffKeyword: true,
    supportsUnlimitedMode: false,
  },
  anthropic_budget: {
    id: "anthropic_budget",
    label: "Anthropic thinking budget",
    description: "{ thinking: { type: enabled|disabled, budget_tokens } }.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: true,
  },
  qwen_budget: {
    id: "qwen_budget",
    label: "Qwen enable_thinking + budget",
    description: "{ enable_thinking: true|false, thinking_budget }.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: true,
  },
  numeric_effort: {
    id: "numeric_effort",
    label: "Numeric reasoning_effort (1-100)",
    description: "Off: reasoning_effort='off', On: integer 1..100 or -1.",
    supportsOffKeyword: false,
    supportsUnlimitedMode: false,
  },
};
