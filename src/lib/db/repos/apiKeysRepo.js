import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";
import { keyAccessFromColumns, keyAccessToColumns } from "@/shared/utils/keyAccess.js";
import { KEY_ACCESS_UNRESTRICTED } from "@/shared/constants/keyAccess.js";
import { KEY_LIMIT_PERIODS, KEY_LIMIT_UNLIMITED } from "@/shared/constants/keyLimit.js";
import {
  computeKeyLimitStatus,
  getPeriodWindowStart,
  isApiKeyExpired,
  needsPeriodRollover,
  normalizeExpiresAt,
  validateKeyExpiresAtInput,
  validateKeyLimitInput,
} from "@/shared/utils/keyLimit.js";

function rowToKey(row, now = new Date()) {
  if (!row) return null;
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    machineId: row.machineId,
    isActive: row.isActive === 1 || row.isActive === true,
    createdAt: row.createdAt,
    expiresAt: normalizeExpiresAt(row.expiresAt),
    isExpired: isApiKeyExpired(row.expiresAt, now),
    access: keyAccessFromColumns(row.accessRestricted, row.accessAllow),
    limit: computeKeyLimitStatus(row, now),
  };
}

function syncKeyPeriodRollover(db, row, now = new Date()) {
  if (!row) return null;
  const resetPeriod = KEY_LIMIT_PERIODS.includes(row.resetPeriod) ? row.resetPeriod : "unlimited";
  if (!needsPeriodRollover(resetPeriod, row.periodStart, now)) {
    return row;
  }
  const winStart = getPeriodWindowStart(resetPeriod, now);
  if (!winStart) return row;
  const periodStartIso = winStart.toISOString();
  db.run(
    `UPDATE apiKeys SET tokensUsed = 0, periodStart = ? WHERE id = ?`,
    [periodStartIso, row.id]
  );
  return { ...row, tokensUsed: 0, periodStart: periodStartIso };
}

export async function getApiKeys() {
  const db = await getAdapter();
  const rows = db.all(`SELECT * FROM apiKeys ORDER BY createdAt ASC`);
  const now = new Date();
  return rows.map((row) => rowToKey(syncKeyPeriodRollover(db, row, now), now));
}

export async function getApiKeyById(id) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
  const now = new Date();
  return rowToKey(syncKeyPeriodRollover(db, row, now), now);
}

// Used by the /v1 handlers to read the presented key's access, expiry, and limit settings.
export async function getApiKeyByKey(key) {
  if (!key) return null;
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE key = ?`, [key]);
  const now = new Date();
  return rowToKey(syncKeyPeriodRollover(db, row, now), now);
}

export async function createApiKey(name, machineId, options = {}) {
  if (!machineId) throw new Error("machineId is required");

  const now = new Date();
  let limitCfg = KEY_LIMIT_UNLIMITED;
  if (options?.limit !== undefined) {
    const checked = validateKeyLimitInput(options.limit);
    if (!checked.ok) throw new Error(checked.error);
    limitCfg = checked.value;
  }

  let expiresAt = null;
  if (options?.expiresAt !== undefined) {
    const checked = validateKeyExpiresAtInput(options.expiresAt, {
      allowPast: Boolean(options?.allowPast),
      now,
    });
    if (!checked.ok) throw new Error(checked.error);
    expiresAt = checked.value;
  }

  const db = await getAdapter();
  const { generateApiKeyWithMachine } = await import("@/shared/utils/apiKey");
  const result = generateApiKeyWithMachine(machineId);
  const createdAt = now.toISOString();
  const winStart = getPeriodWindowStart(limitCfg.resetPeriod, now);
  const periodStart = winStart ? winStart.toISOString() : createdAt;

  const id = uuidv4();
  const cols = keyAccessToColumns(KEY_ACCESS_UNRESTRICTED);
  db.run(
    `INSERT INTO apiKeys(id, key, name, machineId, isActive, createdAt, accessRestricted, accessAllow, tokenLimit, resetPeriod, tokensUsed, periodStart, lastResetAt, expiresAt)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      result.key,
      name,
      machineId,
      1,
      createdAt,
      cols.accessRestricted,
      cols.accessAllow,
      limitCfg.tokenLimit,
      limitCfg.resetPeriod,
      0,
      periodStart,
      null,
      expiresAt,
    ]
  );

  return rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]), now);
}

export async function updateApiKey(id, data = {}) {
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const initialRow = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!initialRow) return;

    const now = new Date();
    const row = syncKeyPeriodRollover(db, initialRow, now);
    const current = rowToKey(row, now);
    const merged = { ...current, ...data };
    const cols = keyAccessToColumns(merged.access);

    let nextExpiresAt = normalizeExpiresAt(row.expiresAt);
    if (data.expiresAt !== undefined) {
      const checked = validateKeyExpiresAtInput(data.expiresAt, { allowPast: true, now });
      if (!checked.ok) throw new Error(checked.error);
      const existingExpiresAt = normalizeExpiresAt(row.expiresAt);
      if (checked.value !== null && checked.value !== existingExpiresAt) {
        const futureChecked = validateKeyExpiresAtInput(checked.value, {
          allowPast: Boolean(data.allowPast),
          now,
        });
        if (!futureChecked.ok) throw new Error(futureChecked.error);
      }
      nextExpiresAt = checked.value;
    }

    let nextResetPeriod = KEY_LIMIT_PERIODS.includes(row.resetPeriod) ? row.resetPeriod : "unlimited";
    let nextTokenLimit = nextResetPeriod !== "unlimited"
      && typeof row.tokenLimit === "number"
      && Number.isSafeInteger(row.tokenLimit)
      && row.tokenLimit >= 1
      ? row.tokenLimit
      : null;
    let nextTokensUsed = Math.max(0, Math.floor(Number(row.tokensUsed) || 0));
    let nextPeriodStart = row.periodStart || null;
    const nextLastResetAt = row.lastResetAt || null;

    if (data.limit !== undefined) {
      const checked = validateKeyLimitInput(data.limit);
      if (!checked.ok) throw new Error(checked.error);

      const targetPeriod = checked.value.resetPeriod;
      const targetLimit = checked.value.tokenLimit;

      if (targetPeriod === nextResetPeriod) {
        nextTokenLimit = targetLimit;
      } else {
        const winStart = getPeriodWindowStart(targetPeriod, now);
        const lastResetMs = row.lastResetAt ? Date.parse(row.lastResetAt) : NaN;
        const hasValidLastReset = Number.isFinite(lastResetMs);

        let effectiveStart;
        if (winStart) {
          const effectiveMs = hasValidLastReset
            ? Math.max(winStart.getTime(), lastResetMs)
            : winStart.getTime();
          effectiveStart = new Date(effectiveMs).toISOString();
          nextPeriodStart = winStart.toISOString();
        } else {
          effectiveStart = hasValidLastReset
            ? new Date(lastResetMs).toISOString()
            : (row.createdAt || now.toISOString());
          nextPeriodStart = row.lastResetAt || row.createdAt || now.toISOString();
        }

        const sumRow = db.get(
          `SELECT COALESCE(SUM(COALESCE(promptTokens, 0) + COALESCE(completionTokens, 0)), 0) AS total
           FROM usageHistory
           WHERE apiKey = ? AND timestamp >= ?`,
          [row.key, effectiveStart]
        );
        nextResetPeriod = targetPeriod;
        nextTokenLimit = targetLimit;
        nextTokensUsed = Math.max(0, Math.floor(Number(sumRow?.total) || 0));
      }
    }

    db.run(
      `UPDATE apiKeys
       SET key = ?, name = ?, machineId = ?, isActive = ?, accessRestricted = ?, accessAllow = ?,
           tokenLimit = ?, resetPeriod = ?, tokensUsed = ?, periodStart = ?, lastResetAt = ?, expiresAt = ?
       WHERE id = ?`,
      [
        merged.key,
        merged.name,
        merged.machineId,
        merged.isActive ? 1 : 0,
        cols.accessRestricted,
        cols.accessAllow,
        nextTokenLimit,
        nextResetPeriod,
        nextTokensUsed,
        nextPeriodStart,
        nextLastResetAt,
        nextExpiresAt,
        id,
      ]
    );
    result = rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]), now);
  });
  return result;
}

export async function resetApiKeyUsage(id) {
  if (!id) return null;
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!row) return;

    const now = new Date();
    const nowIso = now.toISOString();
    const resetPeriod = KEY_LIMIT_PERIODS.includes(row.resetPeriod) ? row.resetPeriod : "unlimited";
    const winStart = getPeriodWindowStart(resetPeriod, now);
    const nextPeriodStart = winStart ? winStart.toISOString() : nowIso;

    db.run(
      `UPDATE apiKeys SET tokensUsed = 0, periodStart = ?, lastResetAt = ? WHERE id = ?`,
      [nextPeriodStart, nowIso, id]
    );
    result = rowToKey(db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]), now);
  });
  return result;
}

export async function deleteApiKey(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM apiKeys WHERE id = ?`, [id]);
  return (res?.changes ?? 0) > 0;
}

export async function validateApiKey(key) {
  if (!key) return false;
  const db = await getAdapter();
  const row = db.get(`SELECT isActive, expiresAt FROM apiKeys WHERE key = ?`, [key]);
  if (!row) return false;
  if (!(row.isActive === 1 || row.isActive === true)) return false;
  if (isApiKeyExpired(row.expiresAt)) return false;
  return true;
}
