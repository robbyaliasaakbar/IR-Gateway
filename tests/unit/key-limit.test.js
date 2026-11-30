// Per-API-key token limit: pure helpers + enforcement gate unit tests.
import { describe, it, expect, vi, beforeEach } from "vitest";

const fx = vi.hoisted(() => ({
  keys: {},
}));

vi.mock("@/lib/db/repos/apiKeysRepo.js", () => ({
  getApiKeyByKey: async (k) => fx.keys[k] || null,
}));
vi.mock("@/sse/utils/logger.js", () => ({
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  error: vi.fn(),
}));

const constants = await import("../../src/shared/constants/keyLimit.js");
const helpers = await import("../../src/shared/utils/keyLimit.js");
const { enforceKeyTokenLimit } = await import("../../src/sse/services/keyLimit.js");

function makeRequest(apiKey, { header = "Authorization", query = false } = {}) {
  const headers = {};
  if (apiKey && !query) {
    headers[header] = header === "Authorization" ? `Bearer ${apiKey}` : apiKey;
  }
  const url = `http://localhost/v1/chat/completions${query && apiKey ? `?key=${apiKey}` : ""}`;
  return new Request(url, { method: "POST", headers });
}

beforeEach(() => {
  fx.keys = {};
  vi.clearAllMocks();
});

describe("constants", () => {
  it("exposes expected periods and constants", () => {
    expect(constants.KEY_LIMIT_PERIODS).toEqual([
      "unlimited",
      "lifetime",
      "daily",
      "weekly",
      "monthly",
    ]);
    expect(constants.TOKENS_PER_MILLION).toBe(1_000_000);
    expect(constants.KEY_LIMIT_MAX_TOKENS).toBe(Number.MAX_SAFE_INTEGER);
    expect(constants.KEY_LIMIT_UNLIMITED).toEqual({ resetPeriod: "unlimited", tokenLimit: null });
  });
});

describe("getPeriodWindowStart & getNextPeriodResetAt", () => {
  it("computes local daily window start and next reset", () => {
    const wed = new Date(2026, 10, 25, 14, 35, 22, 500); // Wed Nov 25 2026 14:35:22 local
    const start = helpers.getPeriodWindowStart("daily", wed);
    expect(start).toEqual(new Date(2026, 10, 25, 0, 0, 0, 0));

    const next = helpers.getNextPeriodResetAt("daily", wed);
    expect(next).toBe(new Date(2026, 10, 26, 0, 0, 0, 0).toISOString());
  });

  it("computes Monday-anchored weekly window start and next Monday reset", () => {
    // Wednesday Nov 25, 2026 -> Monday Nov 23, 2026
    const wed = new Date(2026, 10, 25, 18, 0, 0, 0);
    expect(helpers.getPeriodWindowStart("weekly", wed)).toEqual(new Date(2026, 10, 23, 0, 0, 0, 0));
    expect(helpers.getNextPeriodResetAt("weekly", wed)).toBe(new Date(2026, 10, 30, 0, 0, 0, 0).toISOString());

    // Monday Nov 23, 2026 -> Monday Nov 23, 2026
    const mon = new Date(2026, 10, 23, 0, 0, 0, 0);
    expect(helpers.getPeriodWindowStart("weekly", mon)).toEqual(new Date(2026, 10, 23, 0, 0, 0, 0));
    expect(helpers.getNextPeriodResetAt("weekly", mon)).toBe(new Date(2026, 10, 30, 0, 0, 0, 0).toISOString());

    // Sunday Nov 29, 2026 (getDay() === 0) -> steps back 6 days to Monday Nov 23, 2026
    const sun = new Date(2026, 10, 29, 23, 59, 59, 999);
    expect(helpers.getPeriodWindowStart("weekly", sun)).toEqual(new Date(2026, 10, 23, 0, 0, 0, 0));
    expect(helpers.getNextPeriodResetAt("weekly", sun)).toBe(new Date(2026, 10, 30, 0, 0, 0, 0).toISOString());
  });

  it("computes monthly window start and next month boundary across year end", () => {
    const dec = new Date(2026, 11, 19, 9, 15, 0, 0); // Dec 19, 2026
    expect(helpers.getPeriodWindowStart("monthly", dec)).toEqual(new Date(2026, 11, 1, 0, 0, 0, 0));
    expect(helpers.getNextPeriodResetAt("monthly", dec)).toBe(new Date(2027, 0, 1, 0, 0, 0, 0).toISOString());
  });

  it("returns null for unlimited and lifetime", () => {
    const now = new Date(2026, 10, 25, 12, 0, 0, 0);
    for (const period of ["unlimited", "lifetime"]) {
      expect(helpers.getPeriodWindowStart(period, now)).toBeNull();
      expect(helpers.getNextPeriodResetAt(period, now)).toBeNull();
    }
  });
});

describe("needsPeriodRollover", () => {
  const now = new Date(2026, 10, 25, 12, 0, 0, 0); // Wed Nov 25, 2026

  it("returns false for unlimited and lifetime", () => {
    expect(helpers.needsPeriodRollover("unlimited", null, now)).toBe(false);
    expect(helpers.needsPeriodRollover("lifetime", null, now)).toBe(false);
    expect(helpers.needsPeriodRollover("lifetime", "2020-01-01T00:00:00.000Z", now)).toBe(false);
  });

  it("returns true for periodic modes when periodStart is missing, invalid, or before window start", () => {
    expect(helpers.needsPeriodRollover("daily", null, now)).toBe(true);
    expect(helpers.needsPeriodRollover("daily", "not-a-date", now)).toBe(true);
    expect(helpers.needsPeriodRollover("daily", new Date(2026, 10, 24, 23, 59, 59, 999).toISOString(), now)).toBe(true);
    expect(helpers.needsPeriodRollover("weekly", new Date(2026, 10, 22, 23, 59, 59, 999).toISOString(), now)).toBe(true);
    expect(helpers.needsPeriodRollover("monthly", new Date(2026, 9, 31, 23, 59, 59, 999).toISOString(), now)).toBe(true);
  });

  it("returns false when periodStart is on or after current window start", () => {
    expect(helpers.needsPeriodRollover("daily", new Date(2026, 10, 25, 0, 0, 0, 0).toISOString(), now)).toBe(false);
    expect(helpers.needsPeriodRollover("daily", new Date(2026, 10, 25, 8, 30, 0, 0).toISOString(), now)).toBe(false);
    expect(helpers.needsPeriodRollover("weekly", new Date(2026, 10, 23, 0, 0, 0, 0).toISOString(), now)).toBe(false);
    expect(helpers.needsPeriodRollover("monthly", new Date(2026, 10, 1, 0, 0, 0, 0).toISOString(), now)).toBe(false);
  });
});

describe("validateKeyLimitInput", () => {
  it("accepts valid unlimited and positive safe integer limits", () => {
    expect(helpers.validateKeyLimitInput({ resetPeriod: "unlimited" })).toEqual({
      ok: true,
      value: { resetPeriod: "unlimited", tokenLimit: null },
    });
    expect(helpers.validateKeyLimitInput({ resetPeriod: "unlimited", tokenLimit: null })).toEqual({
      ok: true,
      value: { resetPeriod: "unlimited", tokenLimit: null },
    });
    for (const period of ["lifetime", "daily", "weekly", "monthly"]) {
      expect(helpers.validateKeyLimitInput({ resetPeriod: period, tokenLimit: 500_000 })).toEqual({
        ok: true,
        value: { resetPeriod: period, tokenLimit: 500_000 },
      });
    }
  });

  it("rejects malformed inputs rather than silently repairing them", () => {
    const v = helpers.validateKeyLimitInput;
    expect(v(null).ok).toBe(false);
    expect(v(undefined).ok).toBe(false);
    expect(v([]).ok).toBe(false);
    expect(v("daily").ok).toBe(false);
    expect(v({ resetPeriod: "hourly", tokenLimit: 100 }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: 100, extra: true }).ok).toBe(false);
    expect(v({ resetPeriod: "unlimited", tokenLimit: 100 }).ok).toBe(false);
    expect(v({ resetPeriod: "unlimited", tokenLimit: 0 }).ok).toBe(false);
    expect(v({ resetPeriod: "unlimited", tokenLimit: "100" }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: null }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: undefined }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: 0 }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: -10 }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: 12.5 }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: Number.NaN }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: Number.POSITIVE_INFINITY }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: "1000" }).ok).toBe(false);
    expect(v({ resetPeriod: "daily", tokenLimit: Number.MAX_SAFE_INTEGER + 1 }).ok).toBe(false);
  });
});

describe("computeKeyLimitStatus & keyLimitExceededMessage", () => {
  const now = new Date(2026, 10, 25, 12, 0, 0, 0);

  it("defaults legacy/empty rows to unlimited", () => {
    expect(helpers.computeKeyLimitStatus({}, now)).toEqual({
      resetPeriod: "unlimited",
      tokenLimit: null,
      tokensUsed: 0,
      periodStart: null,
      lastResetAt: null,
      nextResetAt: null,
      isExceeded: false,
      remainingTokens: null,
    });
  });

  it("computes remainingTokens and isExceeded accurately", () => {
    const start = new Date(2026, 10, 25, 0, 0, 0, 0).toISOString();
    expect(helpers.computeKeyLimitStatus({
      resetPeriod: "daily",
      tokenLimit: 1000,
      tokensUsed: 400,
      periodStart: start,
    }, now)).toMatchObject({
      tokensUsed: 400,
      remainingTokens: 600,
      isExceeded: false,
    });

    expect(helpers.computeKeyLimitStatus({
      resetPeriod: "daily",
      tokenLimit: 1000,
      tokensUsed: 1000,
      periodStart: start,
    }, now)).toMatchObject({
      tokensUsed: 1000,
      remainingTokens: 0,
      isExceeded: true,
    });

    expect(helpers.computeKeyLimitStatus({
      resetPeriod: "lifetime",
      tokenLimit: 1000,
      tokensUsed: 1200,
      periodStart: start,
    }, now)).toMatchObject({
      tokensUsed: 1200,
      remainingTokens: 0,
      isExceeded: true,
      nextResetAt: null,
    });
  });

  it("zeros out tokensUsed lazily when periodic window has rolled over", () => {
    const yesterday = new Date(2026, 10, 24, 0, 0, 0, 0).toISOString();
    const status = helpers.computeKeyLimitStatus({
      resetPeriod: "daily",
      tokenLimit: 1000,
      tokensUsed: 1500,
      periodStart: yesterday,
    }, now);

    expect(status.tokensUsed).toBe(0);
    expect(status.isExceeded).toBe(false);
    expect(status.remainingTokens).toBe(1000);
    expect(status.periodStart).toBe(new Date(2026, 10, 25, 0, 0, 0, 0).toISOString());
  });

  it("builds safe 429 message without leaking key name or raw key", () => {
    const msg = helpers.keyLimitExceededMessage({
      resetPeriod: "daily",
      tokenLimit: 1000,
      tokensUsed: 1000,
      nextResetAt: "2026-11-26T00:00:00.000Z",
    });
    expect(msg).toContain("1000/1000");
    expect(msg).toContain("daily");
    expect(msg).not.toContain("sk-");
  });
});

describe("enforceKeyTokenLimit", () => {
  it("passes through when no key, unknown key, mock key without limit, unlimited key, or under-limit key", async () => {
    fx.keys["sk-nolimit"] = { id: "1", name: "legacy-mock", isActive: true };
    fx.keys["sk-unlim"] = {
      id: "2",
      name: "unlim",
      isActive: true,
      limit: helpers.computeKeyLimitStatus({ resetPeriod: "unlimited" }),
    };
    fx.keys["sk-ok"] = {
      id: "3",
      name: "ok",
      isActive: true,
      limit: {
        resetPeriod: "daily",
        tokenLimit: 1000,
        tokensUsed: 999,
        nextResetAt: new Date(Date.now() + 60_000).toISOString(),
        isExceeded: false,
        remainingTokens: 1,
      },
    };

    expect(await enforceKeyTokenLimit(makeRequest(null))).toBeNull();
    expect(await enforceKeyTokenLimit(makeRequest("sk-unknown"))).toBeNull();
    expect(await enforceKeyTokenLimit(makeRequest("sk-nolimit"))).toBeNull();
    expect(await enforceKeyTokenLimit(makeRequest("sk-unlim"))).toBeNull();
    expect(await enforceKeyTokenLimit(makeRequest("sk-ok"))).toBeNull();
  });

  it("returns 429 with rate-limit headers for exceeded periodic keys across all auth transports", async () => {
    const futureReset = new Date(Date.now() + 120_000).toISOString();
    fx.keys["sk-full"] = {
      id: "k-full",
      name: "SecretKeyName",
      isActive: true,
      limit: {
        resetPeriod: "daily",
        tokenLimit: 5000,
        tokensUsed: 5200,
        nextResetAt: futureReset,
        isExceeded: true,
        remainingTokens: 0,
      },
    };

    for (const opts of [
      { header: "Authorization" },
      { header: "x-api-key" },
      { header: "x-goog-api-key" },
      { query: true },
    ]) {
      const res = await enforceKeyTokenLimit(makeRequest("sk-full", opts));
      expect(res).not.toBeNull();
      expect(res.status).toBe(429);
      expect(res.headers.get("X-RateLimit-Limit")).toBe("5000");
      expect(res.headers.get("X-RateLimit-Remaining")).toBe("0");
      expect(res.headers.get("X-RateLimit-Reset")).toBe(String(Math.floor(new Date(futureReset).getTime() / 1000)));
      expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

      const body = await res.json();
      expect(body.error.type).toBe("rate_limit_error");
      expect(body.error.code).toBe("rate_limit_exceeded");
      expect(JSON.stringify(body)).not.toContain("sk-full");
      expect(JSON.stringify(body)).not.toContain("SecretKeyName");
    }
  });

  it("returns 429 without reset headers for exceeded lifetime keys and supports geminiFormat", async () => {
    fx.keys["sk-life"] = {
      id: "k-life",
      name: "LifetimeKey",
      isActive: true,
      limit: {
        resetPeriod: "lifetime",
        tokenLimit: 1000,
        tokensUsed: 1000,
        nextResetAt: null,
        isExceeded: true,
        remainingTokens: 0,
      },
    };

    const stdRes = await enforceKeyTokenLimit(makeRequest("sk-life"));
    expect(stdRes.status).toBe(429);
    expect(stdRes.headers.get("X-RateLimit-Limit")).toBe("1000");
    expect(stdRes.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(stdRes.headers.get("X-RateLimit-Reset")).toBeNull();
    expect(stdRes.headers.get("Retry-After")).toBeNull();

    const gemRes = await enforceKeyTokenLimit(makeRequest("sk-life"), { geminiFormat: true });
    expect(gemRes.status).toBe(429);
    expect(gemRes.headers.get("X-RateLimit-Limit")).toBe("1000");
    const gemBody = await gemRes.json();
    expect(gemBody).toEqual({
      error: {
        code: 429,
        message: expect.stringContaining("1000/1000"),
        status: "RESOURCE_EXHAUSTED",
      },
    });
  });
});
