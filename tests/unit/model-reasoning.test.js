import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import {
  REASONING_SCHEMAS,
  ANTHROPIC_BUDGET_MAP,
  QWEN_BUDGET_MAP,
  NUMERIC_EFFORT_MAP,
  THINKING_SUFFIX_OPTIONS,
} from "../../src/shared/constants/modelReasoning.js";
import {
  parseThinkingSuffix,
  stripThinkingSuffixKnown,
  parseComboSeatModel,
  formatComboSeatModel,
  defaultValueToConfig,
  validateModelReasoningInput,
  resolveConnectionModelReasoning,
} from "../../src/shared/utils/modelReasoning.js";
import {
  parseSuffix,
  stripThinkingSuffix,
  extractThinking,
  applyCustomReasoningSchema,
  applyThinking,
} from "../../open-sse/translator/concerns/thinkingUnified.js";
import { getCapabilitiesForModel, isGemini4Model } from "../../open-sse/providers/capabilities.js";
import { getModelUpstreamId } from "../../open-sse/config/providerModels.js";
import { translateRequest } from "../../open-sse/translator/index.js";
import { prepareClaudeRequest } from "../../open-sse/translator/formats/claude.js";
import { DefaultExecutor } from "../../open-sse/executors/default.js";

const originalDataDir = process.env.DATA_DIR;

describe("1. Shared constants & pure helpers (modelReasoning)", () => {
  it("exposes all 10 reasoning schemas and combo suffix options", () => {
    expect(REASONING_SCHEMAS).toEqual([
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
    ]);
    expect(THINKING_SUFFIX_OPTIONS).toEqual([
      "default",
      "off",
      "minimal",
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
      "unlimited",
    ]);
  });

  it("validates valid modelReasoning entries, normalizes defaults, and prunes pure auto/default", () => {
    const res = validateModelReasoningInput({
      " gpt-5 ": { schema: "auto", behavior: "default", defaultValue: "medium" },
      "custom-or": {
        schema: "nested_literal",
        offKeyword: "none",
        behavior: "fallback",
        defaultValue: "high",
      },
      "custom-num": {
        schema: "numeric_effort",
        behavior: "force",
        defaultValue: "50",
        lastProbe: {
          status: "verified",
          testedValue: 50,
          latencyMs: 120.4,
          httpStatus: 200,
          note: "Reasoning active",
        },
      },
      "custom-num-unlim": {
        schema: "numeric_effort",
        behavior: "force",
        defaultValue: -1,
      },
      "custom-claude": {
        schema: "anthropic_budget",
        unlimitedMode: "minus_one",
        behavior: "fallback",
        defaultValue: 16384,
      },
      "custom-pass": {
        schema: "passthrough",
      },
    });

    expect(res.ok).toBe(true);
    expect(res.value["gpt-5"]).toBeUndefined(); // pure auto/default pruned
    expect(res.value["custom-or"]).toEqual({
      schema: "nested_literal",
      offKeyword: "none",
      behavior: "fallback",
      defaultValue: "high",
    });
    expect(res.value["custom-num"]).toEqual({
      schema: "numeric_effort",
      behavior: "force",
      defaultValue: 50,
      lastProbe: {
        status: "verified",
        testedValue: 50,
        latencyMs: 120,
        httpStatus: 200,
        note: "Reasoning active",
      },
    });
    expect(res.value["custom-num-unlim"]).toEqual({
      schema: "numeric_effort",
      behavior: "force",
      defaultValue: -1,
    });
    expect(res.value["custom-claude"]).toEqual({
      schema: "anthropic_budget",
      unlimitedMode: "minus_one",
      behavior: "fallback",
      defaultValue: 16384,
    });
    expect(res.value["custom-pass"]).toEqual({
      schema: "passthrough",
      behavior: "default",
    });
  });

  it("rejects invalid modelReasoning inputs", () => {
    expect(validateModelReasoningInput(null).ok).toBe(false);
    expect(validateModelReasoningInput([]).ok).toBe(false);
    expect(validateModelReasoningInput("bad").ok).toBe(false);
    expect(validateModelReasoningInput({ "": { schema: "auto" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ "   ": { schema: "auto" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: "not-object" }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "unknown_schema" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "effort_string", behavior: "always" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "effort_string", offKeyword: "disabled" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "binary_toggle", offKeyword: "off" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "nested_literal", offKeyword: "off" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "anthropic_budget", unlimitedMode: "zero" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "numeric_effort", defaultValue: 0 } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "numeric_effort", defaultValue: 101 } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "numeric_effort", defaultValue: "0" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "numeric_effort", defaultValue: 1.5 } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "effort_string", defaultValue: "bogus" } }).ok).toBe(false);
    expect(validateModelReasoningInput({ m: { schema: "effort_string", lastProbe: { status: "unknown" } } }).ok).toBe(false);
  });

  it("parses and formats combo seat models and suffixes without breaking model(v2)", () => {
    expect(parseComboSeatModel("cx@akun1/gpt-5.3-codex")).toEqual({
      rawModel: "cx@akun1/gpt-5.3-codex",
      baseSeatModel: "cx@akun1/gpt-5.3-codex",
      thinkingValue: "default",
    });
    expect(parseComboSeatModel("cx@akun1/gpt-5.3-codex(low)")).toEqual({
      rawModel: "cx@akun1/gpt-5.3-codex(low)",
      baseSeatModel: "cx@akun1/gpt-5.3-codex",
      thinkingValue: "low",
    });
    expect(parseComboSeatModel("or/model(off)")).toEqual({
      rawModel: "or/model(off)",
      baseSeatModel: "or/model",
      thinkingValue: "off",
    });
    expect(parseComboSeatModel("cl/claude-sonnet-4-6(unlimited)")).toEqual({
      rawModel: "cl/claude-sonnet-4-6(unlimited)",
      baseSeatModel: "cl/claude-sonnet-4-6",
      thinkingValue: "unlimited",
    });
    expect(parseComboSeatModel("cl/claude-sonnet-4-6(-1)")).toEqual({
      rawModel: "cl/claude-sonnet-4-6(-1)",
      baseSeatModel: "cl/claude-sonnet-4-6",
      thinkingValue: "unlimited",
    });
    expect(parseComboSeatModel("ds/deepseek-v4(50)")).toEqual({
      rawModel: "ds/deepseek-v4(50)",
      baseSeatModel: "ds/deepseek-v4",
      thinkingValue: "50",
    });
    expect(parseComboSeatModel("or/vendor/model(v2)")).toEqual({
      rawModel: "or/vendor/model(v2)",
      baseSeatModel: "or/vendor/model(v2)",
      thinkingValue: "default",
    });

    expect(formatComboSeatModel("cx@akun1/gpt-5.3-codex(low)", "default")).toBe("cx@akun1/gpt-5.3-codex");
    expect(formatComboSeatModel("cx@akun1/gpt-5.3-codex", "")).toBe("cx@akun1/gpt-5.3-codex");
    expect(formatComboSeatModel("cx@akun1/gpt-5.3-codex(low)", "high")).toBe("cx@akun1/gpt-5.3-codex(high)");
    expect(formatComboSeatModel("ds/deepseek-v4", 50)).toBe("ds/deepseek-v4(50)");
    expect(formatComboSeatModel("or/vendor/model(v2)", "unlimited")).toBe("or/vendor/model(v2)(unlimited)");

    // parseSuffix & stripThinkingSuffix
    expect(parseSuffix("m(off)")).toEqual({ cleanModel: "m", override: { mode: "none" } });
    expect(parseSuffix("m(unlimited)")).toEqual({ cleanModel: "m", override: { mode: "unlimited" } });
    expect(parseSuffix("m(-1)")).toEqual({ cleanModel: "m", override: { mode: "unlimited" } });
    expect(parseSuffix("m(50)")).toEqual({ cleanModel: "m", override: { mode: "numeric", value: 50 } });
    expect(parseSuffix("m(8192)")).toEqual({ cleanModel: "m", override: { mode: "budget", budget: 8192 } });
    expect(parseSuffix("m(low)")).toEqual({ cleanModel: "m", override: { mode: "level", level: "low" } });
    expect(parseSuffix("model(v2)")).toEqual({ cleanModel: "model(v2)", override: null });
    expect(stripThinkingSuffix("model(v2)")).toBe("model(v2)");
    expect(stripThinkingSuffixKnown("model(v2)")).toBe("model(v2)");
    expect(stripThinkingSuffix("model(50)")).toBe("model");

    // resolveConnectionModelReasoning strips thinking suffix
    const map = { "deepseek/deepseek-r1": { schema: "numeric_effort", behavior: "fallback", defaultValue: 50 } };
    expect(resolveConnectionModelReasoning(map, "deepseek/deepseek-r1(75)")).toEqual(map["deepseek/deepseek-r1"]);
    expect(resolveConnectionModelReasoning(map, "deepseek/deepseek-r1(unlimited)")).toEqual(map["deepseek/deepseek-r1"]);
    expect(resolveConnectionModelReasoning(map, "unknown-model")).toBeNull();
  });

  it("extracts numeric, unlimited, nested reasoning.enabled, and binary disable intents", () => {
    expect(extractThinking({ reasoning_effort: 50 })).toEqual({ mode: "numeric", value: 50 });
    expect(extractThinking({ reasoning_effort: -1 })).toEqual({ mode: "unlimited" });
    expect(extractThinking({ reasoning_effort: "unlimited" })).toEqual({ mode: "unlimited" });
    expect(extractThinking({ reasoning: { enabled: false } })).toEqual({ mode: "none" });
    expect(extractThinking({ reasoning: { enabled: true } })).toEqual({ mode: "auto" });
    expect(extractThinking({ reasoning: { enabled: "high" } })).toEqual({ mode: "level", level: "high" });
    expect(extractThinking({ reasoning: { enabled: "none" } })).toEqual({ mode: "none" });
    expect(extractThinking({ thinking: { type: "disable" } })).toEqual({ mode: "none" });
    expect(extractThinking({ thinking: { type: "enabled", budget_tokens: -1 } })).toEqual({ mode: "unlimited" });
    expect(extractThinking({ enable_thinking: true, thinking_budget: -1 })).toEqual({ mode: "unlimited" });

    // defaultValueToConfig conversions
    expect(defaultValueToConfig("off")).toEqual({ mode: "none" });
    expect(defaultValueToConfig("unlimited")).toEqual({ mode: "unlimited" });
    expect(defaultValueToConfig(-1)).toEqual({ mode: "unlimited" });
    expect(defaultValueToConfig(50)).toEqual({ mode: "numeric", value: 50 });
    expect(defaultValueToConfig(16384)).toEqual({ mode: "budget", budget: 16384 });
    expect(defaultValueToConfig("enabled")).toEqual({ mode: "auto" });
  });
});

describe("2. All 10 schemas & custom payload generation", () => {
  it("1) effort_string supports offKeyword off/none and all levels", () => {
    const outOff = applyCustomReasoningSchema({ schema: "effort_string", offKeyword: "off" }, {}, { mode: "none" });
    expect(outOff).toEqual({ reasoning_effort: "off" });

    const outNone = applyCustomReasoningSchema({ schema: "effort_string", offKeyword: "none" }, {}, { mode: "none" });
    expect(outNone).toEqual({ reasoning_effort: "none" });

    for (const lvl of ["minimal", "low", "medium", "high", "xhigh", "max"]) {
      expect(applyCustomReasoningSchema({ schema: "effort_string" }, {}, { mode: "level", level: lvl })).toEqual({
        reasoning_effort: lvl,
      });
    }
  });

  it("2A-1) nested_effort emits { reasoning: { enabled: false } } when off, { reasoning: { effort } } when on", () => {
    expect(applyCustomReasoningSchema({ schema: "nested_effort" }, {}, { mode: "none" })).toEqual({
      reasoning: { enabled: false },
    });
    expect(applyCustomReasoningSchema({ schema: "nested_effort" }, {}, { mode: "level", level: "xhigh" })).toEqual({
      reasoning: { effort: "xhigh" },
    });
  });

  it("2A-2) nested_enabled_effort emits { reasoning: { enabled: false } } when off, { reasoning: { enabled: true, effort } } when on", () => {
    expect(applyCustomReasoningSchema({ schema: "nested_enabled_effort" }, {}, { mode: "none" })).toEqual({
      reasoning: { enabled: false },
    });
    expect(applyCustomReasoningSchema({ schema: "nested_enabled_effort" }, {}, { mode: "level", level: "high" })).toEqual({
      reasoning: { enabled: true, effort: "high" },
    });
  });

  it("2B) nested_literal emits { reasoning: { enabled: false|none|level } }", () => {
    expect(applyCustomReasoningSchema({ schema: "nested_literal", offKeyword: "false" }, {}, { mode: "none" })).toEqual({
      reasoning: { enabled: false },
    });
    expect(applyCustomReasoningSchema({ schema: "nested_literal", offKeyword: "none" }, {}, { mode: "none" })).toEqual({
      reasoning: { enabled: "none" },
    });
    expect(applyCustomReasoningSchema({ schema: "nested_literal" }, {}, { mode: "level", level: "low" })).toEqual({
      reasoning: { enabled: "low" },
    });
  });

  it("3) binary_toggle emits { thinking: { type: enabled | disabled/disable } }", () => {
    expect(applyCustomReasoningSchema({ schema: "binary_toggle", offKeyword: "disabled" }, {}, { mode: "none" })).toEqual({
      thinking: { type: "disabled" },
    });
    expect(applyCustomReasoningSchema({ schema: "binary_toggle", offKeyword: "disable" }, {}, { mode: "none" })).toEqual({
      thinking: { type: "disable" },
    });
    expect(applyCustomReasoningSchema({ schema: "binary_toggle" }, {}, { mode: "level", level: "high" })).toEqual({
      thinking: { type: "enabled" },
    });
  });

  it("4) anthropic_budget maps levels, preserves explicit budgets >= 256, and respects unlimitedMode omit vs minus_one", () => {
    expect(applyCustomReasoningSchema({ schema: "anthropic_budget" }, {}, { mode: "none" })).toEqual({
      thinking: { type: "disabled" },
    });
    for (const [lvl, expected] of Object.entries(ANTHROPIC_BUDGET_MAP)) {
      expect(applyCustomReasoningSchema({ schema: "anthropic_budget" }, {}, { mode: "level", level: lvl })).toEqual({
        thinking: { type: "enabled", budget_tokens: expected },
      });
    }
    expect(applyCustomReasoningSchema({ schema: "anthropic_budget" }, {}, { mode: "budget", budget: 16384 })).toEqual({
      thinking: { type: "enabled", budget_tokens: 16384 },
    });
    expect(applyCustomReasoningSchema({ schema: "anthropic_budget", unlimitedMode: "omit" }, {}, { mode: "unlimited" })).toEqual({
      thinking: { type: "enabled" },
    });
    expect(applyCustomReasoningSchema({ schema: "anthropic_budget", unlimitedMode: "minus_one" }, {}, { mode: "unlimited" })).toEqual({
      thinking: { type: "enabled", budget_tokens: -1 },
    });
  });

  it("5) qwen_budget maps levels, preserves explicit budgets >= 256, and respects unlimitedMode omit vs minus_one", () => {
    expect(applyCustomReasoningSchema({ schema: "qwen_budget" }, {}, { mode: "none" })).toEqual({
      enable_thinking: false,
    });
    for (const [lvl, expected] of Object.entries(QWEN_BUDGET_MAP)) {
      expect(applyCustomReasoningSchema({ schema: "qwen_budget" }, {}, { mode: "level", level: lvl })).toEqual({
        enable_thinking: true,
        thinking_budget: expected,
      });
    }
    expect(applyCustomReasoningSchema({ schema: "qwen_budget" }, {}, { mode: "budget", budget: 12000 })).toEqual({
      enable_thinking: true,
      thinking_budget: 12000,
    });
    expect(applyCustomReasoningSchema({ schema: "qwen_budget", unlimitedMode: "omit" }, {}, { mode: "unlimited" })).toEqual({
      enable_thinking: true,
    });
    expect(applyCustomReasoningSchema({ schema: "qwen_budget", unlimitedMode: "minus_one" }, {}, { mode: "unlimited" })).toEqual({
      enable_thinking: true,
      thinking_budget: -1,
    });
  });

  it("6) numeric_effort emits 'off' when off, preset integers, verbatim 1..100, and -1", () => {
    expect(applyCustomReasoningSchema({ schema: "numeric_effort" }, {}, { mode: "none" })).toEqual({
      reasoning_effort: "off",
    });
    for (const [lvl, expected] of Object.entries(NUMERIC_EFFORT_MAP)) {
      const cfg = lvl === "auto"
        ? { mode: "auto" }
        : lvl === "unlimited"
          ? { mode: "unlimited" }
          : { mode: "level", level: lvl };
      expect(applyCustomReasoningSchema({ schema: "numeric_effort" }, {}, cfg)).toEqual({
        reasoning_effort: expected,
      });
    }
    expect(applyCustomReasoningSchema({ schema: "numeric_effort" }, {}, { mode: "numeric", value: 42 })).toEqual({
      reasoning_effort: 42,
    });
    expect(applyCustomReasoningSchema({ schema: "numeric_effort" }, {}, { mode: "unlimited" })).toEqual({
      reasoning_effort: -1,
    });
  });
});

describe("3. Precedence, passthrough, !caps.reasoning bypass, & capabilities suffix", () => {
  it("enforces Force > Combo Suffix > Client Body > Fallback > Default", () => {
    // 1. Force beats suffix and client body
    const outForce = applyThinking(
      "openai",
      "uncataloged-model(low)",
      { reasoning_effort: "high" },
      "openai",
      undefined,
      { modelReasoningRule: { schema: "effort_string", behavior: "force", defaultValue: "minimal" } },
    );
    expect(outForce.reasoning_effort).toBe("minimal");

    // 2. Combo Suffix beats Client Body and Fallback
    const outSuffix = applyThinking(
      "openai",
      "uncataloged-model(low)",
      { reasoning_effort: "high" },
      "openai",
      undefined,
      { modelReasoningRule: { schema: "effort_string", behavior: "fallback", defaultValue: "medium" } },
    );
    expect(outSuffix.reasoning_effort).toBe("low");

    // 3. Client Body beats Fallback
    const outClient = applyThinking(
      "openai",
      "uncataloged-model",
      { reasoning_effort: "high" },
      "openai",
      undefined,
      { modelReasoningRule: { schema: "effort_string", behavior: "fallback", defaultValue: "medium" } },
    );
    expect(outClient.reasoning_effort).toBe("high");

    // 4. Fallback applies when client sends nothing
    const outFallback = applyThinking(
      "openai",
      "uncataloged-model",
      { messages: [{ role: "user", content: "hi" }] },
      "openai",
      undefined,
      { modelReasoningRule: { schema: "nested_enabled_effort", behavior: "fallback", defaultValue: "medium" } },
    );
    expect(outFallback.reasoning).toEqual({ enabled: true, effort: "medium" });

    // 5. Default does not inject when client sends nothing
    const outDefault = applyThinking(
      "openai",
      "uncataloged-model",
      { messages: [{ role: "user", content: "hi" }] },
      "openai",
      undefined,
      { modelReasoningRule: { schema: "nested_enabled_effort", behavior: "default", defaultValue: "medium" } },
    );
    expect(outDefault.reasoning).toBeUndefined();
    expect(outDefault.reasoning_effort).toBeUndefined();
  });

  it("passthrough leaves all client reasoning fields completely untouched (even on non-reasoning catalog models)", () => {
    const body = {
      model: "gpt-4o",
      reasoning_effort: "custom_val",
      thinking: { type: "enabled", budget_tokens: 1234 },
      enable_thinking: true,
      custom_keep: 1,
    };
    const out = applyThinking("openai", "gpt-4o", structuredClone(body), "openai", undefined, {
      modelReasoningRule: { schema: "passthrough", behavior: "default" },
    });
    expect(out).toEqual(body);
  });

  it("does not strip custom/forced/fallback rules on uncataloged models (!caps.reasoning)", () => {
    // Auto schema + force on uncataloged model
    const outAutoForce = applyThinking(
      "openai",
      "brand-new-model-x",
      { messages: [{ role: "user", content: "hi" }] },
      "openai",
      undefined,
      { modelReasoningRule: { schema: "auto", behavior: "force", defaultValue: "high" } },
    );
    expect(outAutoForce.reasoning_effort).toBe("high");

    // Auto schema + fallback on uncataloged model
    const outAutoFallback = applyThinking(
      "claude",
      "brand-new-model-x",
      { messages: [{ role: "user", content: "hi" }] },
      "anthropic",
      undefined,
      { modelReasoningRule: { schema: "auto", behavior: "fallback", defaultValue: "medium" } },
    );
    expect(outAutoFallback.thinking).toEqual({ type: "enabled", budget_tokens: 8192 });
  });

  it("getCapabilitiesForModel, isGemini4Model, and getModelUpstreamId handle thinking suffixes cleanly", () => {
    const capsBase = getCapabilitiesForModel("antigravity", "gemini-4-hydrogen");
    for (const suf of ["(low)", "(off)", "(50)", "(unlimited)"]) {
      expect(getCapabilitiesForModel("antigravity", `gemini-4-hydrogen${suf}`)).toEqual(capsBase);
      expect(isGemini4Model(`gemini-4-hydrogen${suf}`)).toBe(true);
    }

    expect(getModelUpstreamId("ag", "gemini-4-hydrogen(low)")).toBe("gemini-4-hydrogen-low(low)");
    expect(getModelUpstreamId("ag", "gemini-4-hydrogen(unlimited)")).toBe("gemini-4-hydrogen-high(unlimited)");
    expect(getModelUpstreamId("ag", "gemini-4-hydrogen(50)")).toBe("gemini-4-hydrogen-high(50)");
    expect(getModelUpstreamId("ag", "gemini-4-hydrogen(off)")).toBe("gemini-4-hydrogen-high(off)");
    expect(getModelUpstreamId("openai", "my-model(v2)")).toBe("my-model(v2)");
  });

  it("translator + DefaultExecutor + prepareClaudeRequest do not strip or clobber custom schemas", () => {
    // qwen_budget on nvidia (nvidia normally drops thinking_budget in paramSupport)
    const creds = {
      apiKey: "nv-key",
      _modelReasoningRule: { schema: "qwen_budget", behavior: "force", defaultValue: "high" },
    };
    const translated = translateRequest(
      "openai",
      "openai",
      "meta/unknown-qwen-like",
      { model: "meta/unknown-qwen-like", messages: [{ role: "user", content: "hi" }], stream: false },
      false,
      creds,
      "nvidia",
    );
    expect(translated.enable_thinking).toBe(true);
    expect(translated.thinking_budget).toBe(8192);

    const execOut = new DefaultExecutor("nvidia").transformRequest("meta/unknown-qwen-like", translated, false, creds);
    expect(execOut.enable_thinking).toBe(true);
    expect(execOut.thinking_budget).toBe(8192);

    // binary_toggle with disabled on claude-sonnet-5-5 is NOT overwritten with between_tools
    const claudeBody = { model: "claude-sonnet-5-5", max_tokens: 1024, messages: [{ role: "user", content: "hi" }], thinking: { type: "disabled" } };
    const prepped = prepareClaudeRequest(
      claudeBody,
      "claude",
      null,
      null,
      null,
      null,
      { schema: "binary_toggle", offKeyword: "disabled", behavior: "force", defaultValue: "off" },
    );
    expect(prepped.thinking).toEqual({ type: "disabled" });
  });
});

describe("4. handleChatCore integration (mock executor captures upstream payload)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock("../../open-sse/executors/index.js");
    vi.doUnmock("../../open-sse/utils/requestLogger.js");
    vi.doUnmock("@/lib/usageDb.js");
    vi.resetModules();
  });

  it("applies connection modelReasoning rules, bypasses legacy providerThinking, and handles passthrough CLI tools", async () => {
    const executeSpy = vi.fn().mockResolvedValue({
      response: new Response(JSON.stringify({ id: "c1", choices: [{ message: { role: "assistant", content: "ok" } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      url: "https://api.example.com/v1/chat/completions",
      headers: {},
      transformedBody: null,
    });

    vi.doMock("../../open-sse/executors/index.js", () => ({
      getExecutor: () => ({
        noAuth: true,
        execute: executeSpy,
      }),
    }));
    vi.doMock("../../open-sse/utils/requestLogger.js", () => ({
      createRequestLogger: async () => ({
        logClientRawRequest: vi.fn(),
        logRawRequest: vi.fn(),
        logTargetRequest: vi.fn(),
        logProviderResponse: vi.fn(),
        logConvertedResponse: vi.fn(),
        logError: vi.fn(),
      }),
    }));
    vi.doMock("@/lib/usageDb.js", () => ({
      trackPendingRequest: vi.fn(),
      appendRequestLog: vi.fn(async () => {}),
      saveRequestDetail: vi.fn(async () => {}),
    }));

    const { handleChatCore } = await import("../../open-sse/handlers/chatCore.js");
    const noopLog = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };

    // 1. Custom schema from connection.modelReasoning + ignores legacy providerThinking
    await handleChatCore({
      body: { model: "openrouter/custom-model", stream: false, messages: [{ role: "user", content: "solve" }] },
      modelInfo: { provider: "openrouter", model: "custom-model" },
      credentials: {
        apiKey: "or-key",
        modelReasoning: {
          "custom-model": { schema: "nested_enabled_effort", behavior: "fallback", defaultValue: "xhigh" },
        },
      },
      providerThinking: { mode: "off" },
      log: noopLog,
      connectionId: "conn-1",
      rtkEnabled: false,
      headroomEnabled: false,
      cavemanEnabled: false,
      ponytailEnabled: false,
      pxpipeEnabled: false,
    });
    const sent1 = executeSpy.mock.calls.at(-1)[0].body;
    expect(sent1.reasoning).toEqual({ enabled: true, effort: "xhigh" });
    expect(sent1.thinking).toBeUndefined();
    expect(sent1.reasoning_effort).toBeUndefined();

    // 2. Combo suffix beats fallback on same connection
    await handleChatCore({
      body: { model: "openrouter/custom-model(50)", stream: false, messages: [{ role: "user", content: "solve" }] },
      modelInfo: { provider: "openrouter", model: "custom-model(50)" },
      credentials: {
        apiKey: "or-key",
        modelReasoning: {
          "custom-model": { schema: "numeric_effort", behavior: "fallback", defaultValue: 90 },
        },
      },
      log: noopLog,
      connectionId: "conn-1",
      rtkEnabled: false,
      headroomEnabled: false,
      cavemanEnabled: false,
      ponytailEnabled: false,
      pxpipeEnabled: false,
    });
    const sent2 = executeSpy.mock.calls.at(-1)[0].body;
    expect(sent2.model).toBe("custom-model");
    expect(sent2.reasoning_effort).toBe(50);

    // 3. Native passthrough (Claude CLI -> claude) with schema: "passthrough" keeps adaptive thinking untouched
    await handleChatCore({
      body: {
        model: "claude/claude-haiku-4-5",
        stream: false,
        thinking: { type: "adaptive" },
        output_config: { effort: "high" },
        messages: [{ role: "user", content: "hi" }],
      },
      modelInfo: { provider: "claude", model: "claude-haiku-4-5" },
      credentials: {
        accessToken: "tok",
        modelReasoning: {
          "claude-haiku-4-5": { schema: "passthrough", behavior: "default" },
        },
      },
      clientRawRequest: {
        endpoint: "/v1/messages",
        headers: { "user-agent": "claude-cli/1.0", accept: "application/json" },
        body: {},
      },
      sourceFormatOverride: "claude",
      log: noopLog,
      connectionId: "conn-cl",
      rtkEnabled: false,
      headroomEnabled: false,
      cavemanEnabled: false,
      ponytailEnabled: false,
      pxpipeEnabled: false,
    });
    const sent3 = executeSpy.mock.calls.at(-1)[0].body;
    expect(sent3.thinking).toEqual({ type: "adaptive" });
    expect(sent3.output_config).toEqual({ effort: "high" });
  });
});

describe("5. DB persistence, OAuth re-auth preservation, export/import, & /api/providers*", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-reasoning-db-"));
    process.env.DATA_DIR = tempDir;
    delete global._dbAdapter;
    vi.resetModules();
  });

  afterEach(() => {
    try { global._dbAdapter?.instance?.close?.(); } catch {}
    delete global._dbAdapter;
    vi.doUnmock("next/server");
    vi.resetModules();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
  });

  it("persists modelReasoning, preserves it on OAuth re-auth, and survives export/import roundtrip", async () => {
    const db = await import("@/lib/db/index.js");

    const conn = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      name: "Codex Main",
      email: "codex@example.com",
      accessToken: "tok-1",
      providerSpecificData: { chatgptAccountId: "ws-1" },
      modelReasoning: {
        "gpt-5.3-codex": { schema: "effort_string", offKeyword: "none", behavior: "fallback", defaultValue: "high" },
      },
    });
    expect(conn.modelReasoning).toEqual({
      "gpt-5.3-codex": { schema: "effort_string", offKeyword: "none", behavior: "fallback", defaultValue: "high" },
    });

    // Rejects invalid modelReasoning
    await expect(
      db.updateProviderConnection(conn.id, {
        modelReasoning: { "gpt-5.3-codex": { schema: "numeric_effort", defaultValue: 0 } },
      }),
    ).rejects.toMatchObject({ code: "INVALID_MODEL_REASONING" });

    // OAuth re-auth without modelReasoning preserves existing rules
    const reauthed = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      email: "codex@example.com",
      accessToken: "tok-2",
      providerSpecificData: { chatgptAccountId: "ws-1" },
    });
    expect(reauthed.id).toBe(conn.id);
    expect(reauthed.accessToken).toBe("tok-2");
    expect(reauthed.modelReasoning).toEqual(conn.modelReasoning);

    // Export / import roundtrip
    const dump = await db.exportDb();
    await db.importDb(dump);
    const restored = await db.getProviderConnectionById(conn.id);
    expect(restored.modelReasoning).toEqual(conn.modelReasoning);
  });

  it("validates modelReasoning on POST /api/providers, PUT /api/providers/[id], and exposes it in client route", async () => {
    vi.doMock("next/server", () => ({
      NextResponse: {
        json(body, init = {}) {
          return new Response(JSON.stringify(body), {
            status: init.status || 200,
            headers: { "Content-Type": "application/json" },
          });
        },
      },
    }));

    const providersRoute = await import("@/app/api/providers/route.js");
    const providerByIdRoute = await import("@/app/api/providers/[id]/route.js");
    const clientRoute = await import("@/app/api/providers/client/route.js");

    // Invalid POST -> 400 INVALID_MODEL_REASONING
    const badPost = await providersRoute.POST(new Request("http://localhost/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "openai",
        apiKey: "sk-1",
        name: "Key Bad",
        modelReasoning: { "gpt-5": { schema: "bad_schema" } },
      }),
    }));
    expect(badPost.status).toBe(400);
    expect((await badPost.json()).code).toBe("INVALID_MODEL_REASONING");

    // Valid POST
    const goodPost = await providersRoute.POST(new Request("http://localhost/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "deepseek",
        apiKey: "sk-ds",
        name: "Key Good",
        modelReasoning: {
          "deepseek-r1": { schema: "nested_effort", behavior: "force", defaultValue: "xhigh" },
        },
      }),
    }));
    expect(goodPost.status).toBe(201);
    const created = (await goodPost.json()).connection;
    expect(created.modelReasoning).toEqual({
      "deepseek-r1": { schema: "nested_effort", behavior: "force", defaultValue: "xhigh" },
    });

    // Invalid PUT -> 400 INVALID_MODEL_REASONING
    const badPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelReasoning: { "deepseek-r1": { schema: "numeric_effort", defaultValue: 101 } },
        }),
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(badPut.status).toBe(400);
    expect((await badPut.json()).code).toBe("INVALID_MODEL_REASONING");

    // Valid PUT
    const goodPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelReasoning: {
            "deepseek-r1": { schema: "anthropic_budget", unlimitedMode: "omit", behavior: "fallback", defaultValue: "unlimited" },
          },
        }),
      }),
      { params: Promise.resolve({ id: created.id }) },
    );
    expect(goodPut.status).toBe(200);
    expect((await goodPut.json()).connection.modelReasoning).toEqual({
      "deepseek-r1": {
        schema: "anthropic_budget",
        unlimitedMode: "omit",
        behavior: "fallback",
        defaultValue: "unlimited",
      },
    });

    // GET /api/providers/client includes modelReasoning
    const clientRes = await clientRoute.GET(new Request("http://localhost/api/providers/client?provider=deepseek"));
    expect(clientRes.status).toBe(200);
    const clientJson = await clientRes.json();
    expect(clientJson.connections[0].modelReasoning).toEqual({
      "deepseek-r1": {
        schema: "anthropic_budget",
        unlimitedMode: "omit",
        behavior: "fallback",
        defaultValue: "unlimited",
      },
    });
  });
});

describe("6. auth.js, keyAccess.js, chat.js probe guard, & ping.js probe classification", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-reasoning-probe-"));
    process.env.DATA_DIR = tempDir;
    delete global._dbAdapter;
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("@/lib/localDb");
    vi.doUnmock("@/lib/network/connectionProxy");
    vi.doUnmock("@/lib/db/repos/combosRepo.js");
    vi.doUnmock("@/lib/db/repos/apiKeysRepo.js");
    vi.doUnmock("@/sse/utils/logger.js");
    vi.doUnmock("open-sse/handlers/chatCore.js");
    vi.doUnmock("@/sse/services/tokenRefresh.js");
    try { global._dbAdapter?.instance?.close?.(); } catch {}
    delete global._dbAdapter;
    vi.resetModules();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
  });

  it("auth.js includes modelReasoning and checks model lock using cleanModel across suffixes", async () => {
    const conn = {
      id: "c1",
      provider: "codex",
      name: "Akun 1",
      accountTag: "akun1",
      isActive: true,
      isolated: true,
      allowedModels: ["gpt-5.3-codex"],
      accessToken: "tok-1",
      modelReasoning: {
        "gpt-5.3-codex": { schema: "nested_effort", behavior: "force", defaultValue: "high" },
      },
    };
    vi.doMock("@/lib/localDb", () => ({
      getProviderConnections: async () => [conn],
      getSettings: async () => ({ fallbackStrategy: "fill-first" }),
      getProxyPools: async () => [],
      validateApiKey: async () => true,
      updateProviderConnection: vi.fn(),
    }));
    vi.doMock("@/lib/network/connectionProxy", () => ({
      resolveConnectionProxyConfig: async () => ({}),
      pickProxyPoolId: () => null,
    }));
    vi.doMock("@/sse/utils/logger.js", () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }));

    const { getProviderCredentials } = await import("../../src/sse/services/auth.js");
    const creds = await getProviderCredentials("codex", null, "gpt-5.3-codex(low)", {
      accountTag: "akun1",
      strictPin: true,
    });
    expect(creds.modelReasoning).toEqual(conn.modelReasoning);

    // Locking clean model blocks all suffix variants
    conn["modelLock_gpt-5.3-codex"] = "2099-01-01T00:00:00.000Z";
    const lockedHigh = await getProviderCredentials("codex", null, "gpt-5.3-codex(high)", {
      accountTag: "akun1",
      strictPin: true,
    });
    expect(lockedHigh).toMatchObject({ allRateLimited: true });
  });

  it("keyAccess.js allows provider@tag/model(suffix) when provider@tag/model is allowed, rejects non-thinking suffix", async () => {
    const fx = {
      combos: [],
      aliases: {},
      keys: {
        "sk-pin": {
          id: "k1",
          name: "pin",
          isActive: true,
          access: { restricted: true, allow: ["cx@akun1/gpt-5.3-codex"] },
        },
      },
    };
    vi.doMock("@/lib/localDb", () => ({
      getModelAliases: async () => fx.aliases,
      getComboByName: async () => null,
      getProviderNodes: async () => [],
      getProviderConnections: async () => [],
    }));
    vi.doMock("@/lib/db/repos/combosRepo.js", () => ({ getCombos: async () => fx.combos }));
    vi.doMock("@/lib/db/repos/apiKeysRepo.js", () => ({ getApiKeyByKey: async (k) => fx.keys[k] || null }));
    vi.doMock("@/sse/utils/logger.js", () => ({ warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() }));

    const keyAccess = await import("../../src/sse/services/keyAccess.js");
    const ctx = await keyAccess.getKeyAccessContext(
      new Request("http://localhost/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer sk-pin" },
      }),
    );

    expect(await keyAccess.enforceKeyAccess(ctx, "cx@akun1/gpt-5.3-codex(low)")).toBeNull();
    expect(await keyAccess.enforceKeyAccess(ctx, "cx@akun1/gpt-5.3-codex(unlimited)")).toBeNull();
    expect(await keyAccess.enforceKeyAccess(ctx, "cx@akun1/gpt-5.3-codex(50)")).toBeNull();
    expect((await keyAccess.enforceKeyAccess(ctx, "cx@akun1/gpt-5.3-codex(v2)")).status).toBe(403);
    expect((await keyAccess.enforceKeyAccess(ctx, "cx@akun2/gpt-5.3-codex(low)")).status).toBe(403);
    expect((await keyAccess.enforceKeyAccess(ctx, "cx/gpt-5.3-codex(low)")).status).toBe(403);
  });

  it("chat.js ignores x-9r-reasoning-probe without valid x-9r-cli-token, honors it with valid token", async () => {
    const chatCoreSpy = vi.fn().mockResolvedValue({
      success: true,
      response: new Response(JSON.stringify({ id: "ok", choices: [] }), { status: 200 }),
    });
    vi.doMock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: chatCoreSpy }));
    vi.doMock("@/sse/services/tokenRefresh.js", () => ({
      checkAndRefreshToken: async (_p, c) => c,
      updateProviderCredentials: vi.fn(),
    }));
    vi.doMock("@/sse/utils/logger.js", () => ({
      request: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      maskKey: () => "masked",
    }));

    const db = await import("@/lib/db/index.js");
    await db.initDb();
    await db.updateSettings({ requireApiKey: false });
    await db.createProviderConnection({
      provider: "openai",
      authType: "apikey",
      name: "OpenAI Test",
      apiKey: "sk-test",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["gpt-5"],
    });

    const { getConsistentMachineId } = await import("@/shared/utils/machineId.js");
    const validToken = await getConsistentMachineId("9r-cli-auth");
    const { handleChat } = await import("../../src/sse/handlers/chat.js");

    const probeHeader = JSON.stringify({
      modelReasoningRule: { schema: "nested_effort" },
      testValue: "high",
    });

    // External call with bogus token -> probe header ignored
    await handleChat(new Request("http://localhost/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-9r-cli-token": "wrong-token",
        "x-9r-reasoning-probe": probeHeader,
      },
      body: JSON.stringify({ model: "openai@akun1/gpt-5", messages: [{ role: "user", content: "hi" }] }),
    }));
    expect(chatCoreSpy.mock.calls.at(-1)[0].modelReasoningRule).toBeUndefined();

    // Internal call with valid token -> probe rule forwarded with behavior: "force"
    await handleChat(new Request("http://localhost/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-9r-cli-token": validToken,
        "x-9r-reasoning-probe": probeHeader,
      },
      body: JSON.stringify({ model: "openai@akun1/gpt-5", messages: [{ role: "user", content: "hi" }] }),
    }));
    expect(chatCoreSpy.mock.calls.at(-1)[0].modelReasoningRule).toEqual({
      schema: "nested_effort",
      behavior: "force",
      defaultValue: "high",
    });
  });

  it("pingModelByKind classifies reasoningProbe honestly as verified, ignored, or rejected", async () => {
    vi.doMock("@/lib/localDb", () => ({
      getApiKeys: async () => [],
    }));
    const { pingModelByKind } = await import("../../src/app/api/models/test/ping.js");
    const origFetch = global.fetch;

    try {
      // 1. Tested ON + reasoning_content present -> verified
      global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "391", reasoning_content: "17*20 + 17*3 = 391" } }],
        usage: { completion_tokens_details: { reasoning_tokens: 24 } },
      }), { status: 200 }));
      const r1 = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:9999", {
        reasoningProbe: { modelReasoningRule: { schema: "effort_string" }, testValue: "high" },
      });
      expect(r1).toMatchObject({
        ok: true,
        probeStatus: "verified",
        reasoningDetected: true,
        reasoningTokens: 24,
        testedValue: "high",
      });
      const sentBody = JSON.parse(global.fetch.mock.calls[0][1].body);
      expect(sentBody.messages[0].content).toBe("Solve 17 * 23 and answer with the number.");
      expect(global.fetch.mock.calls[0][1].headers["x-9r-reasoning-probe"]).toBeTruthy();

      // 2. Tested ON + <think> tag in content -> verified
      global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "<think>17*23=391</think>391" } }],
      }), { status: 200 }));
      const r2 = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:9999", {
        reasoningProbe: { modelReasoningRule: { schema: "binary_toggle" }, testValue: "enabled" },
      });
      expect(r2).toMatchObject({ ok: true, probeStatus: "verified", reasoningDetected: true });

      // 3. Tested ON + 200 OK but no reasoning -> ignored
      global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "391", reasoning_content: "" } }],
      }), { status: 200 }));
      const r3 = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:9999", {
        reasoningProbe: { modelReasoningRule: { schema: "effort_string" }, testValue: "high" },
      });
      expect(r3).toMatchObject({ ok: true, probeStatus: "ignored", reasoningDetected: false });

      // 4. Tested OFF + reasoning still returned -> ignored
      global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "391", reasoning_content: "still thinking" } }],
      }), { status: 200 }));
      const r4 = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:9999", {
        reasoningProbe: { modelReasoningRule: { schema: "effort_string", offKeyword: "off" }, testValue: "off" },
      });
      expect(r4).toMatchObject({ ok: true, probeStatus: "ignored", reasoningDetected: true, testedValue: "off" });

      // 5. Tested OFF + no reasoning -> verified
      global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "391" } }],
      }), { status: 200 }));
      const r5 = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:9999", {
        reasoningProbe: { modelReasoningRule: { schema: "nested_literal", offKeyword: "none" }, testValue: "none" },
      });
      expect(r5).toMatchObject({ ok: true, probeStatus: "verified", reasoningDetected: false, testedValue: "none" });

      // 6. Upstream rejects parameter (400) -> rejected
      global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
        error: { message: "Unknown field: reasoning_effort" },
      }), { status: 400 }));
      const r6 = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:9999", {
        reasoningProbe: { modelReasoningRule: { schema: "numeric_effort" }, testValue: 50 },
      });
      expect(r6).toMatchObject({ ok: false, status: 400, probeStatus: "rejected", testedValue: 50 });
      expect(r6.note).toContain("Unknown field: reasoning_effort");
    } finally {
      global.fetch = origFetch;
    }
  });
});
