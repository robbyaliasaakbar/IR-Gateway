// Per-API-key token limit: every inference handler enforces 429 before
// any credential lookup / upstream call when a key's token limit is exceeded,
// and allows requests through when under limit or unlimited.
import { describe, it, expect, vi, beforeEach } from "vitest";

const fx = vi.hoisted(() => ({
  combos: [{ id: "c1", name: "Main", models: ["openai/model-a"] }],
  keys: {},
}));
const mocks = vi.hoisted(() => ({
  getProviderCredentials: vi.fn(),
  handleChatCore: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  getSettings: async () => ({ requireApiKey: false, comboStrategy: "fallback" }),
  getModelAliases: async () => ({}),
  getComboByName: async (name) => fx.combos.find((c) => c.name === name) || null,
  getProviderNodes: async () => [],
  getCombos: async () => fx.combos,
  getProviderConnections: async () => [],
  getProviderConnectionById: async () => null,
  getCustomModels: async () => [],
}));
vi.mock("@/lib/disabledModelsDb", () => ({ getDisabledModels: async () => ({}) }));
vi.mock("@/lib/db/repos/combosRepo.js", () => ({ getCombos: async () => fx.combos }));
vi.mock("@/lib/db/repos/apiKeysRepo.js", () => ({ getApiKeyByKey: async (k) => fx.keys[k] || null }));
vi.mock("@/lib/usageDb.js", () => ({ saveRequestUsage: vi.fn() }));
vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: mocks.getProviderCredentials,
  markAccountUnavailable: vi.fn(async () => ({ shouldFallback: false })),
  clearAccountError: vi.fn(),
  extractApiKey: (request) => {
    const a = request.headers.get("Authorization");
    return a?.startsWith("Bearer ") ? a.slice(7) : request.headers.get("x-api-key");
  },
  isValidApiKey: async () => true,
}));
vi.mock("@/sse/services/tokenRefresh.js", () => ({
  checkAndRefreshToken: async (_p, c) => c,
  updateProviderCredentials: vi.fn(),
}));
vi.mock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: mocks.handleChatCore }));

const { handleChat } = await import("../../src/sse/handlers/chat.js");
const { handleEmbeddings } = await import("../../src/sse/handlers/embeddings.js");
const { handleImageGeneration } = await import("../../src/sse/handlers/imageGeneration.js");
const { handleTts } = await import("../../src/sse/handlers/tts.js");
const { handleStt } = await import("../../src/sse/handlers/stt.js");
const { handleVideoCreate } = await import("../../src/sse/handlers/videoGeneration.js");
const { handleSearch } = await import("../../src/sse/handlers/search.js");
const { handleFetch } = await import("../../src/sse/handlers/fetch.js");
const { handleSystemone } = await import("../../src/sse/handlers/systemone.js");
const geminiRoute = await import("../../src/app/api/v1beta/models/[...path]/route.js");

const auth = (k) => (k ? { Authorization: `Bearer ${k}` } : {});
const post = (path, body, k, extra = {}) => new Request(`http://localhost${path}`, {
  method: "POST",
  headers: { "Content-Type": "application/json", ...auth(k), ...extra },
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  const futureReset = new Date(Date.now() + 300_000).toISOString();
  fx.keys = {
    "sk-unlimited": {
      id: "k-unlim",
      name: "unlimited-key",
      isActive: true,
      access: { restricted: false, allow: [] },
      limit: {
        resetPeriod: "unlimited",
        tokenLimit: null,
        tokensUsed: 999_999,
        periodStart: null,
        lastResetAt: null,
        nextResetAt: null,
        isExceeded: false,
        remainingTokens: null,
      },
    },
    "sk-under": {
      id: "k-under",
      name: "under-key",
      isActive: true,
      access: { restricted: false, allow: [] },
      limit: {
        resetPeriod: "daily",
        tokenLimit: 1000,
        tokensUsed: 999,
        periodStart: new Date().toISOString(),
        lastResetAt: null,
        nextResetAt: futureReset,
        isExceeded: false,
        remainingTokens: 1,
      },
    },
    "sk-over": {
      id: "k-over",
      name: "over-key",
      isActive: true,
      access: { restricted: false, allow: [] },
      limit: {
        resetPeriod: "daily",
        tokenLimit: 1000,
        tokensUsed: 1000,
        periodStart: new Date().toISOString(),
        lastResetAt: null,
        nextResetAt: futureReset,
        isExceeded: true,
        remainingTokens: 0,
      },
    },
  };

  mocks.getProviderCredentials.mockResolvedValue(null);
  mocks.handleChatCore.mockResolvedValue({
    success: true,
    response: Response.json({ id: "ok", choices: [{ message: { role: "assistant", content: "hi" }, finish_reason: "stop" }] }),
  });
});

const handlers = [
  [
    "chat",
    (k) => handleChat(post("/v1/chat/completions", { model: "openai/gpt-4o", messages: [{ role: "user", content: "hi" }] }, k)),
    false,
  ],
  [
    "embeddings",
    (k) => handleEmbeddings(post("/v1/embeddings", { model: "openai/text-embedding-3-small", input: "x" }, k)),
    false,
  ],
  [
    "image",
    (k) => handleImageGeneration(post("/v1/images/generations", { model: "openai/dall-e-3", prompt: "x" }, k)),
    false,
  ],
  [
    "tts",
    (k) => handleTts(post("/v1/audio/speech", { model: "openai/tts-1", input: "x" }, k)),
    false,
  ],
  [
    "stt",
    (k) => {
      const fd = new FormData();
      fd.set("model", "openai/whisper-1");
      fd.set("file", new Blob([new Uint8Array(4)], { type: "audio/wav" }), "a.wav");
      return handleStt(new Request("http://localhost/v1/audio/transcriptions", { method: "POST", headers: auth(k), body: fd }));
    },
    false,
  ],
  [
    "video",
    (k) => handleVideoCreate(post("/v1/videos/generations", { model: "xai/grok-imagine-video", prompt: "x" }, k), "generations"),
    false,
  ],
  [
    "search",
    (k) => handleSearch(post("/v1/search", { model: "tavily", query: "x" }, k)),
    false,
  ],
  [
    "fetch",
    (k) => handleFetch(post("/v1/web/fetch", { model: "tavily", url: "https://example.com" }, k)),
    false,
  ],
  [
    "systemone",
    (k) => handleSystemone(post("/v1/systemone", { model: "openai/gpt-4o", state: {}, questions: { q: "?" } }, k)),
    false,
  ],
  [
    "gemini-native-tts",
    (k) => geminiRoute.POST(
      new Request("http://localhost/v1beta/models/gemini-2.5-flash-preview-tts:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(k ? { "x-goog-api-key": k } : {}) },
        body: JSON.stringify({ contents: [{ parts: [{ text: "x" }] }], generationConfig: { responseModalities: ["AUDIO"] } }),
      }),
      { params: Promise.resolve({ path: ["gemini-2.5-flash-preview-tts:generateContent"] }) }
    ),
    true,
  ],
  [
    "gemini-chat",
    (k) => geminiRoute.POST(
      new Request("http://localhost/v1beta/models/openai/gpt-4o:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(k ? { "x-goog-api-key": k } : {}) },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
      }),
      { params: Promise.resolve({ path: ["openai", "gpt-4o:generateContent"] }) }
    ),
    false,
  ],
];

describe.each(handlers)("%s handler token limit gate", (_name, call, isGeminiFormat) => {
  it("returns 429 before any credential lookup when limit is exceeded", async () => {
    const res = await call("sk-over");
    expect(res.status).toBe(429);
    expect(res.headers.get("X-RateLimit-Limit")).toBe("1000");
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(mocks.getProviderCredentials).not.toHaveBeenCalled();
    expect(mocks.handleChatCore).not.toHaveBeenCalled();

    const body = await res.json();
    if (isGeminiFormat) {
      expect(body.error.status).toBe("RESOURCE_EXHAUSTED");
      expect(body.error.code).toBe(429);
    } else {
      expect(body.error.code).toBe("rate_limit_exceeded");
    }
  });

  it("allows request to proceed to credential lookup when under limit or unlimited", async () => {
    for (const k of ["sk-under", "sk-unlimited"]) {
      vi.clearAllMocks();
      const res = await call(k);
      expect(res.status).not.toBe(429);
      expect(mocks.getProviderCredentials).toHaveBeenCalled();
    }
  });
});

describe("chat Gemini x-goog-api-key & ?key= usage attribution", () => {
  it("passes apiKey from x-goog-api-key and ?key= into handleChatCore for saveRequestUsage", async () => {
    mocks.getProviderCredentials.mockResolvedValue({ connectionId: "conn-1", connectionName: "mock" });

    await geminiRoute.POST(
      new Request("http://localhost/v1beta/models/openai/gpt-4o:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": "sk-under" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
      }),
      { params: Promise.resolve({ path: ["openai", "gpt-4o:generateContent"] }) }
    );
    expect(mocks.handleChatCore).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: "sk-under" })
    );

    await geminiRoute.POST(
      new Request("http://localhost/v1beta/models/openai/gpt-4o:generateContent?key=sk-unlimited", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
      }),
      { params: Promise.resolve({ path: ["openai", "gpt-4o:generateContent"] }) }
    );
    expect(mocks.handleChatCore).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: "sk-unlimited" })
    );
  });
});
