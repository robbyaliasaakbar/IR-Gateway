import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import {
  ACCOUNT_TAG_REGEX,
  normalizeAccountTag,
  validateAccountTagInput,
  deriveUniqueAccountTag,
  splitProviderAccountTag,
  normalizeAllowedModels,
  validateAllowedModelsInput,
  stripThinkingSuffixForAllowlist,
  isModelAllowedOnConnection,
} from "../../src/shared/utils/accountIsolation.js";
import {
  parseModel,
  resolveModelAliasFromMap,
  getModelInfoCore,
} from "../../open-sse/services/model.js";

const originalDataDir = process.env.DATA_DIR;

function writeV4Db(dir, connections = []) {
  fs.mkdirSync(path.join(dir, "db"), { recursive: true });
  const db = new DatabaseSync(path.join(dir, "db", "data.sqlite"));
  db.exec(`CREATE TABLE _meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  db.exec(`INSERT INTO _meta(key, value) VALUES ('schemaVersion', '1'), ('backupSchemaVersion', '4')`);
  db.exec(`
    CREATE TABLE providerConnections (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      authType TEXT NOT NULL,
      name TEXT,
      email TEXT,
      priority INTEGER,
      isActive INTEGER DEFAULT 1,
      data TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    )
  `);
  const ins = db.prepare(`
    INSERT INTO providerConnections(id, provider, authType, name, email, priority, isActive, data, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of connections) {
    ins.run(
      c.id,
      c.provider,
      c.authType || "oauth",
      c.name ?? null,
      c.email ?? null,
      c.priority ?? 1,
      c.isActive === false ? 0 : 1,
      JSON.stringify(c.data || {}),
      c.createdAt || "2026-10-01T00:00:00.000Z",
      c.updatedAt || "2026-10-01T00:00:00.000Z",
    );
  }
  db.close();
}

describe("1. Pure accountIsolation utilities", () => {
  it("normalizes names and emails into valid accountTag slugs", () => {
    expect(normalizeAccountTag("Alice.Bob+work@gmail.com")).toBe("alice-bob-work");
    expect(normalizeAccountTag("  My Account #1!  ")).toBe("my-account-1");
    expect(normalizeAccountTag("---___bad___---")).toBe("bad");
    expect(normalizeAccountTag("---")).toBe("");
    expect(normalizeAccountTag(null)).toBe("");

    const longInput = "a".repeat(46) + "_extra_chars_here";
    const normalized = normalizeAccountTag(longInput);
    expect(normalized.length).toBeLessThanOrEqual(48);
    expect(ACCOUNT_TAG_REGEX.test(normalized)).toBe(true);
  });

  it("validates accountTag strictly", () => {
    expect(validateAccountTagInput(" akun-1_pro ")).toEqual({ ok: true, value: "akun-1_pro" });
    expect(validateAccountTagInput("a").ok).toBe(true);
    expect(validateAccountTagInput("").ok).toBe(false);
    expect(validateAccountTagInput("   ").ok).toBe(false);
    expect(validateAccountTagInput(123).ok).toBe(false);
    expect(validateAccountTagInput("Akun1").ok).toBe(false);
    expect(validateAccountTagInput("-akun1").ok).toBe(false);
    expect(validateAccountTagInput("_akun1").ok).toBe(false);
    expect(validateAccountTagInput("akun 1").ok).toBe(false);
    expect(validateAccountTagInput("akun@1").ok).toBe(false);
    expect(validateAccountTagInput("a/b").ok).toBe(false);
    expect(validateAccountTagInput("a".repeat(49)).ok).toBe(false);
  });

  it("derives unique accountTags per provider and ignores excludeId", () => {
    const existing = [
      { id: "c1", accountTag: "alice" },
      { id: "c2", accountTag: "alice-2" },
    ];
    expect(deriveUniqueAccountTag({ email: "Alice@example.com" }, existing)).toBe("alice-3");
    expect(deriveUniqueAccountTag({ email: "Alice@example.com" }, existing, "c1")).toBe("alice");
    expect(deriveUniqueAccountTag({}, [])).toBe("account");

    const maxBase = "x".repeat(48);
    const derived = deriveUniqueAccountTag(
      { preferredTag: maxBase },
      [{ id: "c1", accountTag: maxBase }],
    );
    expect(derived.length).toBe(48);
    expect(derived.endsWith("-2")).toBe(true);
    expect(ACCOUNT_TAG_REGEX.test(derived)).toBe(true);
  });

  it("splits provider@accountTag safely and catches empty tag edge case", () => {
    expect(splitProviderAccountTag("cx@akun1")).toEqual({
      providerAlias: "cx",
      accountTag: "akun1",
      hasAccountTag: true,
    });
    expect(splitProviderAccountTag("cx@AKUN1")).toEqual({
      providerAlias: "cx",
      accountTag: "akun1",
      hasAccountTag: true,
    });
    expect(splitProviderAccountTag("cx")).toEqual({
      providerAlias: "cx",
      accountTag: null,
      hasAccountTag: false,
    });
    expect(splitProviderAccountTag("@cf")).toEqual({
      providerAlias: "@cf",
      accountTag: null,
      hasAccountTag: false,
    });
    expect(splitProviderAccountTag("cx@")).toEqual({
      providerAlias: "cx",
      accountTag: "",
      hasAccountTag: true,
    });
  });

  it("normalizes and validates allowedModels", () => {
    expect(normalizeAllowedModels([" gpt-5.3-codex ", "gpt-5.3-codex", "", "  ", 42, "o3"])).toEqual([
      "gpt-5.3-codex",
      "o3",
    ]);
    expect(validateAllowedModelsInput([" a ", "a", ""])).toEqual({ ok: true, value: ["a"] });
    expect(validateAllowedModelsInput("gpt-4o").ok).toBe(false);
    expect(validateAllowedModelsInput([123]).ok).toBe(false);
  });

  it("checks model allowlist including thinking suffix and legacy mock compat", () => {
    expect(stripThinkingSuffixForAllowlist("gpt-5.3-codex(high)")).toBe("gpt-5.3-codex");
    expect(stripThinkingSuffixForAllowlist("deepseek-v4(max)")).toBe("deepseek-v4");

    // Legacy in-memory mock (no isolated, no allowedModels)
    expect(isModelAllowedOnConnection({ id: "m1", isActive: true }, "gpt-5.3-codex")).toBe(true);

    // Real connection with empty allowlist
    expect(isModelAllowedOnConnection({ id: "c1", isolated: true, allowedModels: [] }, "gpt-5.3-codex")).toBe(false);

    // Exact and thinking suffix match
    const conn = { id: "c2", isolated: true, allowedModels: ["gpt-5.3-codex"] };
    expect(isModelAllowedOnConnection(conn, "gpt-5.3-codex")).toBe(true);
    expect(isModelAllowedOnConnection(conn, "gpt-5.3-codex(high)")).toBe(true);
    expect(isModelAllowedOnConnection(conn, "gpt-5.4")).toBe(false);
    expect(isModelAllowedOnConnection(conn, "")).toBe(false);

    // Provider-as-model (search/fetch)
    expect(
      isModelAllowedOnConnection(
        { id: "s1", provider: "serper", isolated: true, allowedModels: ["serper"] },
        "websearch:serper",
        { isProviderAsModel: true, providerId: "serper" },
      ),
    ).toBe(true);
    expect(
      isModelAllowedOnConnection(
        { id: "s2", provider: "serper", isolated: true, allowedModels: ["*"] },
        "websearch:serper",
        { isProviderAsModel: true, providerId: "serper" },
      ),
    ).toBe(true);
    expect(
      isModelAllowedOnConnection(
        { id: "s3", provider: "serper", isolated: true, allowedModels: ["tavily"] },
        "websearch:serper",
        { isProviderAsModel: true, providerId: "serper" },
      ),
    ).toBe(false);

    // Fail-closed when isolated is set but allowedModels is invalid
    expect(isModelAllowedOnConnection({ id: "bad", isolated: false }, "gpt-4o")).toBe(false);
  });
});

describe("2. Model parsing with provider@accountTag/model", () => {
  it("parses provider@tag/model, nested slashes like cf@tag/@cf/..., and aliases", async () => {
    expect(parseModel("cx@akun1/gpt-5.3-codex")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      isAlias: false,
      providerAlias: "cx",
      accountTag: "akun1",
    });

    expect(parseModel("cf@akun1/@cf/meta/llama-3.1-8b-instruct")).toEqual({
      provider: "cloudflare-ai",
      model: "@cf/meta/llama-3.1-8b-instruct",
      isAlias: false,
      providerAlias: "cf",
      accountTag: "akun1",
    });

    expect(parseModel("cx@/gpt-5.3-codex")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      isAlias: false,
      providerAlias: "cx",
      accountTag: "",
    });

    // Preserves non-tagged .toEqual compatibility while exposing .accountTag === null
    const plain = parseModel("cx/gpt-5.3-codex");
    expect(plain).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      isAlias: false,
      providerAlias: "cx",
    });
    expect(plain.accountTag).toBeNull();

    // Alias pointing to scoped target
    expect(resolveModelAliasFromMap("fast", { fast: "cx@akun1/gpt-5.3-codex" })).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      accountTag: "akun1",
    });
    expect(await getModelInfoCore("fast", { fast: "cx@akun1/gpt-5.3-codex" })).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      accountTag: "akun1",
    });
    expect(await getModelInfoCore("cx/gpt-5.3-codex", {})).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
    });
  });

  it("handles compatible nodes with @tag and blocks bare claude fallback to isolated connections", async () => {
    vi.resetModules();
    const connections = {
      anthropic: [],
      claude: [{ id: "cl-iso", provider: "claude", isActive: true, isolated: true, allowedModels: ["claude-sonnet-5-5"] }],
    };
    vi.doMock("@/lib/localDb", () => ({
      getModelAliases: async () => ({ myalias: "oct@node1/glm-4" }),
      getComboByName: async () => null,
      getProviderNodes: async ({ type }) =>
        type === "openai-compatible"
          ? [{ id: "openai-compatible-chat-1", type: "openai-compatible", prefix: "oct" }]
          : [],
      getProviderConnections: async ({ provider }) => connections[provider] || [],
    }));

    const { getModelInfo } = await import("../../src/sse/services/model.js");

    expect(await getModelInfo("oct@node1/glm-4")).toEqual({
      provider: "openai-compatible-chat-1",
      model: "glm-4",
      accountTag: "node1",
    });
    expect(await getModelInfo("myalias")).toEqual({
      provider: "openai-compatible-chat-1",
      model: "glm-4",
      accountTag: "node1",
    });
    // anthropic@tag must NEVER redirect to claude
    expect(await getModelInfo("anthropic@akun1/claude-sonnet-5-5")).toEqual({
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      accountTag: "akun1",
    });
    // bare claude-sonnet-5-5 must NOT redirect to isolated claude connection
    expect(await getModelInfo("claude-sonnet-5-5")).toEqual({
      provider: "anthropic",
      model: "claude-sonnet-5-5",
    });

    // When claude has a non-isolated allowing connection, bare claude-* redirects to claude
    connections.claude.push({
      id: "cl-open",
      provider: "claude",
      isActive: true,
      isolated: false,
      allowedModels: ["claude-sonnet-5-5"],
    });
    expect(await getModelInfo("claude-sonnet-5-5")).toEqual({
      provider: "claude",
      model: "claude-sonnet-5-5",
    });

    vi.doUnmock("@/lib/localDb");
    vi.resetModules();
  });
});

describe("3. DB Schema v5 migration, repo defaults, OAuth re-auth, export/import & /api/providers*", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-isolation-db-"));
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

  it("migrates v4 DB to v5: backs up DB and resets all existing connections to isolated:true, allowedModels:[], unique accountTag", async () => {
    writeV4Db(tempDir, [
      {
        id: "cx-1",
        provider: "codex",
        name: "Team Alpha",
        email: "alpha@example.com",
        priority: 1,
        data: { accessToken: "t1", isolated: false, allowedModels: ["gpt-5.3-codex"] },
      },
      {
        id: "cx-2",
        provider: "codex",
        name: "Team Alpha",
        email: "alpha2@example.com",
        priority: 2,
        data: { accessToken: "t2" },
      },
      {
        id: "cl-1",
        provider: "claude",
        name: "Team Alpha",
        email: "claude@example.com",
        priority: 1,
        data: { accessToken: "t3" },
      },
    ]);

    const db = await import("@/lib/db/index.js");
    const { getAdapter } = await import("@/lib/db/driver.js");
    const adapter = await getAdapter();

    const backups = fs.readdirSync(path.join(tempDir, "db", "backups"));
    expect(backups.some((d) => d.startsWith("schema-4-to-5"))).toBe(true);
    expect(adapter.get(`SELECT value FROM _meta WHERE key='schemaVersion'`)?.value).toBe("2");
    expect(adapter.get(`SELECT value FROM _meta WHERE key='backupSchemaVersion'`)?.value).toBe("5");

    const codexConns = await db.getProviderConnections({ provider: "codex" });
    expect(codexConns).toHaveLength(2);
    expect(codexConns[0]).toMatchObject({
      id: "cx-1",
      accountTag: "team-alpha",
      isolated: true,
      allowedModels: [],
    });
    expect(codexConns[1]).toMatchObject({
      id: "cx-2",
      accountTag: "team-alpha-2",
      isolated: true,
      allowedModels: [],
    });

    const claudeConns = await db.getProviderConnections({ provider: "claude" });
    expect(claudeConns[0]).toMatchObject({
      id: "cl-1",
      accountTag: "team-alpha",
      isolated: true,
      allowedModels: [],
    });
  });

  it("defaults new connections to isolated:true, allowedModels:[], unique accountTag, and preserves them on OAuth re-auth", async () => {
    const db = await import("@/lib/db/index.js");

    const c1 = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      name: "Work Account",
      email: "work@example.com",
      accessToken: "old-token",
      providerSpecificData: { chatgptAccountId: "ws-1" },
    });
    expect(c1.accountTag).toBe("work-account");
    expect(c1.isolated).toBe(true);
    expect(c1.allowedModels).toEqual([]);

    const c2 = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      name: "Work Account",
      email: "work2@example.com",
      accessToken: "tok-2",
      providerSpecificData: { chatgptAccountId: "ws-2" },
    });
    expect(c2.accountTag).toBe("work-account-2");
    expect(c2.isolated).toBe(true);
    expect(c2.allowedModels).toEqual([]);

    // User customizes c1
    await db.updateProviderConnection(c1.id, {
      accountTag: "vip-codex",
      isolated: false,
      allowedModels: ["gpt-5.3-codex", "gpt-5.4"],
    });

    // OAuth re-auth updates token for same email + workspace
    const reauthed = await db.createProviderConnection({
      provider: "codex",
      authType: "oauth",
      email: "work@example.com",
      accessToken: "fresh-token",
      providerSpecificData: { chatgptAccountId: "ws-1" },
      testStatus: "active",
    });

    expect(reauthed.id).toBe(c1.id);
    expect(reauthed.accessToken).toBe("fresh-token");
    expect(reauthed.accountTag).toBe("vip-codex");
    expect(reauthed.isolated).toBe(false);
    expect(reauthed.allowedModels).toEqual(["gpt-5.3-codex", "gpt-5.4"]);

    // Export/import roundtrip preserves isolation settings, and legacy backup resets cleanly
    const dump = await db.exportDb();
    await db.importDb(dump);
    expect(await db.getProviderConnectionById(c1.id)).toMatchObject({
      accountTag: "vip-codex",
      isolated: false,
      allowedModels: ["gpt-5.3-codex", "gpt-5.4"],
    });

    const legacyDump = {
      ...dump,
      providerConnections: dump.providerConnections.map(({ accountTag, isolated, allowedModels, ...rest }) => rest),
    };
    await db.importDb(legacyDump);
    expect(await db.getProviderConnectionById(c1.id)).toMatchObject({
      accountTag: "work-account",
      isolated: true,
      allowedModels: [],
    });
  });

  it("enforces validation & per-provider uniqueness on POST /api/providers and PUT /api/providers/[id]", async () => {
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

    const res1 = await providersRoute.POST(new Request("http://localhost/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-1", name: "Key One" }),
    }));
    expect(res1.status).toBe(201);
    const conn1 = (await res1.json()).connection;
    expect(conn1).toMatchObject({
      accountTag: "key-one",
      isolated: true,
      allowedModels: [],
    });

    const res2 = await providersRoute.POST(new Request("http://localhost/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-2", name: "Key Two" }),
    }));
    expect(res2.status).toBe(201);
    const conn2 = (await res2.json()).connection;

    // Different provider can reuse same tag "akun-utama"
    const resOther = await providersRoute.POST(new Request("http://localhost/api/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "anthropic", apiKey: "sk-ant", name: "Claude Key", accountTag: "akun-utama" }),
    }));
    expect(resOther.status).toBe(201);

    // PUT rejects invalid accountTag (400)
    const badTagPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${conn2.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountTag: "Bad Tag!" }),
      }),
      { params: Promise.resolve({ id: conn2.id }) },
    );
    expect(badTagPut.status).toBe(400);

    // PUT rejects non-boolean isolated (400) and non-array allowedModels (400)
    const badIsoPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${conn2.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isolated: "false" }),
      }),
      { params: Promise.resolve({ id: conn2.id }) },
    );
    expect(badIsoPut.status).toBe(400);

    const badModelsPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${conn2.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowedModels: "gpt-4o" }),
      }),
      { params: Promise.resolve({ id: conn2.id }) },
    );
    expect(badModelsPut.status).toBe(400);

    // PUT rejects conflicting accountTag within same provider (409)
    const conflictPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${conn2.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountTag: "key-one" }),
      }),
      { params: Promise.resolve({ id: conn2.id }) },
    );
    expect(conflictPut.status).toBe(409);

    // PUT allows same tag "akun-utama" on openai (used by anthropic, not openai) + updates isolated & allowedModels
    const goodPut = await providerByIdRoute.PUT(
      new Request(`http://localhost/api/providers/${conn2.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountTag: "akun-utama",
          isolated: false,
          allowedModels: [" gpt-4o ", "gpt-4o", "o3-mini"],
        }),
      }),
      { params: Promise.resolve({ id: conn2.id }) },
    );
    expect(goodPut.status).toBe(200);
    expect((await goodPut.json()).connection).toMatchObject({
      accountTag: "akun-utama",
      isolated: false,
      allowedModels: ["gpt-4o", "o3-mini"],
    });
  });
});

describe("4. auth.js strict pinning + keyAccess.js tag differentiation", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/localDb");
    vi.doUnmock("@/lib/network/connectionProxy");
    vi.doUnmock("@/lib/db/repos/combosRepo.js");
    vi.doUnmock("@/lib/db/repos/apiKeysRepo.js");
    vi.doUnmock("@/sse/utils/logger.js");
    vi.resetModules();
  });

  it("enforces isolated flag, allowlist, thinking suffix, and strictPin anti-leak in getProviderCredentials", async () => {
    vi.resetModules();
    const fx = {
      connections: [
        {
          id: "c1",
          provider: "codex",
          name: "Akun 1",
          accountTag: "akun1",
          isActive: true,
          isolated: true,
          allowedModels: ["gpt-5.3-codex"],
          accessToken: "tok-1",
        },
        {
          id: "c2",
          provider: "codex",
          name: "Akun 2",
          accountTag: "akun2",
          isActive: true,
          isolated: false,
          allowedModels: ["gpt-5.4"],
          accessToken: "tok-2",
        },
      ],
    };

    vi.doMock("@/lib/localDb", () => ({
      getProviderConnections: async ({ provider }) => fx.connections.filter((c) => c.provider === provider),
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

    // Pool call for gpt-5.3-codex: c1 is isolated, c2 doesn't allow gpt-5.3-codex => null
    expect(await getProviderCredentials("codex", null, "gpt-5.3-codex")).toBeNull();

    // Even if c1 is locked, pool call must return null (not leak c1's lock)
    fx.connections[0].modelLock_gpt_5_3 = undefined;
    fx.connections[0]["modelLock_gpt-5.3-codex"] = "2099-01-01T00:00:00.000Z";
    expect(await getProviderCredentials("codex", null, "gpt-5.3-codex")).toBeNull();
    delete fx.connections[0]["modelLock_gpt-5.3-codex"];

    // Pinned call to akun1 works for gpt-5.3-codex and gpt-5.3-codex(high) even though isolated: true
    expect(
      await getProviderCredentials("codex", null, "gpt-5.3-codex", { accountTag: "akun1", strictPin: true }),
    ).toMatchObject({ connectionId: "c1", accessToken: "tok-1", accountTag: "akun1" });
    expect(
      await getProviderCredentials("codex", null, "gpt-5.3-codex(high)", { accountTag: "akun1", strictPin: true }),
    ).toMatchObject({ connectionId: "c1", accessToken: "tok-1" });

    // Pinned call to akun1 for gpt-5.4 returns accountModelNotAllowed (never falls back to akun2!)
    expect(
      await getProviderCredentials("codex", null, "gpt-5.4", { accountTag: "akun1", strictPin: true }),
    ).toMatchObject({ accountModelNotAllowed: true, connectionId: "c1", accountTag: "akun1" });

    // Pinned call to locked akun1 returns allRateLimited (never falls back to akun2!)
    fx.connections[0]["modelLock_gpt-5.3-codex"] = "2099-01-01T00:00:00.000Z";
    fx.connections[1].allowedModels.push("gpt-5.3-codex");
    expect(
      await getProviderCredentials("codex", null, "gpt-5.3-codex", { accountTag: "akun1", strictPin: true }),
    ).toMatchObject({ allRateLimited: true });

    // Empty or unknown accountTag returns null (no fallback)
    expect(
      await getProviderCredentials("codex", null, "gpt-5.3-codex", { accountTag: "", strictPin: true }),
    ).toBeNull();
    expect(
      await getProviderCredentials("codex", null, "gpt-5.3-codex", { accountTag: "missing", strictPin: true }),
    ).toBeNull();

    // Pool call for gpt-5.4 picks c2 (non-isolated & allowed)
    expect(await getProviderCredentials("codex", null, "gpt-5.4")).toMatchObject({
      connectionId: "c2",
      accessToken: "tok-2",
    });
  });

  it("keyAccess differentiates tagged vs untagged targets across chat and search/fetch", async () => {
    vi.resetModules();
    const fx = {
      combos: [{ id: "cmb1", name: "PinnedCombo", models: ["cx@akun1/gpt-5.3-codex"] }],
      aliases: { "pinned-alias": "cx@akun1/gpt-5.3-codex" },
      keys: {
        "sk-pin": {
          id: "k1",
          name: "pin",
          isActive: true,
          access: { restricted: true, allow: ["cx@akun1/gpt-5.3-codex", "serper@akun1"] },
        },
        "sk-pool": {
          id: "k2",
          name: "pool",
          isActive: true,
          access: { restricted: true, allow: ["cx/gpt-5.3-codex", "serper"] },
        },
      },
    };

    vi.doMock("@/lib/localDb", () => ({
      getModelAliases: async () => fx.aliases,
      getComboByName: async (name) => fx.combos.find((c) => c.name === name) || null,
      getProviderNodes: async () => [],
      getProviderConnections: async () => [],
    }));
    vi.doMock("@/lib/db/repos/combosRepo.js", () => ({ getCombos: async () => fx.combos }));
    vi.doMock("@/lib/db/repos/apiKeysRepo.js", () => ({ getApiKeyByKey: async (k) => fx.keys[k] || null }));
    vi.doMock("@/sse/utils/logger.js", () => ({ warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() }));

    const keyAccess = await import("../../src/sse/services/keyAccess.js");
    const reqFor = (k) => new Request("http://localhost/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${k}` },
    });

    const ctxPin = await keyAccess.getKeyAccessContext(reqFor("sk-pin"));
    const ctxPool = await keyAccess.getKeyAccessContext(reqFor("sk-pool"));

    // Chat / model access
    expect(await keyAccess.enforceKeyAccess(ctxPin, "cx@akun1/gpt-5.3-codex")).toBeNull();
    expect(await keyAccess.enforceKeyAccess(ctxPin, "codex@AKUN1/gpt-5.3-codex")).toBeNull();
    expect(await keyAccess.enforceKeyAccess(ctxPin, "pinned-alias")).toBeNull();
    expect((await keyAccess.enforceKeyAccess(ctxPin, "cx@akun2/gpt-5.3-codex")).status).toBe(403);
    expect((await keyAccess.enforceKeyAccess(ctxPin, "cx/gpt-5.3-codex")).status).toBe(403);

    expect(await keyAccess.enforceKeyAccess(ctxPool, "cx/gpt-5.3-codex")).toBeNull();
    expect((await keyAccess.enforceKeyAccess(ctxPool, "cx@akun1/gpt-5.3-codex")).status).toBe(403);

    // Search / fetch provider-as-model access
    expect(await keyAccess.enforceKeyAccessProvider(ctxPin, "serper@akun1", null)).toBeNull();
    expect(await keyAccess.enforceKeyAccessProvider(ctxPin, "serper@AKUN1", null)).toBeNull();
    expect((await keyAccess.enforceKeyAccessProvider(ctxPin, "serper@akun2", null)).status).toBe(403);
    expect((await keyAccess.enforceKeyAccessProvider(ctxPin, "serper", null)).status).toBe(403);

    expect(await keyAccess.enforceKeyAccessProvider(ctxPool, "serper", null)).toBeNull();
    expect((await keyAccess.enforceKeyAccessProvider(ctxPool, "serper@akun1", null)).status).toBe(403);
  });
});
