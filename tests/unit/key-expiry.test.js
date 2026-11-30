// Per-API-key expiration (expiresAt): pure helpers, SQLite v3->v4 migration,
// repository CRUD, resetApiKeyUsage preservation, validateApiKey, export/import,
// /api/keys routes, pingModelByKind key selection, and 401 gate across all 11 inference handlers.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const originalDataDir = process.env.DATA_DIR;

function writeV3Db(dir) {
  fs.mkdirSync(path.join(dir, "db"), { recursive: true });
  const db = new DatabaseSync(path.join(dir, "db", "data.sqlite"));
  db.exec(`CREATE TABLE _meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  db.exec(`INSERT INTO _meta(key, value) VALUES ('schemaVersion', '1'), ('backupSchemaVersion', '3')`);
  db.exec(`
    CREATE TABLE apiKeys (
      id TEXT PRIMARY KEY,
      key TEXT UNIQUE NOT NULL,
      name TEXT,
      machineId TEXT,
      isActive INTEGER DEFAULT 1,
      createdAt TEXT NOT NULL,
      accessRestricted INTEGER DEFAULT 0,
      accessAllow TEXT,
      tokenLimit INTEGER DEFAULT NULL,
      resetPeriod TEXT DEFAULT 'unlimited',
      tokensUsed INTEGER DEFAULT 0,
      periodStart TEXT DEFAULT NULL,
      lastResetAt TEXT DEFAULT NULL
    )
  `);
  const ins = db.prepare(`
    INSERT INTO apiKeys(id, key, name, machineId, isActive, createdAt, accessRestricted, accessAllow, tokenLimit, resetPeriod, tokensUsed, periodStart, lastResetAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  ins.run("k-v3-active", "sk-v3-active", "Legacy V3 Active", "m", 1, "2026-10-01T00:00:00.000Z", 0, "[]", 5000, "daily", 120, "2026-10-01T00:00:00.000Z", null);
  ins.run("k-v3-paused", "sk-v3-paused", "Legacy V3 Paused", "m", 0, "2026-10-02T00:00:00.000Z", 0, "[]", null, "unlimited", 0, null, null);
  db.close();
}

async function bootDb() {
  delete global._dbAdapter;
  vi.resetModules();
  const db = await import("@/lib/db/index.js");
  const { getAdapter } = await import("@/lib/db/driver.js");
  return { db, adapter: await getAdapter() };
}

describe("1. Pure helpers & constants for key expiration", () => {
  it("exports KEY_EXPIRATION_PRESET_DAYS as frozen [7, 14, 28] and safe keyExpiredMessage", async () => {
    const constants = await import("../../src/shared/constants/keyLimit.js");
    expect(constants.KEY_EXPIRATION_PRESET_DAYS).toEqual([7, 14, 28]);
    expect(Object.isFrozen(constants.KEY_EXPIRATION_PRESET_DAYS)).toBe(true);

    expect(constants.keyExpiredMessage("2026-11-30T00:00:00.000Z")).toBe(
      "API key expired at 2026-11-30T00:00:00.000Z."
    );
    expect(constants.keyExpiredMessage(null)).toBe("API key expired.");
    expect(constants.keyExpiredMessage(undefined)).toBe("API key expired.");
    expect(constants.keyExpiredMessage("")).toBe("API key expired.");

    const msg = constants.keyExpiredMessage("2026-11-30T00:00:00.000Z");
    expect(msg).not.toContain("sk-");
  });

  it("normalizeExpiresAt normalizes valid date strings to ISO UTC and turns empty/invalid into null", async () => {
    const { normalizeExpiresAt } = await import("../../src/shared/utils/keyLimit.js");

    expect(normalizeExpiresAt(null)).toBeNull();
    expect(normalizeExpiresAt(undefined)).toBeNull();
    expect(normalizeExpiresAt("")).toBeNull();
    expect(normalizeExpiresAt("   ")).toBeNull();
    expect(normalizeExpiresAt("not-a-date")).toBeNull();
    expect(normalizeExpiresAt(123456789)).toBeNull();
    expect(normalizeExpiresAt({})).toBeNull();
    expect(normalizeExpiresAt("2026-12-01T10:00:00+07:00")).toBe("2026-12-01T03:00:00.000Z");
    expect(normalizeExpiresAt("2026-12-01T03:00:00.000Z")).toBe("2026-12-01T03:00:00.000Z");
  });

  it("isApiKeyExpired checks boundary now >= expiresAt and ignores null/invalid", async () => {
    const { isApiKeyExpired } = await import("../../src/shared/utils/keyLimit.js");
    const now = new Date("2026-11-30T12:00:00.000Z");

    expect(isApiKeyExpired(null, now)).toBe(false);
    expect(isApiKeyExpired(undefined, now)).toBe(false);
    expect(isApiKeyExpired("", now)).toBe(false);
    expect(isApiKeyExpired("invalid", now)).toBe(false);
    expect(isApiKeyExpired(12345, now)).toBe(false);

    expect(isApiKeyExpired("2026-11-30T12:00:00.001Z", now)).toBe(false);
    expect(isApiKeyExpired("2026-11-30T12:00:00.000Z", now)).toBe(true);
    expect(isApiKeyExpired("2026-11-30T11:59:59.999Z", now)).toBe(true);
    expect(isApiKeyExpired("2026-11-30T18:59:59.000+07:00", now)).toBe(true);
    expect(isApiKeyExpired("2026-11-30T19:00:01.000+07:00", now)).toBe(false);
  });

  it("validateKeyExpiresAtInput handles null, malformed types, invalid dates, and allowPast true/false", async () => {
    const { validateKeyExpiresAtInput } = await import("../../src/shared/utils/keyLimit.js");
    const now = new Date("2026-11-30T12:00:00.000Z");

    expect(validateKeyExpiresAtInput(null, { now })).toEqual({ ok: true, value: null });
    expect(validateKeyExpiresAtInput(undefined, { now })).toEqual({
      ok: false,
      error: "expiresAt must be an ISO date string or null",
    });
    expect(validateKeyExpiresAtInput("", { now })).toEqual({
      ok: false,
      error: "expiresAt must be an ISO date string or null",
    });
    expect(validateKeyExpiresAtInput("   ", { now })).toEqual({
      ok: false,
      error: "expiresAt must be an ISO date string or null",
    });
    expect(validateKeyExpiresAtInput(123456, { now })).toEqual({
      ok: false,
      error: "expiresAt must be an ISO date string or null",
    });
    expect(validateKeyExpiresAtInput("not-a-valid-date", { now })).toEqual({
      ok: false,
      error: "expiresAt must be a valid date string or null",
    });

    // Equal or past rejected when allowPast=false (default)
    expect(validateKeyExpiresAtInput("2026-11-30T12:00:00.000Z", { now })).toEqual({
      ok: false,
      error: "expiresAt must be in the future",
    });
    expect(validateKeyExpiresAtInput("2026-11-30T11:00:00.000Z", { now })).toEqual({
      ok: false,
      error: "expiresAt must be in the future",
    });

    // Past accepted when allowPast=true
    expect(validateKeyExpiresAtInput("2026-11-30T11:00:00+02:00", { allowPast: true, now })).toEqual({
      ok: true,
      value: "2026-11-30T09:00:00.000Z",
    });

    // Future accepted and normalized to UTC ISO
    expect(validateKeyExpiresAtInput("2026-12-07T19:00:00+07:00", { now })).toEqual({
      ok: true,
      value: "2026-12-07T12:00:00.000Z",
    });
  });

  it("keeps computeKeyLimitStatus output shape untouched", async () => {
    const { computeKeyLimitStatus } = await import("../../src/shared/utils/keyLimit.js");
    const status = computeKeyLimitStatus({ expiresAt: "2020-01-01T00:00:00.000Z" });
    expect(Object.keys(status).sort()).toEqual([
      "isExceeded",
      "lastResetAt",
      "nextResetAt",
      "periodStart",
      "remainingTokens",
      "resetPeriod",
      "tokenLimit",
      "tokensUsed",
    ]);
  });
});

describe("2-4. Real SQLite DB, v3->v4 migration, repo CRUD, reset, validateApiKey, export/import, and /api/keys routes", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-key-expiry-db-"));
    process.env.DATA_DIR = tempDir;
  });

  afterEach(() => {
    try { global._dbAdapter?.instance?.close?.(); } catch {}
    delete global._dbAdapter;
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
  });

  it("migrates v3 DB to v4: adds expiresAt column, takes schema-3-to-4 backup, and reads legacy keys as never-expiring", async () => {
    writeV3Db(tempDir);
    const { db, adapter } = await bootDb();

    const cols = adapter.all(`PRAGMA table_info(apiKeys)`).map((c) => c.name);
    expect(cols).toContain("expiresAt");

    const { SCHEMA_VERSION } = await import("@/lib/db/schema.js");
    const metaRow = adapter.get(`SELECT value FROM _meta WHERE key = 'backupSchemaVersion'`);
    expect(metaRow?.value).toBe(String(SCHEMA_VERSION));

    const backups = fs.readdirSync(path.join(tempDir, "db", "backups"));
    expect(backups.some((d) => d.startsWith("schema-3-to-"))).toBe(true);

    const kActive = await db.getApiKeyById("k-v3-active");
    expect(kActive.expiresAt).toBeNull();
    expect(kActive.isExpired).toBe(false);
    expect(await db.validateApiKey("sk-v3-active")).toBe(true);
    expect(await db.validateApiKey("sk-v3-paused")).toBe(false);
  });

  it("createApiKey, updateApiKey, resetApiKeyUsage, and validateApiKey enforce expiration rules cleanly", async () => {
    const { db } = await bootDb();
    const future7d = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const future14d = new Date(Date.now() + 14 * 86_400_000).toISOString();
    const pastIso = "2020-01-01T00:00:00.000Z";

    // Default never expires
    const defaultKey = await db.createApiKey("default-never", "machine-1");
    expect(defaultKey.expiresAt).toBeNull();
    expect(defaultKey.isExpired).toBe(false);
    expect(await db.validateApiKey(defaultKey.key)).toBe(true);

    // Rejects past or invalid expiresAt unless allowPast=true
    await expect(
      db.createApiKey("bad-past", "machine-1", { expiresAt: pastIso })
    ).rejects.toThrow(/future/i);
    await expect(
      db.createApiKey("bad-fmt", "machine-1", { expiresAt: "invalid-date" })
    ).rejects.toThrow(/valid date/i);

    // Works alongside all limit modes (unlimited, daily, lifetime, etc.)
    const unlimExp = await db.createApiKey("unlim-exp", "machine-1", {
      limit: { resetPeriod: "unlimited", tokenLimit: null },
      expiresAt: future7d,
    });
    expect(unlimExp.expiresAt).toBe(future7d);
    expect(unlimExp.isExpired).toBe(false);
    expect(unlimExp.limit.resetPeriod).toBe("unlimited");
    expect(await db.validateApiKey(unlimExp.key)).toBe(true);

    const dailyExp = await db.createApiKey("daily-exp", "machine-1", {
      limit: { resetPeriod: "daily", tokenLimit: 1000 },
      expiresAt: future7d,
    });
    expect(dailyExp.expiresAt).toBe(future7d);
    expect(dailyExp.isExpired).toBe(false);

    // Paused active key with future expiresAt returns false on validateApiKey
    await db.updateApiKey(dailyExp.id, { isActive: false });
    expect(await db.validateApiKey(dailyExp.key)).toBe(false);
    await db.updateApiKey(dailyExp.id, { isActive: true });
    expect(await db.validateApiKey(dailyExp.key)).toBe(true);

    // Expired active key returns false on validateApiKey
    const expiredKey = await db.createApiKey("already-expired", "machine-1", {
      limit: { resetPeriod: "daily", tokenLimit: 1000 },
      expiresAt: pastIso,
      allowPast: true,
    });
    expect(expiredKey.expiresAt).toBe(pastIso);
    expect(expiredKey.isExpired).toBe(true);
    expect(await db.validateApiKey(expiredKey.key)).toBe(false);

    // Simulate usage on expiredKey, then resetApiKeyUsage:
    // MUST zero out tokensUsed, MUST NOT change expiresAt or isExpired!
    await db.saveRequestUsage({
      provider: "openai",
      model: "gpt-4o",
      apiKey: expiredKey.key,
      tokens: { prompt_tokens: 400, completion_tokens: 100 },
      status: "ok",
    });
    expect((await db.getApiKeyById(expiredKey.id)).limit.tokensUsed).toBe(500);

    const afterReset = await db.resetApiKeyUsage(expiredKey.id);
    expect(afterReset.limit.tokensUsed).toBe(0);
    expect(afterReset.limit.lastResetAt).toBeTruthy();
    expect(afterReset.expiresAt).toBe(pastIso);
    expect(afterReset.isExpired).toBe(true);
    expect(await db.validateApiKey(expiredKey.key)).toBe(false);

    // Updating unrelated fields on an already-expired key works both when expiresAt is omitted
    // and when the unchanged expired expiresAt is sent back
    const pausedExpired = await db.updateApiKey(expiredKey.id, { isActive: false });
    expect(pausedExpired.isActive).toBe(false);
    expect(pausedExpired.expiresAt).toBe(pastIso);

    const resumedUnchangedExp = await db.updateApiKey(expiredKey.id, {
      isActive: true,
      expiresAt: pastIso,
    });
    expect(resumedUnchangedExp.isActive).toBe(true);
    expect(resumedUnchangedExp.expiresAt).toBe(pastIso);
    expect(resumedUnchangedExp.isExpired).toBe(true);

    // Rejects changing expiresAt to a DIFFERENT past date without allowPast
    await expect(
      db.updateApiKey(expiredKey.id, { expiresAt: "2021-01-01T00:00:00.000Z" })
    ).rejects.toThrow(/future/i);

    // Extending expired key to future makes it valid again
    const extended = await db.updateApiKey(expiredKey.id, { expiresAt: future14d });
    expect(extended.expiresAt).toBe(future14d);
    expect(extended.isExpired).toBe(false);
    expect(await db.validateApiKey(expiredKey.key)).toBe(true);

    // Clearing expiresAt back to null works
    const cleared = await db.updateApiKey(expiredKey.id, { expiresAt: null });
    expect(cleared.expiresAt).toBeNull();
    expect(cleared.isExpired).toBe(false);
    expect(await db.validateApiKey(expiredKey.key)).toBe(true);
  });

  it("exportDb / importDb round-trips expiresAt (including past dates), supports legacy backups without expiresAt, and rolls back on malformed expiresAt", async () => {
    const { db } = await bootDb();
    const future28d = new Date(Date.now() + 28 * 86_400_000).toISOString();
    const pastIso = "2022-05-01T00:00:00.000Z";

    const kFuture = await db.createApiKey("k-future", "m", { expiresAt: future28d });
    const kPast = await db.createApiKey("k-past", "m", { expiresAt: pastIso, allowPast: true });
    const kNever = await db.createApiKey("k-never", "m");

    const dump = await db.exportDb();
    expect(dump.apiKeys.find((k) => k.id === kFuture.id).expiresAt).toBe(future28d);
    expect(dump.apiKeys.find((k) => k.id === kPast.id).expiresAt).toBe(pastIso);
    expect(dump.apiKeys.find((k) => k.id === kNever.id).expiresAt).toBeNull();

    // Roundtrip restore preserves future, past (expired), and null
    await db.importDb(dump);
    expect((await db.getApiKeyById(kFuture.id))).toMatchObject({ expiresAt: future28d, isExpired: false });
    expect((await db.getApiKeyById(kPast.id))).toMatchObject({ expiresAt: pastIso, isExpired: true });
    expect((await db.getApiKeyById(kNever.id))).toMatchObject({ expiresAt: null, isExpired: false });

    // Legacy backup omitting expiresAt restores as null / never expired
    const legacyDump = {
      ...dump,
      apiKeys: dump.apiKeys.map(({ expiresAt, ...rest }) => rest),
    };
    await db.importDb(legacyDump);
    expect((await db.getApiKeyById(kFuture.id))).toMatchObject({ expiresAt: null, isExpired: false });
    expect((await db.getApiKeyById(kPast.id))).toMatchObject({ expiresAt: null, isExpired: false });

    // Restore valid dump, then verify malformed expiresAt throws and rolls back transaction
    await db.importDb(dump);
    const badDump = {
      ...dump,
      apiKeys: dump.apiKeys.map((k) => (k.id === kFuture.id ? { ...k, expiresAt: "not-a-date" } : k)),
    };
    await expect(db.importDb(badDump)).rejects.toThrow(/expiresAt/);
    expect((await db.getApiKeyById(kFuture.id)).expiresAt).toBe(future28d);
    expect((await db.getApiKeys())).toHaveLength(3);
  });

  it("POST /api/keys, GET /api/keys, PUT /api/keys/[id], and POST /api/keys/[id]/reset handle expiresAt end-to-end", async () => {
    const { db } = await bootDb();
    const keysRoute = await import("../../src/app/api/keys/route.js");
    const keyByIdRoute = await import("../../src/app/api/keys/[id]/route.js");
    const resetRoute = await import("../../src/app/api/keys/[id]/reset/route.js");

    const future7d = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const future28d = new Date(Date.now() + 28 * 86_400_000).toISOString();
    const pastIso = "2020-01-01T00:00:00.000Z";

    // Rejects past or invalid expiresAt on POST
    const pastPost = await keysRoute.POST(new Request("http://localhost/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "past", expiresAt: pastIso }),
    }));
    expect(pastPost.status).toBe(400);

    const invalidPost = await keysRoute.POST(new Request("http://localhost/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "bad", expiresAt: "bad-date" }),
    }));
    expect(invalidPost.status).toBe(400);

    // POST without expiresAt defaults to null / isExpired: false
    const defaultPost = await keysRoute.POST(new Request("http://localhost/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "never-expires" }),
    }));
    expect(defaultPost.status).toBe(201);
    const defaultJson = await defaultPost.json();
    expect(defaultJson.expiresAt).toBeNull();
    expect(defaultJson.isExpired).toBe(false);

    // POST with future expiresAt + limit
    const expPost = await keysRoute.POST(new Request("http://localhost/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "exp-7d",
        limit: { resetPeriod: "daily", tokenLimit: 1000 },
        expiresAt: future7d,
      }),
    }));
    expect(expPost.status).toBe(201);
    const expJson = await expPost.json();
    expect(expJson.expiresAt).toBe(future7d);
    expect(expJson.isExpired).toBe(false);
    expect(expJson.limit.resetPeriod).toBe("daily");

    // GET /api/keys returns expiresAt and isExpired on every key
    const listRes = await keysRoute.GET();
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.keys).toHaveLength(2);
    expect(listJson.keys.find((k) => k.id === expJson.id)).toMatchObject({
      expiresAt: future7d,
      isExpired: false,
    });

    // PUT validates malformed and new past expiresAt
    const badPutFmt = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${expJson.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresAt: 12345 }),
      }),
      { params: Promise.resolve({ id: expJson.id }) }
    );
    expect(badPutFmt.status).toBe(400);

    const badPutPast = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${expJson.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresAt: pastIso }),
      }),
      { params: Promise.resolve({ id: expJson.id }) }
    );
    expect(badPutPast.status).toBe(400);

    // PUT extends expiration
    const extendPut = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${expJson.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresAt: future28d }),
      }),
      { params: Promise.resolve({ id: expJson.id }) }
    );
    expect(extendPut.status).toBe(200);
    expect((await extendPut.json()).key).toMatchObject({
      expiresAt: future28d,
      isExpired: false,
    });

    // Force expJson key into expired state via repo allowPast, then verify:
    // 1. PUT with unchanged expiresAt & isActive=false succeeds (doesn't block saving other edits)
    // 2. POST /api/keys/[id]/reset resets tokensUsed to 0 WITHOUT clearing or changing expiresAt
    await db.updateApiKey(expJson.id, { expiresAt: pastIso, allowPast: true });
    await db.saveRequestUsage({
      provider: "openai",
      model: "gpt-4o",
      apiKey: expJson.key,
      tokens: { prompt_tokens: 700, completion_tokens: 300 },
      status: "ok",
    });

    const editWhileExpired = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${expJson.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: false, expiresAt: pastIso }),
      }),
      { params: Promise.resolve({ id: expJson.id }) }
    );
    expect(editWhileExpired.status).toBe(200);
    expect((await editWhileExpired.json()).key).toMatchObject({
      isActive: false,
      expiresAt: pastIso,
      isExpired: true,
    });

    const resetRes = await resetRoute.POST(
      new Request(`http://localhost/api/keys/${expJson.id}/reset`, { method: "POST" }),
      { params: Promise.resolve({ id: expJson.id }) }
    );
    expect(resetRes.status).toBe(200);
    const resetJson = await resetRes.json();
    expect(resetJson.key.limit.tokensUsed).toBe(0);
    expect(resetJson.key.expiresAt).toBe(pastIso);
    expect(resetJson.key.isExpired).toBe(true);

    // PUT clears expiration with expiresAt: null
    const clearPut = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${expJson.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresAt: null }),
      }),
      { params: Promise.resolve({ id: expJson.id }) }
    );
    expect(clearPut.status).toBe(200);
    expect((await clearPut.json()).key).toMatchObject({
      expiresAt: null,
      isExpired: false,
    });
  });
});

describe("5. Gate & all 11 inference handlers + pingModelByKind reject expired keys with 401 before credential lookup", () => {
  const fx = {
    combos: [{ id: "c1", name: "Main", models: ["openai/model-a"] }],
    keys: {},
  };
  const mocks = {
    getProviderCredentials: vi.fn(),
    handleChatCore: vi.fn(),
  };

  let enforceKeyTokenLimit;
  let handlers;
  let pingModelByKind;
  let fetchStub;

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();

    const pastIso = "2020-01-01T00:00:00.000Z";
    const futureIso = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const futureReset = new Date(Date.now() + 300_000).toISOString();

    fx.keys = {
      "sk-expired-unlim": {
        id: "k-exp-unlim",
        key: "sk-expired-unlim",
        name: "SecretExpiredUnlimited",
        isActive: true,
        expiresAt: pastIso,
        isExpired: true,
        access: { restricted: false, allow: [] },
        limit: {
          resetPeriod: "unlimited",
          tokenLimit: null,
          tokensUsed: 0,
          periodStart: null,
          lastResetAt: null,
          nextResetAt: null,
          isExceeded: false,
          remainingTokens: null,
        },
      },
      "sk-expired-quota-left": {
        id: "k-exp-quota",
        key: "sk-expired-quota-left",
        name: "SecretExpiredQuotaLeft",
        isActive: true,
        expiresAt: pastIso,
        isExpired: true,
        access: { restricted: false, allow: [] },
        limit: {
          resetPeriod: "daily",
          tokenLimit: 10_000,
          tokensUsed: 10,
          periodStart: new Date().toISOString(),
          lastResetAt: null,
          nextResetAt: futureReset,
          isExceeded: false,
          remainingTokens: 9_990,
        },
      },
      "sk-expired-and-exceeded": {
        id: "k-exp-exc",
        key: "sk-expired-and-exceeded",
        name: "SecretExpiredExceeded",
        isActive: true,
        expiresAt: pastIso,
        isExpired: true,
        access: { restricted: false, allow: [] },
        limit: {
          resetPeriod: "lifetime",
          tokenLimit: 100,
          tokensUsed: 100,
          periodStart: new Date().toISOString(),
          lastResetAt: null,
          nextResetAt: null,
          isExceeded: true,
          remainingTokens: 0,
        },
      },
      "sk-expired-timestamp-only": {
        id: "k-exp-ts",
        key: "sk-expired-timestamp-only",
        name: "ExpiredTimestampOnly",
        isActive: true,
        expiresAt: pastIso,
        access: { restricted: false, allow: [] },
        limit: {
          resetPeriod: "unlimited",
          tokenLimit: null,
          tokensUsed: 0,
          periodStart: null,
          lastResetAt: null,
          nextResetAt: null,
          isExceeded: false,
          remainingTokens: null,
        },
      },
      "sk-valid-exp": {
        id: "k-valid",
        key: "sk-valid-exp",
        name: "ValidFutureKey",
        isActive: true,
        expiresAt: futureIso,
        isExpired: false,
        access: { restricted: false, allow: [] },
        limit: {
          resetPeriod: "daily",
          tokenLimit: 10_000,
          tokensUsed: 50,
          periodStart: new Date().toISOString(),
          lastResetAt: null,
          nextResetAt: futureReset,
          isExceeded: false,
          remainingTokens: 9_950,
        },
      },
    };

    mocks.getProviderCredentials.mockResolvedValue(null);
    mocks.handleChatCore.mockResolvedValue({
      success: true,
      response: Response.json({ id: "ok", choices: [{ message: { role: "assistant", content: "hi" }, finish_reason: "stop" }] }),
    });

    vi.doMock("@/lib/localDb", () => ({
      getSettings: async () => ({ requireApiKey: false, comboStrategy: "fallback" }),
      getModelAliases: async () => ({}),
      getComboByName: async (name) => fx.combos.find((c) => c.name === name) || null,
      getProviderNodes: async () => [],
      getCombos: async () => fx.combos,
      getProviderConnections: async () => [],
      getProviderConnectionById: async () => null,
      getCustomModels: async () => [],
      getApiKeys: async () => Object.values(fx.keys),
    }));
    vi.doMock("@/lib/disabledModelsDb", () => ({ getDisabledModels: async () => ({}) }));
    vi.doMock("@/lib/db/repos/combosRepo.js", () => ({ getCombos: async () => fx.combos }));
    vi.doMock("@/lib/db/repos/apiKeysRepo.js", () => ({ getApiKeyByKey: async (k) => fx.keys[k] || null }));
    vi.doMock("@/lib/usageDb.js", () => ({ saveRequestUsage: vi.fn() }));
    vi.doMock("@/sse/utils/logger.js", () => ({
      warn: vi.fn(),
      info: vi.fn(),
      debug: vi.fn(),
      error: vi.fn(),
      request: vi.fn(),
      maskKey: (k) => k,
    }));
    vi.doMock("@/sse/services/auth.js", () => ({
      getProviderCredentials: mocks.getProviderCredentials,
      markAccountUnavailable: vi.fn(async () => ({ shouldFallback: false })),
      clearAccountError: vi.fn(),
      extractApiKey: (request) => {
        const a = request.headers.get("Authorization");
        return a?.startsWith("Bearer ") ? a.slice(7) : request.headers.get("x-api-key");
      },
      isValidApiKey: async () => true,
    }));
    vi.doMock("@/sse/services/tokenRefresh.js", () => ({
      checkAndRefreshToken: async (_p, c) => c,
      updateProviderCredentials: vi.fn(),
    }));
    vi.doMock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: mocks.handleChatCore }));
    vi.doMock("@/shared/constants/config", () => ({ UPDATER_CONFIG: { appPort: 20127 } }));
    vi.doMock("@/shared/utils/machineId", () => ({ getConsistentMachineId: async () => "cli-token" }));

    ({ enforceKeyTokenLimit } = await import("../../src/sse/services/keyLimit.js"));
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
    ({ pingModelByKind } = await import("../../src/app/api/models/test/ping.js"));

    const auth = (k) => (k ? { Authorization: `Bearer ${k}` } : {});
    const post = (p, body, k, extra = {}) => new Request(`http://localhost${p}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth(k), ...extra },
      body: JSON.stringify(body),
    });

    handlers = [
      ["chat", (k) => handleChat(post("/v1/chat/completions", { model: "openai/gpt-4o", messages: [{ role: "user", content: "hi" }] }, k)), false],
      ["embeddings", (k) => handleEmbeddings(post("/v1/embeddings", { model: "openai/text-embedding-3-small", input: "x" }, k)), false],
      ["image", (k) => handleImageGeneration(post("/v1/images/generations", { model: "openai/dall-e-3", prompt: "x" }, k)), false],
      ["tts", (k) => handleTts(post("/v1/audio/speech", { model: "openai/tts-1", input: "x" }, k)), false],
      ["stt", (k) => {
        const fd = new FormData();
        fd.set("model", "openai/whisper-1");
        fd.set("file", new Blob([new Uint8Array(4)], { type: "audio/wav" }), "a.wav");
        return handleStt(new Request("http://localhost/v1/audio/transcriptions", { method: "POST", headers: auth(k), body: fd }));
      }, false],
      ["video", (k) => handleVideoCreate(post("/v1/videos/generations", { model: "xai/grok-imagine-video", prompt: "x" }, k), "generations"), false],
      ["search", (k) => handleSearch(post("/v1/search", { model: "tavily", query: "x" }, k)), false],
      ["fetch", (k) => handleFetch(post("/v1/web/fetch", { model: "tavily", url: "https://example.com" }, k)), false],
      ["systemone", (k) => handleSystemone(post("/v1/systemone", { model: "openai/gpt-4o", state: {}, questions: { q: "?" } }, k)), false],
      ["gemini-native-tts", (k) => geminiRoute.POST(
        new Request("http://localhost/v1beta/models/gemini-2.5-flash-preview-tts:generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(k ? { "x-goog-api-key": k } : {}) },
          body: JSON.stringify({ contents: [{ parts: [{ text: "x" }] }], generationConfig: { responseModalities: ["AUDIO"] } }),
        }),
        { params: Promise.resolve({ path: ["gemini-2.5-flash-preview-tts:generateContent"] }) }
      ), true],
      ["gemini-chat", (k) => geminiRoute.POST(
        new Request("http://localhost/v1beta/models/openai/gpt-4o:generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(k ? { "x-goog-api-key": k } : {}) },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "hi" }] }] }),
        }),
        { params: Promise.resolve({ path: ["openai", "gpt-4o:generateContent"] }) }
      ), false],
    ];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("@/lib/localDb");
    vi.doUnmock("@/lib/disabledModelsDb");
    vi.doUnmock("@/lib/db/repos/combosRepo.js");
    vi.doUnmock("@/lib/db/repos/apiKeysRepo.js");
    vi.doUnmock("@/lib/usageDb.js");
    vi.doUnmock("@/sse/utils/logger.js");
    vi.doUnmock("@/sse/services/auth.js");
    vi.doUnmock("@/sse/services/tokenRefresh.js");
    vi.doUnmock("open-sse/handlers/chatCore.js");
    vi.doUnmock("@/shared/constants/config");
    vi.doUnmock("@/shared/utils/machineId");
  });

  it("enforceKeyTokenLimit rejects expired keys across all auth transports, prioritizes 401 over 429, and never leaks secrets", async () => {
    for (const [headerName, useQuery] of [
      ["Authorization", false],
      ["x-api-key", false],
      ["x-goog-api-key", false],
      [null, true],
    ]) {
      const headers = headerName
        ? { [headerName]: headerName === "Authorization" ? "Bearer sk-expired-unlim" : "sk-expired-unlim" }
        : {};
      const url = `http://localhost/v1/chat/completions${useQuery ? "?key=sk-expired-unlim" : ""}`;
      const res = await enforceKeyTokenLimit(new Request(url, { method: "POST", headers }));
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error.type).toBe("authentication_error");
      expect(body.error.code).toBe("invalid_api_key");
      expect(body.error.message).toBe("API key expired at 2020-01-01T00:00:00.000Z.");
      expect(JSON.stringify(body)).not.toContain("sk-expired-unlim");
      expect(JSON.stringify(body)).not.toContain("SecretExpiredUnlimited");
    }

    // Expired + exceeded returns 401 (expiry checked before quota)
    const expAndExc = await enforceKeyTokenLimit(
      new Request("http://localhost/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer sk-expired-and-exceeded" },
      })
    );
    expect(expAndExc.status).toBe(401);

    // Record without precomputed isExpired flag still fails via isApiKeyExpired(record.expiresAt)
    const tsOnly = await enforceKeyTokenLimit(
      new Request("http://localhost/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer sk-expired-timestamp-only" },
      })
    );
    expect(tsOnly.status).toBe(401);

    // geminiFormat returns Google UNAUTHENTICATED 401 shape
    const gemRes = await enforceKeyTokenLimit(
      new Request("http://localhost/v1beta/models/gemini:generateContent", {
        method: "POST",
        headers: { "x-goog-api-key": "sk-expired-unlim" },
      }),
      { geminiFormat: true }
    );
    expect(gemRes.status).toBe(401);
    expect(gemRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await gemRes.json()).toEqual({
      error: {
        code: 401,
        message: "API key expired at 2020-01-01T00:00:00.000Z.",
        status: "UNAUTHENTICATED",
      },
    });

    // Future key passes through
    expect(await enforceKeyTokenLimit(
      new Request("http://localhost/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer sk-valid-exp" },
      })
    )).toBeNull();
  });

  it("all 11 inference handlers return 401 for expired keys (unlimited+0 tokens AND quota-remaining) before getProviderCredentials / handleChatCore", async () => {
    for (const [name, call, isGeminiFormat] of handlers) {
      for (const expiredKey of ["sk-expired-unlim", "sk-expired-quota-left"]) {
        vi.clearAllMocks();
        const res = await call(expiredKey);
        expect(res.status, `${name} with ${expiredKey}`).toBe(401);
        expect(mocks.getProviderCredentials, `${name} must not lookup creds`).not.toHaveBeenCalled();
        expect(mocks.handleChatCore, `${name} must not call handleChatCore`).not.toHaveBeenCalled();

        const body = await res.json();
        if (isGeminiFormat) {
          expect(body.error).toEqual({
            code: 401,
            message: "API key expired at 2020-01-01T00:00:00.000Z.",
            status: "UNAUTHENTICATED",
          });
        } else {
          expect(body.error.type).toBe("authentication_error");
          expect(body.error.code).toBe("invalid_api_key");
          expect(body.error.message).toBe("API key expired at 2020-01-01T00:00:00.000Z.");
        }
      }

      // Valid future non-expired key reaches credential lookup
      vi.clearAllMocks();
      const okRes = await call("sk-valid-exp");
      expect(okRes.status, `${name} valid future key`).not.toBe(401);
      expect(mocks.getProviderCredentials, `${name} valid key reaches creds`).toHaveBeenCalled();
    }
  });

  it("pingModelByKind skips expired keys when picking an internal key", async () => {
    fetchStub = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: "hi" } }] }),
    }));
    vi.stubGlobal("fetch", fetchStub);

    await pingModelByKind("openai/gpt-4o", "llm", "http://127.0.0.1:20127");
    expect(fetchStub).toHaveBeenCalledTimes(1);
    const headers = fetchStub.mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer sk-valid-exp");

    // When all remaining keys are expired, Authorization header is omitted
    delete fx.keys["sk-valid-exp"];
    await pingModelByKind("openai/gpt-4o", "llm", "http://127.0.0.1:20127");
    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(fetchStub.mock.calls[1][1].headers.Authorization).toBeUndefined();
  });
});
