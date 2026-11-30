import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const originalDataDir = process.env.DATA_DIR;

function jsonBody(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function postJson(urlPath, body) {
  return new Request(`http://localhost${urlPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Handler-level strict account isolation & pinning (real SQLite + auth.js + model.js)", () => {
  let tempDir;
  let db;
  let coreMocks;
  let handleChat;
  let handleSearch;
  let handleFetch;
  let handleEmbeddings;
  let handleImageGeneration;
  let handleTts;
  let handleStt;
  let handleVideoCreate;
  let handleVideoGet;
  let handleSystemone;
  let geminiRoutePost;
  let originalFetch;

  beforeEach(async () => {
    originalFetch = global.fetch;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-isolation-handlers-"));
    process.env.DATA_DIR = tempDir;
    delete global._dbAdapter;
    vi.resetModules();

    coreMocks = {
      handleChatCore: vi.fn(),
      handleSearchCore: vi.fn(),
      handleFetchCore: vi.fn(),
      handleEmbeddingsCore: vi.fn(),
      handleImageGenerationCore: vi.fn(),
      handleTtsCore: vi.fn(),
      handleSttCore: vi.fn(),
      handleVideoProxyCore: vi.fn(),
      handleSystemoneCore: vi.fn(),
    };

    vi.doMock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: coreMocks.handleChatCore }));
    vi.doMock("open-sse/handlers/search/index.js", () => ({ handleSearchCore: coreMocks.handleSearchCore }));
    vi.doMock("open-sse/handlers/fetch/index.js", () => ({ handleFetchCore: coreMocks.handleFetchCore }));
    vi.doMock("open-sse/handlers/embeddingsCore.js", () => ({ handleEmbeddingsCore: coreMocks.handleEmbeddingsCore }));
    vi.doMock("open-sse/handlers/imageGenerationCore.js", () => ({ handleImageGenerationCore: coreMocks.handleImageGenerationCore }));
    vi.doMock("open-sse/handlers/ttsCore.js", () => ({ handleTtsCore: coreMocks.handleTtsCore }));
    vi.doMock("open-sse/handlers/sttCore.js", () => ({ handleSttCore: coreMocks.handleSttCore }));
    vi.doMock("open-sse/handlers/videoCore.js", () => ({
      handleVideoProxyCore: coreMocks.handleVideoProxyCore,
      getVideoConfig: (provider) => (provider === "xai" ? { baseUrl: "https://api.x.ai" } : null),
      sanitizeSecrets: (err) => String(err || ""),
    }));
    vi.doMock("open-sse/handlers/systemoneCore.js", () => ({
      handleSystemoneCore: coreMocks.handleSystemoneCore,
      validateSystemonePayload: () => null,
    }));
    vi.doMock("@/sse/services/tokenRefresh.js", () => ({
      checkAndRefreshToken: async (_provider, creds) => creds,
      updateProviderCredentials: vi.fn(),
    }));
    vi.doMock("@/shared/utils/ssrfGuard.js", () => ({
      assertPublicUrlResolved: vi.fn(async () => {}),
    }));
    vi.doMock("@/sse/utils/logger.js", () => ({
      request: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      maskKey: () => "masked",
    }));

    db = await import("@/lib/db/index.js");
    await db.initDb();
    await db.updateSettings({ requireApiKey: false, comboStrategy: "fallback" });

    ({ handleChat } = await import("../../src/sse/handlers/chat.js"));
    ({ handleSearch } = await import("../../src/sse/handlers/search.js"));
    ({ handleFetch } = await import("../../src/sse/handlers/fetch.js"));
    ({ handleEmbeddings } = await import("../../src/sse/handlers/embeddings.js"));
    ({ handleImageGeneration } = await import("../../src/sse/handlers/imageGeneration.js"));
    ({ handleTts } = await import("../../src/sse/handlers/tts.js"));
    ({ handleStt } = await import("../../src/sse/handlers/stt.js"));
    ({ handleVideoCreate, handleVideoGet } = await import("../../src/sse/handlers/videoGeneration.js"));
    ({ handleSystemone } = await import("../../src/sse/handlers/systemone.js"));
    ({ POST: geminiRoutePost } = await import("../../src/app/api/v1beta/models/[...path]/route.js"));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    try { global._dbAdapter?.instance?.close?.(); } catch {}
    delete global._dbAdapter;
    vi.doUnmock("open-sse/handlers/chatCore.js");
    vi.doUnmock("open-sse/handlers/search/index.js");
    vi.doUnmock("open-sse/handlers/fetch/index.js");
    vi.doUnmock("open-sse/handlers/embeddingsCore.js");
    vi.doUnmock("open-sse/handlers/imageGenerationCore.js");
    vi.doUnmock("open-sse/handlers/ttsCore.js");
    vi.doUnmock("open-sse/handlers/sttCore.js");
    vi.doUnmock("open-sse/handlers/videoCore.js");
    vi.doUnmock("open-sse/handlers/systemoneCore.js");
    vi.doUnmock("@/sse/services/tokenRefresh.js");
    vi.doUnmock("@/shared/utils/ssrfGuard.js");
    vi.doUnmock("@/sse/utils/logger.js");
    vi.resetModules();
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
  });

  it("chat: isolated account rejects generic cx/model, serves cx@tag/model, never leaks on 429 or disallowed model, and fails over via combo", async () => {
    const a1 = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      name: "Akun 1",
      email: "a1@example.com",
      accessToken: "tok-a1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["gpt-5.3-codex"],
      providerSpecificData: { chatgptAccountId: "ws-1" },
    });
    const a2 = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      name: "Akun 2",
      email: "a2@example.com",
      accessToken: "tok-a2",
      accountTag: "akun2",
      isolated: false,
      allowedModels: ["gpt-5.3-codex", "gpt-5.4"],
      providerSpecificData: { chatgptAccountId: "ws-2" },
    });
    const a3 = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      name: "Akun 3",
      email: "a3@example.com",
      accessToken: "tok-a3",
      accountTag: "akun3",
      isolated: true,
      allowedModels: ["gpt-5.3-codex"],
      providerSpecificData: { chatgptAccountId: "ws-3" },
    });

    coreMocks.handleChatCore.mockImplementation(async ({ credentials, modelInfo }) => {
      if (credentials.connectionId === a1.id) {
        return {
          success: false,
          status: 429,
          error: "rate limit",
          response: jsonBody({ error: { message: "rate limit on a1" } }, 429),
        };
      }
      return {
        success: true,
        response: jsonBody({ id: "ok", account: credentials.connectionId, model: modelInfo.model }),
      };
    });

    // 1. Disallowed model on pinned akun1 -> 403 immediately, NEVER touches akun2 even though akun2 allows gpt-5.4!
    const deniedRes = await handleChat(postJson("/v1/chat/completions", {
      model: "cx@akun1/gpt-5.4",
      messages: [{ role: "user", content: "hi" }],
    }));
    expect(deniedRes.status).toBe(403);
    expect(coreMocks.handleChatCore).not.toHaveBeenCalled();

    // 2. Empty tag cx@/gpt-5.3-codex -> 404 immediately, NEVER leaks
    const emptyTagRes = await handleChat(postJson("/v1/chat/completions", {
      model: "cx@/gpt-5.3-codex",
      messages: [{ role: "user", content: "hi" }],
    }));
    expect(emptyTagRes.status).toBe(404);
    expect(coreMocks.handleChatCore).not.toHaveBeenCalled();

    // 3. Pinned cx@akun1/gpt-5.3-codex hitting 429 -> returns 429 immediately, NEVER leaks to akun2!
    const rateLimitRes = await handleChat(postJson("/v1/chat/completions", {
      model: "cx@akun1/gpt-5.3-codex",
      messages: [{ role: "user", content: "hi" }],
    }));
    expect(rateLimitRes.status).toBe(429);
    expect(coreMocks.handleChatCore).toHaveBeenCalledTimes(1);
    expect(coreMocks.handleChatCore.mock.calls[0][0].connectionId).toBe(a1.id);

    // 4. Generic cx/gpt-5.3-codex picks ONLY non-isolated akun2 (never isolated akun3!)
    coreMocks.handleChatCore.mockClear();
    const poolRes = await handleChat(postJson("/v1/chat/completions", {
      model: "cx/gpt-5.3-codex",
      messages: [{ role: "user", content: "hi" }],
    }));
    expect(poolRes.status).toBe(200);
    expect(await poolRes.json()).toMatchObject({ account: a2.id, model: "gpt-5.3-codex" });

    // 5. Make akun2 isolated too -> generic cx/gpt-5.3-codex must fail 404 even though akun3 allows gpt-5.3-codex (because akun3 is isolated!)
    await db.updateProviderConnection(a2.id, { isolated: true });
    coreMocks.handleChatCore.mockClear();
    const allIsoRes = await handleChat(postJson("/v1/chat/completions", {
      model: "cx/gpt-5.3-codex",
      messages: [{ role: "user", content: "hi" }],
    }));
    expect(allIsoRes.status).toBe(404);
    expect(coreMocks.handleChatCore).not.toHaveBeenCalled();

    // 6. Combo ["cx@akun1/gpt-5.3-codex", "cx@akun2/gpt-5.3-codex"] fails over from locked akun1 -> akun2, leaving akun3 untouched
    await db.createCombo({
      name: "codex-seats",
      models: ["cx@akun1/gpt-5.3-codex", "cx@akun2/gpt-5.3-codex"],
      kind: "fallback",
    });
    coreMocks.handleChatCore.mockClear();
    const comboRes = await handleChat(postJson("/v1/chat/completions", {
      model: "codex-seats",
      messages: [{ role: "user", content: "hi" }],
    }));
    expect(comboRes.status).toBe(200);
    expect(await comboRes.json()).toMatchObject({ account: a2.id, model: "gpt-5.3-codex" });
    expect(coreMocks.handleChatCore.mock.calls.map(([arg]) => arg.connectionId)).toEqual([a2.id]);
    expect(coreMocks.handleChatCore.mock.calls.some(([arg]) => arg.connectionId === a3.id)).toBe(false);
  });

  it("search & fetch: support provider@tag, enforce isolation/allowlist, and block credentialFallback when tagged", async () => {
    const s1 = await db.createProviderConnection({
      provider: "serper",
      authType: "apikey",
      name: "Serper 1",
      apiKey: "serper-key-1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["serper"],
    });
    await db.createProviderConnection({
      provider: "serper",
      authType: "apikey",
      name: "Serper 2",
      apiKey: "serper-key-2",
      accountTag: "akun2",
      isolated: false,
      allowedModels: ["serper"],
    });
    // Ollama chat key exists (isolated: false, allowedModels: ["*"]), but ollama-search@akun1 must NOT fall back to it
    await db.createProviderConnection({
      provider: "ollama",
      authType: "apikey",
      name: "Ollama Chat",
      apiKey: "ollama-key",
      accountTag: "akun1",
      isolated: false,
      allowedModels: ["*"],
    });

    coreMocks.handleSearchCore.mockImplementation(async ({ credentials }) => {
      if (credentials.connectionId === s1.id) {
        return {
          success: false,
          status: 429,
          error: "serper rate limit",
          response: jsonBody({ error: { message: "serper rate limit" } }, 429),
        };
      }
      return { success: true, response: jsonBody({ ok: true, id: credentials.connectionId }) };
    });

    // Pin serper@akun1 hitting 429 does NOT fall back to akun2
    const searchPinRes = await handleSearch(postJson("/v1/search", {
      provider: "serper@akun1",
      query: "test query",
    }));
    expect(searchPinRes.status).toBe(429);
    expect(coreMocks.handleSearchCore).toHaveBeenCalledTimes(1);
    expect(coreMocks.handleSearchCore.mock.calls[0][0].credentials.connectionId).toBe(s1.id);

    // Pinned ollama-search@akun1 does NOT fall back to ollama chat credentials
    const noCrossProviderRes = await handleSearch(postJson("/v1/search", {
      provider: "ollama-search@akun1",
      query: "test query",
    }));
    expect(noCrossProviderRes.status).toBe(400);

    // Fetch: tavily@akun1 disallowed vs allowed
    const f1 = await db.createProviderConnection({
      provider: "tavily",
      authType: "apikey",
      name: "Tavily 1",
      apiKey: "tv-1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: [],
    });
    const fetchDenied = await handleFetch(postJson("/v1/web/fetch", {
      provider: "tavily@akun1",
      url: "https://example.com",
    }));
    expect(fetchDenied.status).toBe(403);
    expect(coreMocks.handleFetchCore).not.toHaveBeenCalled();

    await db.updateProviderConnection(f1.id, { allowedModels: ["tavily"] });
    coreMocks.handleFetchCore.mockResolvedValueOnce({
      success: true,
      data: { ok: true, provider: "tavily" },
    });
    const fetchOk = await handleFetch(postJson("/v1/web/fetch", {
      provider: "tavily@akun1",
      url: "https://example.com",
    }));
    expect(fetchOk.status).toBe(200);
    expect(coreMocks.handleFetchCore.mock.calls[0][0].credentials.connectionId).toBe(f1.id);
  });

  it("embeddings, image, and tts enforce isolation & strict pinning without cross-account leakage", async () => {
    const o1 = await db.createProviderConnection({
      provider: "openai",
      authType: "apikey",
      name: "OpenAI 1",
      apiKey: "oa-1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["text-embedding-3-small", "dall-e-3", "tts-1"],
    });
    await db.createProviderConnection({
      provider: "openai",
      authType: "apikey",
      name: "OpenAI 2",
      apiKey: "oa-2",
      accountTag: "akun2",
      isolated: false,
      allowedModels: ["text-embedding-3-large", "dall-e-3", "tts-1"],
    });

    // Embeddings: generic text-embedding-3-small rejected (o1 isolated, o2 doesn't allow it)
    const embPoolBlocked = await handleEmbeddings(postJson("/v1/embeddings", {
      model: "openai/text-embedding-3-small",
      input: "hello",
    }));
    expect(embPoolBlocked.status).toBe(400);

    // Embeddings: pinned akun1 succeeds for text-embedding-3-small and gets 403 for text-embedding-3-large (no leak to o2!)
    coreMocks.handleEmbeddingsCore.mockResolvedValueOnce({
      success: true,
      response: jsonBody({ data: [{ embedding: [0.1] }] }),
    });
    const embPinOk = await handleEmbeddings(postJson("/v1/embeddings", {
      model: "openai@akun1/text-embedding-3-small",
      input: "hello",
    }));
    expect(embPinOk.status).toBe(200);
    expect(coreMocks.handleEmbeddingsCore.mock.calls[0][0].credentials.connectionId).toBe(o1.id);

    const embPinDenied = await handleEmbeddings(postJson("/v1/embeddings", {
      model: "openai@akun1/text-embedding-3-large",
      input: "hello",
    }));
    expect(embPinDenied.status).toBe(403);

    // Image: pinned akun1 failing 429 does NOT fall back to akun2
    coreMocks.handleImageGenerationCore.mockResolvedValueOnce({
      success: false,
      status: 429,
      error: "img limit",
      response: jsonBody({ error: { message: "img limit" } }, 429),
    });
    const imgPin429 = await handleImageGeneration(postJson("/v1/images/generations", {
      model: "openai@akun1/dall-e-3",
      prompt: "cat",
    }));
    expect(imgPin429.status).toBe(429);
    expect(coreMocks.handleImageGenerationCore).toHaveBeenCalledTimes(1);

    // TTS: pinned akun1 works even when isolated: true (exact and model/voiceId subpath)
    coreMocks.handleTtsCore.mockResolvedValueOnce({
      success: true,
      response: new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
    });
    const ttsPinOk = await handleTts(postJson("/v1/audio/speech", {
      model: "openai@akun1/tts-1",
      input: "hello",
    }));
    expect(ttsPinOk.status).toBe(200);
    expect(coreMocks.handleTtsCore.mock.calls[0][0].credentials.connectionId).toBe(o1.id);

    coreMocks.handleTtsCore.mockResolvedValueOnce({
      success: true,
      response: new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
    });
    const ttsSubpathOk = await handleTts(postJson("/v1/audio/speech", {
      model: "openai@akun1/tts-1/alloy",
      input: "hello",
    }));
    expect(ttsSubpathOk.status).toBe(200);

    // Provider-level TTS fallback (e.g. elevenlabs checked in ConnectionModelsModal)
    const el1 = await db.createProviderConnection({
      provider: "elevenlabs",
      authType: "apikey",
      name: "EL 1",
      apiKey: "el-1",
      accountTag: "suara1",
      isolated: true,
      allowedModels: ["elevenlabs"],
    });
    coreMocks.handleTtsCore.mockResolvedValueOnce({
      success: true,
      response: new Response(new Uint8Array([4, 5, 6]), { status: 200 }),
    });
    const elTtsOk = await handleTts(postJson("/v1/audio/speech", {
      model: "el@suara1/eleven_multilingual_v2/voice_123",
      input: "hello",
    }));
    expect(elTtsOk.status).toBe(200);
    expect(coreMocks.handleTtsCore.mock.calls.at(-1)[0].credentials.connectionId).toBe(el1.id);
  });

  it("stt, video (create + poll), systemone, and v1beta gemini-native enforce strict pinning", async () => {
    const o1 = await db.createProviderConnection({
      provider: "openai",
      authType: "apikey",
      name: "OpenAI STT/Sys",
      apiKey: "oa-stt-1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["whisper-1", "gpt-4o"],
    });
    await db.createProviderConnection({
      provider: "openai",
      authType: "apikey",
      name: "OpenAI Fallback",
      apiKey: "oa-stt-2",
      accountTag: "akun2",
      isolated: false,
      allowedModels: ["whisper-1", "gpt-4o"],
    });

    // STT pinned to isolated akun1 works for whisper-1, denies whisper-large with 403
    coreMocks.handleSttCore.mockResolvedValueOnce({
      success: true,
      response: jsonBody({ text: "ok" }),
    });
    const fdOk = new FormData();
    fdOk.set("model", "openai@akun1/whisper-1");
    fdOk.set("file", new Blob([new Uint8Array(4)], { type: "audio/wav" }), "a.wav");
    const sttOk = await handleStt(new Request("http://localhost/v1/audio/transcriptions", { method: "POST", body: fdOk }));
    expect(sttOk.status).toBe(200);
    expect(coreMocks.handleSttCore.mock.calls[0][0].credentials.connectionId).toBe(o1.id);

    const fdDenied = new FormData();
    fdDenied.set("model", "openai@akun1/whisper-large");
    fdDenied.set("file", new Blob([new Uint8Array(4)], { type: "audio/wav" }), "a.wav");
    const sttDenied = await handleStt(new Request("http://localhost/v1/audio/transcriptions", { method: "POST", body: fdDenied }));
    expect(sttDenied.status).toBe(403);

    // Systemone pinned to isolated akun1 works for gpt-4o, denies gpt-4.1 with 403
    coreMocks.handleSystemoneCore.mockResolvedValueOnce({
      success: true,
      response: jsonBody({ decisions: {} }),
    });
    const sysOk = await handleSystemone(postJson("/v1/systemone", {
      model: "openai@akun1/gpt-4o",
      state: { prompt: "hi" },
      questions: { q: { type: "choice" } },
    }));
    expect(sysOk.status).toBe(200);
    expect(coreMocks.handleSystemoneCore.mock.calls[0][0].credentials.connectionId).toBe(o1.id);

    const sysDenied = await handleSystemone(postJson("/v1/systemone", {
      model: "openai@akun1/gpt-4.1",
      state: { prompt: "hi" },
      questions: { q: { type: "choice" } },
    }));
    expect(sysDenied.status).toBe(403);

    // Video: pinned xai@akun1/grok-imagine-video works on create & poll even when isolated: true, and 401 never leaks to akun2
    const x1 = await db.createProviderConnection({
      provider: "xai",
      authType: "apikey",
      name: "xAI 1",
      apiKey: "xai-1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["grok-imagine-video"],
    });
    await db.createProviderConnection({
      provider: "xai",
      authType: "apikey",
      name: "xAI 2",
      apiKey: "xai-2",
      accountTag: "akun2",
      isolated: false,
      allowedModels: ["grok-imagine-video"],
    });

    coreMocks.handleVideoProxyCore.mockResolvedValueOnce({
      success: true,
      response: jsonBody({ request_id: "vid-1" }),
    });
    const vidCreateOk = await handleVideoCreate(postJson("/v1/videos/generations", {
      model: "xai@akun1/grok-imagine-video",
      prompt: "rocket",
    }), "generations");
    expect(vidCreateOk.status).toBe(200);
    expect(vidCreateOk.headers.get("x-9router-connection-id")).toBe(x1.id);
    expect(JSON.parse(coreMocks.handleVideoProxyCore.mock.calls[0][0].rawBody).model).toBe("grok-imagine-video");

    // Polling with x-connection-id works even when x1 is isolated: true
    coreMocks.handleVideoProxyCore.mockResolvedValueOnce({
      success: true,
      response: jsonBody({ status: "done" }),
    });
    const vidPollOk = await handleVideoGet(new Request("http://localhost/v1/videos/vid-1", {
      headers: { "x-connection-id": x1.id },
    }), "vid-1");
    expect(vidPollOk.status).toBe(200);
    expect(coreMocks.handleVideoProxyCore.mock.calls[1][0].credentials.connectionId).toBe(x1.id);

    // 401 on pinned xai@akun1 does NOT rotate to x2
    coreMocks.handleVideoProxyCore.mockResolvedValueOnce({
      success: false,
      status: 401,
      error: "unauthorized",
      response: jsonBody({ error: "unauthorized" }, 401),
    });
    const vidPin401 = await handleVideoCreate(postJson("/v1/videos/generations", {
      model: "xai@akun1/grok-imagine-video",
      prompt: "rocket",
    }), "generations");
    expect(vidPin401.status).toBe(401);
    expect(coreMocks.handleVideoProxyCore).toHaveBeenCalledTimes(3);

    // v1beta Gemini native TTS with gemini@akun1/...
    await db.createProviderConnection({
      provider: "gemini",
      authType: "apikey",
      name: "Gemini 1",
      apiKey: "gem-key-1",
      accountTag: "akun1",
      isolated: true,
      allowedModels: ["gemini-2.5-flash-preview-tts"],
    });
    await db.createProviderConnection({
      provider: "gemini",
      authType: "apikey",
      name: "Gemini 2",
      apiKey: "gem-key-2",
      accountTag: "akun2",
      isolated: false,
      allowedModels: ["gemini-2.5-pro-preview-tts"],
    });

    global.fetch = vi.fn().mockResolvedValueOnce(jsonBody({ candidates: [] }));
    const gemOk = await geminiRoutePost(
      new Request("http://localhost/v1beta/models/gemini@akun1/gemini-2.5-flash-preview-tts:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "hello" }] }],
          generationConfig: { responseModalities: ["AUDIO"] },
        }),
      }),
      { params: Promise.resolve({ path: ["gemini@akun1", "gemini-2.5-flash-preview-tts:generateContent"] }) },
    );
    expect(gemOk.status).toBe(200);
    expect(global.fetch.mock.calls[0][0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
    );
    expect(global.fetch.mock.calls[0][1].headers["x-goog-api-key"]).toBe("gem-key-1");

    // Disallowed model on gemini@akun1 returns 403 without leaking to akun2
    const gemDenied = await geminiRoutePost(
      new Request("http://localhost/v1beta/models/gemini@akun1/gemini-2.5-pro-preview-tts:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "hello" }] }],
          generationConfig: { responseModalities: ["AUDIO"] },
        }),
      }),
      { params: Promise.resolve({ path: ["gemini@akun1", "gemini-2.5-pro-preview-tts:generateContent"] }) },
    );
    expect(gemDenied.status).toBe(403);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
