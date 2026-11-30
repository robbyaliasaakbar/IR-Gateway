import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseTOML, stringifyTOML } from "confbox";

const mocks = vi.hoisted(() => ({
  createProxyPool: vi.fn(),
  createProviderConnection: vi.fn(),
  getProviderConnections: vi.fn(),
  updateProviderConnection: vi.fn(),
  getProviderNodeById: vi.fn(),
}));

vi.mock("next/server", () => ({
  NextResponse: {
    json: (body, init = {}) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "content-type": "application/json" },
      }),
  },
}));

vi.mock("@/models", () => ({
  createProxyPool: mocks.createProxyPool,
  createProviderConnection: mocks.createProviderConnection,
  getProviderConnections: mocks.getProviderConnections,
  updateProviderConnection: mocks.updateProviderConnection,
  getProviderNodeById: mocks.getProviderNodeById,
}));

vi.mock("@/dashboardGuard", () => ({
  isLocalRequest: (request) => {
    try {
      const host = new URL(request.url).hostname;
      return host === "127.0.0.1" || host === "localhost";
    } catch {
      return false;
    }
  },
}));

const { GET: getSuggestedModels } = await import("../../src/app/api/providers/suggested-models/route.js");
const { POST: deployCloudflare } = await import("../../src/app/api/proxy-pools/cloudflare-deploy/route.js");
const { POST: deployVercel } = await import("../../src/app/api/proxy-pools/vercel-deploy/route.js");
const { POST: gitlabPatAuth } = await import("../../src/app/api/oauth/gitlab/pat/route.js");
const { POST: mimoApiKeyAuth } = await import("../../src/app/api/oauth/xiaomi-mimo/api-key/route.js");
const { POST: validateProvider } = await import("../../src/app/api/providers/validate/route.js");
const {
  parseSttBlock,
  upsertAuxRole,
  removeAuxRole,
  parseAuxRoles,
  buildAuxRoleBlock,
} = await import("../../src/app/api/cli-tools/hermes-settings/hermesYaml.js");

const originalFetch = global.fetch;

beforeEach(() => {
  vi.clearAllMocks();
  global.fetch = vi.fn();
  mocks.getProviderConnections.mockResolvedValue([]);
});

afterEach(() => {
  global.fetch = originalFetch;
});

describe("SSRF & URL/Path Hardening v2", () => {
  it("suggested-models rejects arbitrary/SSRF URLs without calling fetch", async () => {
    for (const badUrl of [
      "http://127.0.0.1:10128/api/keys",
      "http://169.254.169.254/latest/meta-data",
      "https://evil.example.com/models.json",
    ]) {
      const req = new Request(
        `https://gateway.aisyahbot.tech/api/providers/suggested-models?url=${encodeURIComponent(badUrl)}&type=openai`
      );
      const res = await getSuggestedModels(req);
      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    }
  });

  it("suggested-models allows known registry modelsFetcher URLs", async () => {
    global.fetch.mockResolvedValueOnce(
      Response.json({ data: [{ id: "m1", pricing: { prompt: "0", completion: "0" }, context_length: 256000 }] })
    );
    const req = new Request(
      `https://gateway.aisyahbot.tech/api/providers/suggested-models?url=${encodeURIComponent("https://openrouter.ai/api/v1/models")}&type=openrouter-free`
    );
    const res = await getSuggestedModels(req);
    expect(res.status).toBe(200);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/models");
  });

  it("cloudflare-deploy rejects path traversal or query injection in accountId / projectName", async () => {
    const req = new Request("https://gateway.aisyahbot.tech/api/proxy-pools/cloudflare-deploy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        accountId: "../../zones/abc",
        apiToken: "cf-tok",
        projectName: "ok-name",
      }),
    });
    const res = await deployCloudflare(req);
    expect(res.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("vercel-deploy rejects path traversal in projectName", async () => {
    const req = new Request("https://gateway.aisyahbot.tech/api/proxy-pools/vercel-deploy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        vercelToken: "v-tok",
        projectName: "../secrets",
      }),
    });
    const res = await deployVercel(req);
    expect(res.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("gitlab/pat blocks internal/loopback baseUrl on remote requests", async () => {
    for (const baseUrl of ["http://127.0.0.1:10128", "http://169.254.169.254", "file:///etc/passwd"]) {
      const req = new Request("https://gateway.aisyahbot.tech/api/oauth/gitlab/pat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: "glpat-test", baseUrl }),
      });
      const res = await gitlabPatAuth(req);
      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    }
  });

  it("xiaomi-mimo/api-key blocks internal/http baseUrl on remote requests", async () => {
    for (const baseUrl of ["http://127.0.0.1:10128", "https://169.254.169.254/v1"]) {
      const req = new Request("https://gateway.aisyahbot.tech/api/oauth/xiaomi-mimo/api-key", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: "sk-test-123", baseUrl }),
      });
      const res = await mimoApiKeyAuth(req);
      expect(res.status).toBe(400);
      expect(global.fetch).not.toHaveBeenCalled();
    }
  });

  it("providers/validate rejects invalid cloudflare accountId and internal azureEndpoint", async () => {
    const cfReq = new Request("https://gateway.aisyahbot.tech/api/providers/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "cloudflare-ai",
        apiKey: "cf-key",
        providerSpecificData: { accountId: "../bad/id" },
      }),
    });
    const cfRes = await validateProvider(cfReq);
    expect(await cfRes.json()).toEqual({ valid: false, error: "Invalid Account ID" });
    expect(global.fetch).not.toHaveBeenCalled();

    const azReq = new Request("https://gateway.aisyahbot.tech/api/providers/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: "azure",
        apiKey: "az-key",
        providerSpecificData: { azureEndpoint: "http://169.254.169.254/latest" },
      }),
    });
    const azRes = await validateProvider(azReq);
    expect(await azRes.json()).toEqual({ valid: false, error: "Invalid Azure endpoint URL" });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("Hermes YAML linear-time & regex-injection immunity", () => {
  it("handles huge tab-heavy stt payloads in linear time without backtracking", () => {
    const evil = `stt:\n${"\t".repeat(50000)}`;
    const t0 = Date.now();
    const parsed = parseSttBlock(evil);
    const elapsed = Date.now() - t0;
    expect(parsed).toMatchObject({ provider: null, model: null });
    expect(elapsed).toBeLessThan(100);
  });

  it("treats regex metacharacters in auxiliary role names safely without throwing", () => {
    const yaml = upsertAuxRole("", "vision", buildAuxRoleBlock("vision", "m", "http://127.0.0.1:10128/v1"));
    expect(() => removeAuxRole(yaml, ".*")).not.toThrow();
    expect(() => removeAuxRole(yaml, "foo[bar")).not.toThrow();
    expect(Object.keys(parseAuxRoles(removeAuxRole(yaml, ".*")))).toEqual(["vision"]);
  });
});

describe("TOML prototype pollution & defineProperty serialization", () => {
  it("confbox stringifyTOML serializes Object.defineProperty nested sections cleanly", () => {
    const root = parseTOML('model = "old"\n');
    const sec = Object.create(null);
    Object.defineProperty(sec, "name", {
      value: "IR-Gateway",
      enumerable: true,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(root, "model_providers", {
      value: Object.create(null),
      enumerable: true,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(root.model_providers, "9router", {
      value: sec,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const toml = stringifyTOML(root);
    expect(toml).toContain('name = "IR-Gateway"');
    expect(({}).polluted).toBeUndefined();
  });
});
