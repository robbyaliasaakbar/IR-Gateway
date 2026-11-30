import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("Bugfix guards: restricted-only keys in ping & omitted stream handling", () => {
  let tmpDir;
  let origDataDir;
  const origFetch = global.fetch;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-bugfix-test-"));
    origDataDir = process.env.DATA_DIR;
    process.env.DATA_DIR = tmpDir;
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock("@/lib/localDb");
    vi.doUnmock("open-sse/handlers/chatCore.js");
    vi.doUnmock("@/sse/services/tokenRefresh.js");
    vi.doUnmock("@/sse/utils/logger.js");
    vi.doUnmock("../../open-sse/executors/index.js");
    vi.doUnmock("../../open-sse/utils/requestLogger.js");
    vi.doUnmock("../../open-sse/utils/bypassHandler.js");
    vi.doUnmock("@/lib/usageDb.js");
    vi.resetModules();
    global.fetch = origFetch;
    if (origDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = origDataDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("pingModelByKind omits Authorization when only restricted keys exist (using x-9r-cli-token instead)", async () => {
    vi.doMock("@/lib/localDb", () => ({
      getApiKeys: async () => [
        { id: "k1", key: "sk-restricted-1", isActive: true, access: { restricted: true, allow: ["ComboA"] } },
        { id: "k2", key: "sk-restricted-2", isActive: true, access: { restricted: true, allow: ["ComboB"] } },
      ],
    }));
    const { pingModelByKind } = await import("../../src/app/api/models/test/ping.js");
    global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "391" } }],
      usage: { completion_tokens_details: { reasoning_tokens: 0 } },
    }), { status: 200 }));

    const res = await pingModelByKind("openai@akun1/gpt-5", "llm", "http://127.0.0.1:10128", {
      reasoningProbe: { modelReasoningRule: { schema: "nested_effort" }, testValue: "off" },
    });

    expect(res.ok).toBe(true);
    expect(res.probeStatus).toBe("verified");
    const sentHeaders = global.fetch.mock.calls[0][1].headers;
    expect(sentHeaders.Authorization).toBeUndefined();
    expect(typeof sentHeaders["x-9r-cli-token"]).toBe("string");
    expect(sentHeaders["x-9r-cli-token"].length).toBeGreaterThan(8);
  });

  it("handleChat accepts valid x-9r-cli-token when requireApiKey=true and omits key quota, while rejecting bogus token with 401", async () => {
    const chatCoreSpy = vi.fn().mockResolvedValue({
      success: true,
      response: new Response(JSON.stringify({ id: "ok", choices: [{ message: { content: "hi" } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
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
    await db.updateSettings({ requireApiKey: true });
    await db.createApiKey("Restricted Only", "machine-x", {
      access: { restricted: true, allow: ["OtherCombo"] },
    });
    await db.createProviderConnection({
      provider: "openai",
      authType: "apikey",
      name: "OpenAI Isolated",
      apiKey: "sk-upstream-test",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["gpt-5"],
    });

    const { getConsistentMachineId } = await import("@/shared/utils/machineId.js");
    const validToken = await getConsistentMachineId("9r-cli-auth");
    const { handleChat } = await import("../../src/sse/handlers/chat.js");

    // 1. Missing or invalid x-9r-cli-token without Authorization -> 401
    const denied = await handleChat(new Request("http://localhost/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-9r-cli-token": "bogus" },
      body: JSON.stringify({ model: "openai@akun1/gpt-5", messages: [{ role: "user", content: "hi" }] }),
    }));
    expect(denied.status).toBe(401);
    expect(chatCoreSpy).not.toHaveBeenCalled();

    // 2. Valid x-9r-cli-token without Authorization -> passes requireApiKey & keyAccess -> reaches handleChatCore
    const allowed = await handleChat(new Request("http://localhost/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-9r-cli-token": validToken,
        "x-9r-reasoning-probe": JSON.stringify({
          modelReasoningRule: { schema: "nested_effort" },
          testValue: "off",
        }),
      },
      body: JSON.stringify({ model: "openai@akun1/gpt-5", messages: [{ role: "user", content: "hi" }] }),
    }));
    expect(allowed.status).toBe(200);
    expect(chatCoreSpy).toHaveBeenCalledTimes(1);
    expect(chatCoreSpy.mock.calls[0][0].apiKey).toBeNull();
    expect(chatCoreSpy.mock.calls[0][0].modelReasoningRule).toEqual({
      schema: "nested_effort",
      behavior: "force",
      defaultValue: "off",
    });
  });

  it("handleChatCore treats omitted body.stream without Accept:text/event-stream as non-streaming JSON", async () => {
    const upstreamPayload = {
      id: "chatcmpl-1",
      object: "chat.completion",
      created: 1700000000,
      model: "deepseek-v4.1-flash",
      choices: [{ index: 0, message: { role: "assistant", content: "4" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    };
    const executeMock = vi.fn().mockResolvedValue({
      response: new Response(JSON.stringify(upstreamPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      url: "https://api.example.com/v1/chat/completions",
      headers: {},
      transformedBody: {},
      responseFormat: "openai",
    });
    vi.doMock("../../open-sse/executors/index.js", () => ({
      getExecutor: vi.fn(() => ({ noAuth: true, execute: executeMock, refreshCredentials: vi.fn() })),
    }));
    vi.doMock("../../open-sse/utils/requestLogger.js", () => ({
      createRequestLogger: vi.fn(async () => ({
        logClientRawRequest: vi.fn(),
        logRawRequest: vi.fn(),
        logTargetRequest: vi.fn(),
        logProviderResponse: vi.fn(),
        logConvertedResponse: vi.fn(),
        logError: vi.fn(),
      })),
    }));
    vi.doMock("../../open-sse/utils/bypassHandler.js", () => ({ handleBypassRequest: vi.fn(() => null) }));
    vi.doMock("@/lib/usageDb.js", () => ({
      trackPendingRequest: vi.fn(),
      appendRequestLog: vi.fn(async () => {}),
      saveRequestDetail: vi.fn(async () => {}),
      saveRequestUsage: vi.fn(async () => {}),
    }));

    const { handleChatCore } = await import("../../open-sse/handlers/chatCore.js");
    const noopLog = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), line: vi.fn(), errorLine: vi.fn() };
    const result = await handleChatCore({
      body: { model: "deepseek/deepseek-v4.1-flash", messages: [{ role: "user", content: "2+2" }] },
      modelInfo: { provider: "deepseek", model: "deepseek-v4.1-flash" },
      credentials: { apiKey: "sk-test" },
      clientRawRequest: { endpoint: "/v1/chat/completions", body: {}, headers: { "content-type": "application/json" } },
      connectionId: "conn-1",
      log: noopLog,
    });

    expect(executeMock).toHaveBeenCalledTimes(1);
    expect(executeMock.mock.calls[0][0].stream).toBe(false);
    expect(result.success).toBe(true);
    expect(result.response.headers.get("content-type")).toContain("application/json");
    const raw = await result.response.text();
    expect(raw).not.toContain("data: [DONE]");
    const parsed = JSON.parse(raw);
    expect(parsed.choices[0].message.content).toBe("4");
  });

  it("handleStreamingResponse wraps upstream application/json into valid SSE events instead of raw JSON + data:[DONE]", async () => {
    vi.doMock("@/lib/usageDb.js", () => ({
      trackPendingRequest: vi.fn(),
      appendRequestLog: vi.fn(async () => {}),
      saveRequestDetail: vi.fn(async () => {}),
      saveRequestUsage: vi.fn(async () => {}),
    }));

    const { createStreamController } = await import("../../open-sse/utils/streamHandler.js");
    const { handleStreamingResponse, buildOnStreamComplete } = await import("../../open-sse/handlers/chatCore/streamingHandler.js");
    const { FORMATS } = await import("../../open-sse/translator/formats.js");

    const log = { line: vi.fn(), errorLine: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const body = { model: "deepseek-v4.1-flash", stream: true, messages: [{ role: "user", content: "hi" }] };
    const { onStreamComplete, streamDetailId } = buildOnStreamComplete({
      provider: "deepseek",
      model: "deepseek-v4.1-flash",
      connectionId: "conn-1",
      apiKey: "sk-test",
      requestStartTime: Date.now(),
      body,
      stream: true,
      reqTag: "t",
      log,
    });

    const jsonBody = {
      id: "chatcmpl-upstream",
      object: "chat.completion",
      created: 1700000001,
      model: "deepseek-v4.1-flash",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "391", reasoning_content: "17*23=391" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
    };

    const result = await handleStreamingResponse({
      providerResponse: new Response(JSON.stringify(jsonBody), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
      provider: "deepseek",
      model: "deepseek-v4.1-flash",
      sourceFormat: FORMATS.OPENAI,
      targetFormat: FORMATS.OPENAI,
      body,
      stream: true,
      requestStartTime: Date.now(),
      connectionId: "conn-1",
      apiKey: "sk-test",
      streamController: createStreamController({ log, provider: "deepseek", model: "deepseek-v4.1-flash" }),
      onStreamComplete,
      streamDetailId,
      reqTag: "t",
      log,
    });

    expect(result.success).toBe(true);
    const sseText = await result.response.text();
    expect(sseText).toContain("data: ");
    expect(sseText.trimStart().startsWith("data:")).toBe(true);
    expect(sseText).toContain('"reasoning_content":"17*23=391"');
    expect(sseText).toContain('"content":"391"');
    expect(sseText).toContain("data: [DONE]");
  });
});
