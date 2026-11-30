// Per-API-key token limit & periodic reset: real SQLite DB, migration,
// atomic usage increment, lazy rollover, manual reset, period recalculation,
// export/import roundtrip, and /api/keys routes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

function writeV2Db(dir) {
  fs.mkdirSync(path.join(dir, "db"), { recursive: true });
  const db = new DatabaseSync(path.join(dir, "db", "data.sqlite"));
  db.exec(`CREATE TABLE _meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  db.exec(`INSERT INTO _meta(key, value) VALUES ('schemaVersion', '1'), ('backupSchemaVersion', '2')`);
  db.exec(`
    CREATE TABLE apiKeys (
      id TEXT PRIMARY KEY,
      key TEXT UNIQUE NOT NULL,
      name TEXT,
      machineId TEXT,
      isActive INTEGER DEFAULT 1,
      createdAt TEXT NOT NULL,
      accessRestricted INTEGER DEFAULT 0,
      accessAllow TEXT
    )
  `);
  db.exec(`
    CREATE TABLE usageHistory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      connectionId TEXT,
      apiKey TEXT,
      endpoint TEXT,
      promptTokens INTEGER DEFAULT 0,
      completionTokens INTEGER DEFAULT 0,
      cost REAL DEFAULT 0,
      status TEXT,
      tokens TEXT,
      meta TEXT
    )
  `);
  const ins = db.prepare(`INSERT INTO apiKeys(id, key, name, machineId, isActive, createdAt, accessRestricted, accessAllow) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  ins.run("k1", "sk-v2-one", "Legacy V2 Key", "m", 1, "2026-09-01T00:00:00.000Z", 0, "[]");
  db.close();
}

async function boot() {
  delete global._dbAdapter;
  vi.resetModules();
  const db = await import("@/lib/db/index.js");
  const { getAdapter } = await import("@/lib/db/driver.js");
  return { db, adapter: await getAdapter() };
}

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-key-limit-db-"));
  process.env.DATA_DIR = tempDir;
});

afterEach(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

describe("SQLite migration v2 -> v3 for key limit", () => {
  it("adds limit columns, usageHistory index, takes v2->v3 backup, and reads legacy keys as unlimited", async () => {
    writeV2Db(tempDir);
    const { db, adapter } = await boot();

    const cols = adapter.all(`PRAGMA table_info(apiKeys)`).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining([
      "tokenLimit",
      "resetPeriod",
      "tokensUsed",
      "periodStart",
      "lastResetAt",
    ]));

    const indexes = adapter.all(`PRAGMA index_list(usageHistory)`).map((i) => i.name);
    expect(indexes).toContain("idx_uh_apikey_ts");

    const backups = fs.readdirSync(path.join(tempDir, "db", "backups"));
    expect(backups.some((d) => d.startsWith("schema-2-to-"))).toBe(true);

    const k1 = await db.getApiKeyById("k1");
    expect(k1.limit).toEqual({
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
});

describe("atomic usage tracking, lazy rollover, manual reset & period recalculation", () => {
  it("increments tokensUsed atomically in saveRequestUsage and ignores duplicates", async () => {
    const { db } = await boot();
    const created = await db.createApiKey("daily-key", "machine-1", {
      limit: { resetPeriod: "daily", tokenLimit: 1000 },
    });
    expect(created.limit.resetPeriod).toBe("daily");
    expect(created.limit.tokenLimit).toBe(1000);
    expect(created.limit.tokensUsed).toBe(0);
    expect(created.limit.remainingTokens).toBe(1000);
    expect(created.limit.isExceeded).toBe(false);

    const ts1 = new Date().toISOString();
    await db.saveRequestUsage({
      timestamp: ts1,
      provider: "openai",
      model: "gpt-4o",
      connectionId: "conn-1",
      apiKey: created.key,
      endpoint: "/v1/chat/completions",
      tokens: { prompt_tokens: 300, completion_tokens: 200 },
      status: "ok",
    });

    // Exact duplicate entry should be deduplicated and NOT double-count tokensUsed.
    await db.saveRequestUsage({
      timestamp: ts1,
      provider: "openai",
      model: "gpt-4o",
      connectionId: "conn-1",
      apiKey: created.key,
      endpoint: "/v1/chat/completions",
      tokens: { prompt_tokens: 300, completion_tokens: 200 },
      status: "ok",
    });

    let reloaded = await db.getApiKeyByKey(created.key);
    expect(reloaded.limit.tokensUsed).toBe(500);
    expect(reloaded.limit.remainingTokens).toBe(500);
    expect(reloaded.limit.isExceeded).toBe(false);

    // Claude input_tokens/output_tokens shape works too
    await db.saveRequestUsage({
      provider: "anthropic",
      model: "claude-sonnet-4",
      connectionId: "conn-2",
      apiKey: created.key,
      endpoint: "/v1/messages",
      tokens: { input_tokens: 400, output_tokens: 150 },
      status: "ok",
    });

    reloaded = await db.getApiKeyByKey(created.key);
    expect(reloaded.limit.tokensUsed).toBe(1050);
    expect(reloaded.limit.remainingTokens).toBe(0);
    expect(reloaded.limit.isExceeded).toBe(true);

    // Unknown key or missing apiKey never throws
    await expect(db.saveRequestUsage({
      provider: "openai",
      model: "gpt-4o",
      apiKey: "sk-nonexistent",
      tokens: { prompt_tokens: 10, completion_tokens: 10 },
    })).resolves.toBeUndefined();
  });

  it("performs lazy period rollover on read and on saveRequestUsage across daily, weekly, and monthly windows", async () => {
    const { db, adapter } = await boot();
    const { getPeriodWindowStart } = await import("@/shared/utils/keyLimit.js");

    const now = new Date();
    const pastDaily = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0).toISOString();
    const pastWeekly = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 8, 0, 0, 0, 0).toISOString();
    const pastMonthly = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0).toISOString();

    const kDaily = await db.createApiKey("d", "m", { limit: { resetPeriod: "daily", tokenLimit: 500 } });
    const kWeekly = await db.createApiKey("w", "m", { limit: { resetPeriod: "weekly", tokenLimit: 500 } });
    const kMonthly = await db.createApiKey("mo", "m", { limit: { resetPeriod: "monthly", tokenLimit: 500 } });
    const kSaveRoll = await db.createApiKey("sr", "m", { limit: { resetPeriod: "daily", tokenLimit: 500 } });

    adapter.run(`UPDATE apiKeys SET tokensUsed = 500, periodStart = ? WHERE id = ?`, [pastDaily, kDaily.id]);
    adapter.run(`UPDATE apiKeys SET tokensUsed = 500, periodStart = ? WHERE id = ?`, [pastWeekly, kWeekly.id]);
    adapter.run(`UPDATE apiKeys SET tokensUsed = 500, periodStart = ? WHERE id = ?`, [pastMonthly, kMonthly.id]);
    adapter.run(`UPDATE apiKeys SET tokensUsed = 500, periodStart = ? WHERE id = ?`, [pastDaily, kSaveRoll.id]);

    const gotDaily = await db.getApiKeyByKey(kDaily.key);
    expect(gotDaily.limit.tokensUsed).toBe(0);
    expect(gotDaily.limit.isExceeded).toBe(false);
    expect(gotDaily.limit.periodStart).toBe(getPeriodWindowStart("daily", now).toISOString());

    const gotWeekly = await db.getApiKeyById(kWeekly.id);
    expect(gotWeekly.limit.tokensUsed).toBe(0);
    expect(gotWeekly.limit.periodStart).toBe(getPeriodWindowStart("weekly", now).toISOString());

    const list = await db.getApiKeys();
    const gotMonthly = list.find((k) => k.id === kMonthly.id);
    expect(gotMonthly.limit.tokensUsed).toBe(0);
    expect(gotMonthly.limit.periodStart).toBe(getPeriodWindowStart("monthly", now).toISOString());

    // Saving new usage on a rolled-over key resets baseUsed to 0 before adding deltaTokens
    await db.saveRequestUsage({
      provider: "openai",
      model: "gpt-4o",
      apiKey: kSaveRoll.key,
      tokens: { prompt_tokens: 40, completion_tokens: 10 },
      status: "ok",
    });
    const gotSaveRoll = await db.getApiKeyById(kSaveRoll.id);
    expect(gotSaveRoll.limit.tokensUsed).toBe(50);
    expect(gotSaveRoll.limit.isExceeded).toBe(false);
  });

  it("resets usage manually via resetApiKeyUsage while preserving periodic window alignment", async () => {
    const { db } = await boot();
    const { getPeriodWindowStart } = await import("@/shared/utils/keyLimit.js");

    const daily = await db.createApiKey("daily", "m", { limit: { resetPeriod: "daily", tokenLimit: 100 } });
    const lifetime = await db.createApiKey("life", "m", { limit: { resetPeriod: "lifetime", tokenLimit: 100 } });

    await db.saveRequestUsage({
      provider: "openai", model: "gpt-4", apiKey: daily.key,
      tokens: { prompt_tokens: 80, completion_tokens: 30 }, status: "ok",
    });
    await db.saveRequestUsage({
      provider: "openai", model: "gpt-4", apiKey: lifetime.key,
      tokens: { prompt_tokens: 90, completion_tokens: 20 }, status: "ok",
    });

    expect((await db.getApiKeyById(daily.id)).limit.isExceeded).toBe(true);
    expect((await db.getApiKeyById(lifetime.id)).limit.isExceeded).toBe(true);

    const resetDaily = await db.resetApiKeyUsage(daily.id);
    expect(resetDaily.limit.tokensUsed).toBe(0);
    expect(resetDaily.limit.isExceeded).toBe(false);
    expect(resetDaily.limit.lastResetAt).toBeTruthy();
    expect(resetDaily.limit.periodStart).toBe(getPeriodWindowStart("daily", new Date()).toISOString());

    const resetLife = await db.resetApiKeyUsage(lifetime.id);
    expect(resetLife.limit.tokensUsed).toBe(0);
    expect(resetLife.limit.isExceeded).toBe(false);
    expect(resetLife.limit.lastResetAt).toBeTruthy();
    expect(resetLife.limit.periodStart).toBe(resetLife.limit.lastResetAt);

    expect(await db.resetApiKeyUsage("does-not-exist")).toBeNull();
  });

  it("recalculates tokensUsed from usageHistory when changing resetPeriod and preserves on same period", async () => {
    const { db, adapter } = await boot();
    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 1, 0, 0, 0);
    // Use an old key createdAt so lifetime window covers past entries
    const createdAt = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0, 0).toISOString();
    const twoMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 15, 12, 0, 0, 0).toISOString();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0, 0).toISOString();
    const todayTs = todayMid.getTime() <= now.getTime()
      ? todayMid.toISOString()
      : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 1, 0).toISOString();

    const k = await db.createApiKey("switch-period", "m", {
      limit: { resetPeriod: "unlimited", tokenLimit: null },
    });
    adapter.run(`UPDATE apiKeys SET createdAt = ?, periodStart = ? WHERE id = ?`, [createdAt, createdAt, k.id]);

    // Insert usage history directly across multiple windows
    await db.saveRequestUsage({
      timestamp: twoMonthsAgo, provider: "openai", model: "gpt-4", apiKey: k.key,
      tokens: { prompt_tokens: 400, completion_tokens: 100 }, status: "ok",
    });
    await db.saveRequestUsage({
      timestamp: yesterday, provider: "openai", model: "gpt-4", apiKey: k.key,
      tokens: { prompt_tokens: 150, completion_tokens: 50 }, status: "ok",
    });
    await db.saveRequestUsage({
      timestamp: todayTs, provider: "openai", model: "gpt-4", apiKey: k.key,
      tokens: { prompt_tokens: 70, completion_tokens: 30 }, status: "ok",
    });

    // Switch unlimited -> daily: should count only today's 100 tokens
    const asDaily = await db.updateApiKey(k.id, {
      limit: { resetPeriod: "daily", tokenLimit: 1000 },
    });
    expect(asDaily.limit.resetPeriod).toBe("daily");
    expect(asDaily.limit.tokensUsed).toBe(100);

    // Same period (daily -> daily) with higher tokenLimit: keeps tokensUsed = 100
    const updatedLimit = await db.updateApiKey(k.id, {
      limit: { resetPeriod: "daily", tokenLimit: 2500 },
    });
    expect(updatedLimit.limit.tokenLimit).toBe(2500);
    expect(updatedLimit.limit.tokensUsed).toBe(100);

    // Switch daily -> lifetime: should count all 800 tokens since createdAt
    const asLifetime = await db.updateApiKey(k.id, {
      limit: { resetPeriod: "lifetime", tokenLimit: 5000 },
    });
    expect(asLifetime.limit.resetPeriod).toBe("lifetime");
    expect(asLifetime.limit.tokensUsed).toBe(800);

    // Manual reset now, then switch lifetime -> monthly:
    // effectiveStart = max(monthStart, lastResetAt) = lastResetAt, so old tokens stay excluded!
    await db.resetApiKeyUsage(k.id);
    const afterResetToMonthly = await db.updateApiKey(k.id, {
      limit: { resetPeriod: "monthly", tokenLimit: 3000 },
    });
    expect(afterResetToMonthly.limit.tokensUsed).toBe(0);
  });

  it("exportDb / importDb round-trips limits, restores legacy backups as unlimited, and rolls back malformed limit", async () => {
    const { db } = await boot();
    const k = await db.createApiKey("export-key", "m", {
      limit: { resetPeriod: "weekly", tokenLimit: 2000 },
    });
    await db.saveRequestUsage({
      provider: "openai", model: "gpt-4", apiKey: k.key,
      tokens: { prompt_tokens: 120, completion_tokens: 80 }, status: "ok",
    });

    const dump = await db.exportDb();
    const exportedKey = dump.apiKeys.find((x) => x.id === k.id);
    expect(exportedKey.limit).toMatchObject({
      resetPeriod: "weekly",
      tokenLimit: 2000,
      tokensUsed: 200,
    });

    await db.importDb(dump);
    const restored = await db.getApiKeyById(k.id);
    expect(restored.limit).toMatchObject({
      resetPeriod: "weekly",
      tokenLimit: 2000,
      tokensUsed: 200,
    });

    // Legacy backup without `limit` field restores as unlimited
    const legacyDump = {
      ...dump,
      apiKeys: dump.apiKeys.map(({ limit, ...rest }) => rest),
    };
    await db.importDb(legacyDump);
    const legacyRestored = await db.getApiKeyById(k.id);
    expect(legacyRestored.limit.resetPeriod).toBe("unlimited");
    expect(legacyRestored.limit.tokenLimit).toBeNull();
    expect(legacyRestored.limit.tokensUsed).toBe(0);

    // Restore good dump, then verify malformed limit throws and rolls back
    await db.importDb(dump);
    const badDump = {
      ...dump,
      apiKeys: [{ ...exportedKey, limit: { resetPeriod: "daily", tokenLimit: -5 } }],
    };
    await expect(db.importDb(badDump)).rejects.toThrow(/limit/);
    expect((await db.getApiKeyById(k.id)).limit.tokenLimit).toBe(2000);
  });
});

describe("/api/keys routes with limit & reset", () => {
  it("supports POST /api/keys, GET /api/keys, PUT /api/keys/[id], and POST /api/keys/[id]/reset", async () => {
    await boot();
    const keysRoute = await import("../../src/app/api/keys/route.js");
    const keyByIdRoute = await import("../../src/app/api/keys/[id]/route.js");
    const resetRoute = await import("../../src/app/api/keys/[id]/reset/route.js");

    // Rejects invalid limit on POST
    const badCreate = await keysRoute.POST(new Request("http://localhost/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "bad", limit: { resetPeriod: "daily", tokenLimit: 0 } }),
    }));
    expect(badCreate.status).toBe(400);

    // Creates key with valid limit and returns complete shape
    const createRes = await keysRoute.POST(new Request("http://localhost/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "limited-key", limit: { resetPeriod: "daily", tokenLimit: 500 } }),
    }));
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created).toMatchObject({
      id: expect.any(String),
      key: expect.stringMatching(/^sk-/),
      name: "limited-key",
      isActive: true,
      access: { restricted: false, allow: [] },
      limit: {
        resetPeriod: "daily",
        tokenLimit: 500,
        tokensUsed: 0,
        isExceeded: false,
        remainingTokens: 500,
      },
    });

    // GET list includes limit
    const listRes = await keysRoute.GET();
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.keys).toHaveLength(1);
    expect(listJson.keys[0].limit.tokenLimit).toBe(500);

    // PUT validates limit
    const badPut = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: { resetPeriod: "unlimited", tokenLimit: 100 } }),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(badPut.status).toBe(400);

    // PUT updates limit cleanly
    const goodPut = await keyByIdRoute.PUT(
      new Request(`http://localhost/api/keys/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: { resetPeriod: "monthly", tokenLimit: 2000 } }),
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(goodPut.status).toBe(200);
    expect((await goodPut.json()).key.limit).toMatchObject({
      resetPeriod: "monthly",
      tokenLimit: 2000,
    });

    // Simulate usage via DB, then reset via POST /api/keys/[id]/reset
    const { saveRequestUsage } = await import("@/lib/db/index.js");
    await saveRequestUsage({
      provider: "openai", model: "gpt-4o", apiKey: created.key,
      tokens: { prompt_tokens: 1500, completion_tokens: 500 }, status: "ok",
    });
    const beforeReset = await (await keyByIdRoute.GET(
      new Request(`http://localhost/api/keys/${created.id}`),
      { params: Promise.resolve({ id: created.id }) }
    )).json();
    expect(beforeReset.key.limit.isExceeded).toBe(true);

    const resetRes = await resetRoute.POST(
      new Request(`http://localhost/api/keys/${created.id}/reset`, { method: "POST" }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(resetRes.status).toBe(200);
    const resetJson = await resetRes.json();
    expect(resetJson.key.limit.tokensUsed).toBe(0);
    expect(resetJson.key.limit.isExceeded).toBe(false);
    expect(resetJson.key.limit.lastResetAt).toBeTruthy();

    const notFoundReset = await resetRoute.POST(
      new Request("http://localhost/api/keys/missing/reset", { method: "POST" }),
      { params: Promise.resolve({ id: "missing" }) }
    );
    expect(notFoundReset.status).toBe(404);
  });
});
