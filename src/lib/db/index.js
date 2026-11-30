// Public API barrel — all DB functions
import { getAdapter } from "./driver.js";
import { stringifyJson, parseJson } from "./helpers/jsonCol.js";
import { keyAccessFromColumns, keyAccessToColumns, validateKeyAccessInput } from "@/shared/utils/keyAccess.js";
import { KEY_ACCESS_UNRESTRICTED } from "@/shared/constants/keyAccess.js";
import {
  computeKeyLimitStatus,
  normalizeExpiresAt,
  validateKeyExpiresAtInput,
  validateKeyLimitInput,
} from "@/shared/utils/keyLimit.js";
import { KEY_LIMIT_UNLIMITED } from "@/shared/constants/keyLimit.js";
import {
  deriveUniqueAccountTag,
  validateAccountTagInput,
  validateAllowedModelsInput,
} from "@/shared/utils/accountIsolation.js";
import { validateModelReasoningInput } from "@/shared/utils/modelReasoning.js";

// Settings
export {
  getSettings, updateSettings, isCloudEnabled, getCloudUrl, exportSettings,
} from "./repos/settingsRepo.js";

// Provider connections
export {
  getProviderConnections, getProviderConnectionById,
  createProviderConnection, updateProviderConnection,
  deleteProviderConnection, deleteProviderConnectionsByProvider,
  reorderProviderConnections, cleanupProviderConnections,
} from "./repos/connectionsRepo.js";

// Provider nodes
export {
  getProviderNodes, getProviderNodeById,
  createProviderNode, updateProviderNode, deleteProviderNode,
} from "./repos/nodesRepo.js";

// Proxy pools
export {
  getProxyPools, getProxyPoolById,
  createProxyPool, updateProxyPool, deleteProxyPool,
} from "./repos/proxyPoolsRepo.js";

// API keys
export {
  getApiKeys, getApiKeyById, getApiKeyByKey, createApiKey, updateApiKey, resetApiKeyUsage, deleteApiKey, validateApiKey,
} from "./repos/apiKeysRepo.js";

// Combos
export {
  getCombos, getComboById, getComboByName,
  createCombo, updateCombo, deleteCombo,
} from "./repos/combosRepo.js";

// Aliases (model + custom + mitm)
export {
  getModelAliases, setModelAlias, deleteModelAlias,
  getCustomModels, addCustomModel, deleteCustomModel,
  getMitmAlias, setMitmAliasAll,
} from "./repos/aliasRepo.js";

// Pricing
export {
  getPricing, getPricingForModel, updatePricing, resetPricing, resetAllPricing,
} from "./repos/pricingRepo.js";

// Disabled models
export {
  getDisabledModels, getDisabledByProvider, disableModels, enableModels,
} from "./repos/disabledModelsRepo.js";

// Usage
export {
  statsEmitter, trackPendingRequest, getActiveRequests,
  saveRequestUsage, getUsageHistory, getUsageStats, getChartData,
  appendRequestLog, getRecentLogs,
} from "./repos/usageRepo.js";

// Request details
export {
  saveRequestDetail, getRequestDetails, getRequestDetailById, getDistinctProviders,
} from "./repos/requestDetailsRepo.js";

const ALLOWED_IMPORT_LIMIT_KEYS = new Set([
  "resetPeriod", "tokenLimit", "tokensUsed", "periodStart", "lastResetAt",
  "nextResetAt", "isExceeded", "remainingTokens",
]);

function parseImportedKeyLimit(k) {
  if (k.limit === undefined) {
    return {
      ...KEY_LIMIT_UNLIMITED,
      tokensUsed: 0,
      periodStart: null,
      lastResetAt: null,
    };
  }
  if (!k.limit || typeof k.limit !== "object" || Array.isArray(k.limit)) {
    throw new Error(`apiKeys ${k.id}: limit must be an object`);
  }
  const extra = Object.keys(k.limit).filter((field) => !ALLOWED_IMPORT_LIMIT_KEYS.has(field));
  if (extra.length > 0) {
    throw new Error(`apiKeys ${k.id}: limit has unexpected field(s) ${extra.join(", ")}`);
  }
  const checked = validateKeyLimitInput({
    resetPeriod: k.limit.resetPeriod,
    tokenLimit: k.limit.tokenLimit,
  });
  if (!checked.ok) {
    throw new Error(`apiKeys ${k.id}: ${checked.error}`);
  }
  let tokensUsed = 0;
  if (k.limit.tokensUsed !== undefined) {
    if (
      typeof k.limit.tokensUsed !== "number"
      || !Number.isSafeInteger(k.limit.tokensUsed)
      || k.limit.tokensUsed < 0
    ) {
      throw new Error(`apiKeys ${k.id}: limit.tokensUsed must be a non-negative safe integer`);
    }
    tokensUsed = k.limit.tokensUsed;
  }
  let periodStart = null;
  if (k.limit.periodStart !== undefined && k.limit.periodStart !== null) {
    if (typeof k.limit.periodStart !== "string" || !Number.isFinite(Date.parse(k.limit.periodStart))) {
      throw new Error(`apiKeys ${k.id}: limit.periodStart must be a valid date string or null`);
    }
    periodStart = k.limit.periodStart;
  }
  let lastResetAt = null;
  if (k.limit.lastResetAt !== undefined && k.limit.lastResetAt !== null) {
    if (typeof k.limit.lastResetAt !== "string" || !Number.isFinite(Date.parse(k.limit.lastResetAt))) {
      throw new Error(`apiKeys ${k.id}: limit.lastResetAt must be a valid date string or null`);
    }
    lastResetAt = k.limit.lastResetAt;
  }
  return {
    resetPeriod: checked.value.resetPeriod,
    tokenLimit: checked.value.tokenLimit,
    tokensUsed,
    periodStart,
    lastResetAt,
  };
}

// Export/import full DB
export async function exportDb() {
  const db = await getAdapter();
  const { exportSettings } = await import("./repos/settingsRepo.js");

  const out = {
    settings: await exportSettings(),
    providerConnections: db.all(`SELECT * FROM providerConnections`).map((r) => {
      const extra = parseJson(r.data, {});
      return {
        ...extra,
        id: r.id,
        provider: r.provider,
        authType: r.authType,
        name: r.name,
        email: r.email,
        priority: r.priority,
        isActive: r.isActive === 1,
        isolated: typeof extra.isolated === "boolean" ? extra.isolated : true,
        allowedModels: Array.isArray(extra.allowedModels) ? extra.allowedModels : [],
        modelReasoning:
          extra.modelReasoning && typeof extra.modelReasoning === "object" && !Array.isArray(extra.modelReasoning)
            ? extra.modelReasoning
            : {},
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    }),
    providerNodes: db.all(`SELECT * FROM providerNodes`).map((r) => ({ ...parseJson(r.data, {}), id: r.id, type: r.type, name: r.name, createdAt: r.createdAt, updatedAt: r.updatedAt })),
    proxyPools: db.all(`SELECT * FROM proxyPools`).map((r) => ({ ...parseJson(r.data, {}), id: r.id, isActive: r.isActive === 1, testStatus: r.testStatus, createdAt: r.createdAt, updatedAt: r.updatedAt })),
    apiKeys: db.all(`SELECT * FROM apiKeys`).map((r) => {
      const limit = computeKeyLimitStatus(r);
      return {
        id: r.id,
        key: r.key,
        name: r.name,
        machineId: r.machineId,
        isActive: r.isActive === 1,
        createdAt: r.createdAt,
        expiresAt: normalizeExpiresAt(r.expiresAt),
        access: keyAccessFromColumns(r.accessRestricted, r.accessAllow),
        limit: {
          resetPeriod: limit.resetPeriod,
          tokenLimit: limit.tokenLimit,
          tokensUsed: limit.tokensUsed,
          periodStart: limit.periodStart,
          lastResetAt: limit.lastResetAt,
        },
      };
    }),
    combos: db.all(`SELECT * FROM combos`).map((r) => ({ id: r.id, name: r.name, kind: r.kind, models: parseJson(r.models, []), createdAt: r.createdAt, updatedAt: r.updatedAt })),
    modelAliases: {},
    customModels: [],
    mitmAlias: {},
    pricing: {},
  };

  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'modelAliases'`)) out.modelAliases[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'customModels'`)) out.customModels.push(parseJson(r.value));
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'mitmAlias'`)) out.mitmAlias[r.key] = parseJson(r.value);
  for (const r of db.all(`SELECT key, value FROM kv WHERE scope = 'pricing'`)) out.pricing[r.key] = parseJson(r.value);

  return out;
}

export async function importDb(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Invalid database payload");
  }
  const db = await getAdapter();

  db.transaction(() => {
    // Wipe all tables (keep _meta)
    db.run(`DELETE FROM settings`);
    db.run(`DELETE FROM providerConnections`);
    db.run(`DELETE FROM providerNodes`);
    db.run(`DELETE FROM proxyPools`);
    db.run(`DELETE FROM apiKeys`);
    db.run(`DELETE FROM combos`);
    db.run(`DELETE FROM kv WHERE scope IN ('modelAliases', 'customModels', 'mitmAlias', 'pricing')`);

    // Settings
    if (payload.settings) {
      db.run(`INSERT INTO settings(id, data) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`, [stringifyJson(payload.settings)]);
    }

    const importedByProvider = new Map();
    for (const c of payload.providerConnections || []) {
      const { id, provider, authType, name, email, priority, isActive, createdAt, updatedAt, ...rest } = c;
      const provKey = provider || "";
      if (!importedByProvider.has(provKey)) importedByProvider.set(provKey, []);
      const seen = importedByProvider.get(provKey);

      const checkedTag = validateAccountTagInput(rest.accountTag);
      const tagTaken = checkedTag.ok && seen.some(
        (item) => item.accountTag.toLowerCase() === checkedTag.value.toLowerCase(),
      );
      const accountTag = checkedTag.ok && !tagTaken
        ? checkedTag.value
        : deriveUniqueAccountTag(
            { preferredTag: rest.accountTag, name, email, displayName: rest.displayName },
            seen,
            id,
          );

      let isolated = true;
      if (rest.isolated !== undefined) {
        if (typeof rest.isolated !== "boolean") {
          throw new Error(`providerConnections ${id}: isolated must be a boolean`);
        }
        isolated = rest.isolated;
      }

      let allowedModels = [];
      if (rest.allowedModels !== undefined) {
        const checkedModels = validateAllowedModelsInput(rest.allowedModels);
        if (!checkedModels.ok) {
          throw new Error(`providerConnections ${id}: ${checkedModels.error}`);
        }
        allowedModels = checkedModels.value;
      }

      let modelReasoning = {};
      if (rest.modelReasoning !== undefined) {
        const checkedReasoning = validateModelReasoningInput(rest.modelReasoning);
        if (!checkedReasoning.ok) {
          throw new Error(`providerConnections ${id}: ${checkedReasoning.error}`);
        }
        modelReasoning = checkedReasoning.value;
      }

      const nextRest = {
        ...rest,
        accountTag,
        isolated,
        allowedModels,
        modelReasoning,
      };
      seen.push({ id, accountTag });

      db.run(
        `INSERT OR REPLACE INTO providerConnections(id, provider, authType, name, email, priority, isActive, data, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, provider, authType || "oauth", name || null, email || null, priority || null, isActive === false ? 0 : 1, stringifyJson(nextRest), createdAt || new Date().toISOString(), updatedAt || new Date().toISOString()]
      );
    }
    for (const n of payload.providerNodes || []) {
      const { id, type, name, createdAt, updatedAt, ...rest } = n;
      db.run(
        `INSERT OR REPLACE INTO providerNodes(id, type, name, data, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
        [id, type || null, name || null, stringifyJson(rest), createdAt || new Date().toISOString(), updatedAt || new Date().toISOString()]
      );
    }
    for (const p of payload.proxyPools || []) {
      const { id, isActive, testStatus, createdAt, updatedAt, ...rest } = p;
      db.run(
        `INSERT OR REPLACE INTO proxyPools(id, isActive, testStatus, data, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
        [id, isActive === false ? 0 : 1, testStatus || "unknown", stringifyJson(rest), createdAt || new Date().toISOString(), updatedAt || new Date().toISOString()]
      );
    }
    for (const k of payload.apiKeys || []) {
      // Per-key access: a backup without `access` (older version) restores
      // unrestricted, exactly as before; a malformed `access` is refused.
      let access = KEY_ACCESS_UNRESTRICTED;
      if (k.access !== undefined) {
        const checked = validateKeyAccessInput(k.access);
        if (!checked.ok) throw new Error(`apiKeys ${k.id}: ${checked.error}`);
        access = checked.value;
      }
      let expiresAt = null;
      if (k.expiresAt !== undefined) {
        const checked = validateKeyExpiresAtInput(k.expiresAt, { allowPast: true });
        if (!checked.ok) throw new Error(`apiKeys ${k.id}: ${checked.error}`);
        expiresAt = checked.value;
      }
      const limit = parseImportedKeyLimit(k);
      const cols = keyAccessToColumns(access);
      db.run(
        `INSERT OR REPLACE INTO apiKeys(id, key, name, machineId, isActive, createdAt, accessRestricted, accessAllow, tokenLimit, resetPeriod, tokensUsed, periodStart, lastResetAt, expiresAt)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          k.id,
          k.key,
          k.name || null,
          k.machineId || null,
          k.isActive === false ? 0 : 1,
          k.createdAt || new Date().toISOString(),
          cols.accessRestricted,
          cols.accessAllow,
          limit.tokenLimit,
          limit.resetPeriod,
          limit.tokensUsed,
          limit.periodStart,
          limit.lastResetAt,
          expiresAt,
        ]
      );
    }
    for (const c of payload.combos || []) {
      db.run(
        `INSERT OR REPLACE INTO combos(id, name, kind, models, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?)`,
        [c.id, c.name, c.kind || null, stringifyJson(c.models || []), c.createdAt || new Date().toISOString(), c.updatedAt || new Date().toISOString()]
      );
    }
    for (const [a, m] of Object.entries(payload.modelAliases || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('modelAliases', ?, ?)`, [a, stringifyJson(m)]);
    }
    for (const m of payload.customModels || []) {
      const k = `${m.providerAlias}|${m.id}|${m.type || "llm"}`;
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('customModels', ?, ?)`, [k, stringifyJson(m)]);
    }
    for (const [tool, mappings] of Object.entries(payload.mitmAlias || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('mitmAlias', ?, ?)`, [tool, stringifyJson(mappings || {})]);
    }
    for (const [provider, models] of Object.entries(payload.pricing || {})) {
      db.run(`INSERT OR REPLACE INTO kv(scope, key, value) VALUES('pricing', ?, ?)`, [provider, stringifyJson(models || {})]);
    }
  });

  return await exportDb();
}

// Eager init helper (optional)
export async function initDb() {
  await getAdapter();
}
