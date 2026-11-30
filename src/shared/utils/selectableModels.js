import { applyQoderModelNames } from "@/shared/utils/providerCustomModels";
// Model-set resolution for dashboard callers that need "the models a user can
// currently route to". The rules mirror ModelSelectModal's picker memo (kept in
// sync by hand for now — adopting this module there is the follow-up that would
// make it a single source). Promoting them out of the CLI tool card is what
// stops "Add All Active Models" from drifting away from the picker: anything
// the picker knows from runtime data (no-auth free providers, user aliases,
// registered custom models, live per-account catalogs, disabled models) used to
// be invisible to other callers.
import { getModelsByProviderId, getModelKind } from "@/shared/constants/models";
import {
  OAUTH_PROVIDERS,
  APIKEY_PROVIDERS,
  FREE_PROVIDERS,
  FREE_TIER_PROVIDERS,
  AI_PROVIDERS,
  isOpenAICompatibleProvider,
  isAnthropicCompatibleProvider,
  getProviderAlias,
} from "@/shared/constants/providers";
import { getDeactivatedProviderIds } from "@/shared/utils/connectionStatus";
import { isModelAllowedOnConnection, splitProviderAccountTag } from "@/shared/utils/accountIsolation";

// Provider order: OAuth first, then Free Tier, then API Key (matches dashboard/providers)
export const PROVIDER_ORDER = [
  ...Object.keys(OAUTH_PROVIDERS),
  ...Object.keys(FREE_PROVIDERS),
  ...Object.keys(FREE_TIER_PROVIDERS),
  ...Object.keys(APIKEY_PROVIDERS),
];

// Authentication requirements are independent of billing category: no-auth
// providers such as SearXNG can live outside the "free" group.
export const NO_AUTH_PROVIDER_IDS = Object.keys(AI_PROVIDERS)
  .filter((id) => AI_PROVIDERS[id].noAuth && !AI_PROVIDERS[id].hidden);

// Providers with per-account live catalogs via /api/providers/[id]/models.
// Static registry stays as fallback when live fetch fails or is empty.
// zed added in #4244: its backend customResolver already returns live models
// but the frontend omitted it, hiding Zed entirely from the Combo picker.
// Providers with per-account live catalogs via /api/providers/[id]/models.
// Single source of truth: ModelSelectModal and the CLI-tool cards import this, so a
// provider supported by that route cannot be missing from just one picker.
export const LIVE_CATALOG_PROVIDERS = ["cursor", "cline", "clinepass", "zed", "claude", "commandcode"];

/**
 * Capabilities carried by a live catalog row, when the provider reports any.
 *
 * Live rows use their own field names (isVL / isReasoning / contextLength) and some
 * providers return only {id,name}; undefined lets callers fall back to /api/models.
 */
export const liveModelCaps = (model) => {
  if (!model) return undefined;
  const { isVL, isReasoning, contextLength, maxTokens, thinking_levels } = model;
  const hasLevels = Array.isArray(thinking_levels) && thinking_levels.length > 0;
  if (
    isVL === undefined &&
    isReasoning === undefined &&
    contextLength === undefined &&
    maxTokens === undefined &&
    !hasLevels
  ) {
    return undefined;
  }
  return {
    vision: isVL === true,
    reasoning: isReasoning === true,
    contextWindow: contextLength,
    maxOutput: maxTokens,
    ...(hasLevels ? { thinking_levels } : {}),
  };
};

export const ALL_PROVIDERS = { ...OAUTH_PROVIDERS, ...FREE_PROVIDERS, ...FREE_TIER_PROVIDERS, ...APIKEY_PROVIDERS };

const asArray = (value) => (Array.isArray(value) ? value : []);

const isLegacyMockConnection = (conn) =>
  Boolean(conn) && conn.isolated === undefined && conn.allowedModels === undefined;

function extractExtraAllowedModels(conns, { aliases = [], providerId, knownIds = [], providerInfo } = {}) {
  const extras = [];
  const seen = new Set(knownIds);
  const hasSearchOrFetch = Boolean(providerInfo?.searchConfig || providerInfo?.fetchConfig);
  for (const conn of asArray(conns)) {
    if (!Array.isArray(conn?.allowedModels)) continue;
    for (const raw of conn.allowedModels) {
      if (typeof raw !== "string") continue;
      const trimmed = raw.trim();
      if (!trimmed || trimmed === "*") continue;
      const firstSlash = trimmed.indexOf("/");
      if (firstSlash > 0 && splitProviderAccountTag(trimmed.slice(0, firstSlash)).hasAccountTag) {
        continue;
      }
      let modelId = trimmed;
      for (const prefix of aliases) {
        if (prefix && modelId.startsWith(`${prefix}/`)) {
          modelId = modelId.slice(prefix.length + 1);
          break;
        }
      }
      if (!modelId || seen.has(modelId)) continue;
      if (hasSearchOrFetch && modelId === providerId) continue;
      seen.add(modelId);
      extras.push({ id: modelId, name: modelId, isCustom: true });
    }
  }
  return extras;
}

function filterByLegacyEnabledModels(list, conns, groupAlias) {
  const explicitEnabled = [];
  for (const conn of asArray(conns)) {
    if (Array.isArray(conn.providerSpecificData?.enabledModels) && conn.providerSpecificData.enabledModels.length > 0) {
      explicitEnabled.push(...conn.providerSpecificData.enabledModels);
    }
  }
  if (explicitEnabled.length === 0) return list;
  const enabledSet = new Set(explicitEnabled);
  return list.filter((m) =>
    enabledSet.has(m.id) ||
    enabledSet.has(m.value) ||
    enabledSet.has(`${groupAlias}/${m.id}`) ||
    (m.value && enabledSet.has(m.value.replace(`${groupAlias}/`, "")))
  );
}

/**
 * Build the grouped, ordered, filtered model list shown by the pickers.
 *
 * @param {object} input
 * @param {Array} [input.connections]     Active connections, already filtered by kind (optional).
 * @param {Array} [input.allConnections]  Every connection, used to resolve custom-provider display names.
 * @param {string|null} [input.kindFilter]  e.g. "image" | "webSearch"; null/undefined = LLM picker.
 * @param {object} [input.modelAliases]   aliasName -> "providerAlias/modelId"
 * @param {Array}  [input.providerNodes]  Compatible-provider nodes
 * @param {Array}  [input.customModels]   Rows from /api/models/custom
 * @param {object} [input.disabledModels] alias -> [modelId]
 * @param {object} [input.liveModels]     { cursor: [], cline: [], clinepass: [], zed: [] }
 * @returns {Object<string, {name: string, alias: string, color: string, models: Array}>}
 */
export function buildModelGroups({
  connections,
  allConnections,
  kindFilter = null,
  modelAliases = {},
  providerNodes = [],
  customModels = [],
  disabledModels = {},
  liveModels = {},
  providers = ALL_PROVIDERS,
} = {}) {
  const filteredActiveProviders = asArray(connections);
  const effectiveConnections = asArray(allConnections ?? connections);
  const providerNodesSafe = asArray(providerNodes);
  const customModelsSafe = asArray(customModels);
  const modelAliasesSafe = modelAliases || {};
  const disabledModelsSafe = disabledModels || {};
  const allProviders = providers || ALL_PROVIDERS;
  // Paused providers (every connection of theirs is inactive) drop out; providers
  // with no connection row at all stay, e.g. keyless local endpoints.
  const deactivatedProviderIds = getDeactivatedProviderIds(effectiveConnections);
  const live = liveModels || {};

  const groups = {};

  // Kinds where the provider IS the model (no per-model selection needed)
  const PROVIDER_AS_MODEL_KINDS = new Set(["webSearch", "webFetch"]);
  // Kinds that map directly to model.type field
  const TYPED_KINDS = new Set(["image", "tts", "stt", "embedding", "imageToText", "systemone"]);
  // For these kinds, providers without hardcoded models can still be picked (provider-as-model fallback)
  const ALLOW_PROVIDER_FALLBACK_KINDS = new Set(["tts", "image", "webFetch"]);

  // Filter a models[] array by kindFilter (keep only matching kind)
  const filterByKind = (models) => {
    // No kindFilter means the LLM selector. Keep custom models visible because
    // user-added models may have typed capabilities (for example imageToText)
    // while still being valid chat/combo targets.
    if (!kindFilter) return models.filter((m) => m.isPlaceholder || m.isCustom || !getModelKind(m) || getModelKind(m) === "llm");
    if (!TYPED_KINDS.has(kindFilter)) return models;
    return models.filter((m) => m.isPlaceholder || getModelKind(m) === kindFilter);
  };

  // Get all active provider IDs from connections (filtered by kindFilter if set)
  const activeConnectionIds = filteredActiveProviders.map(p => p.provider);

  // No-auth providers: filter by kindFilter as well
  const noAuthIds = (kindFilter
    ? NO_AUTH_PROVIDER_IDS.filter((id) => (AI_PROVIDERS[id]?.serviceKinds || ["llm"]).includes(kindFilter))
    : NO_AUTH_PROVIDER_IDS).filter((id) => !deactivatedProviderIds.has(id));

  // Compatible nodes (OpenAI/Anthropic Compatible) that already have user-added
  // custom models should be selectable even without an API-key connection. Local /
  // self-hosted endpoints (Ollama, internal relays, etc.) don't always need a stored
  // key, so gating on connections hides models the user already added. These nodes
  // are LLM-only, so only surface them when no kind filter is active.
  // See #4177, #2113, #2119, #1988.
  const existingNodeIds = new Set((providerNodesSafe || []).map((n) => n?.id).filter(Boolean));
  const compatibleNodeIds = kindFilter
    ? []
    : customModelsSafe
        .map((m) => m.providerAlias)
        .filter((alias) =>
          (isOpenAICompatibleProvider(alias) || isAnthropicCompatibleProvider(alias)) &&
          existingNodeIds.has(alias) &&
          !deactivatedProviderIds.has(alias)
        );

  // Only show connected providers (including both standard and custom)
  const providerIdsToShow = new Set([
    ...activeConnectionIds,  // Only connected providers
    ...noAuthIds,            // No-auth providers (kind-filtered)
    ...compatibleNodeIds,    // Compatible nodes with user-added models
  ].filter((id) => !deactivatedProviderIds.has(id)));

  // Sort by PROVIDER_ORDER
  const sortedProviderIds = [...providerIdsToShow].sort((a, b) => {
    const indexA = PROVIDER_ORDER.indexOf(a);
    const indexB = PROVIDER_ORDER.indexOf(b);
    return (indexA === -1 ? 999 : indexA) - (indexB === -1 ? 999 : indexB);
  });

  sortedProviderIds.forEach((providerId) => {
    const alias = getProviderAlias(providerId);
    const providerInfo = allProviders[providerId] || { name: providerId, color: "#666" };
    const isCustomProvider = isOpenAICompatibleProvider(providerId) || isAnthropicCompatibleProvider(providerId);

    const providerConns = filteredActiveProviders.filter((p) => p.provider === providerId);
    const legacyConns = providerConns.filter(isLegacyMockConnection);
    const realConns = providerConns.filter((c) => !isLegacyMockConnection(c));
    const sharedRealConns = realConns.filter((c) => c.isolated !== true);
    const isolatedConns = realConns
      .filter((c) => c.isolated === true && typeof c.accountTag === "string" && c.accountTag.trim() !== "")
      .sort((a, b) => (typeof a.priority === "number" ? a.priority : 999) - (typeof b.priority === "number" ? b.priority : 999));

    const hasSharedGroup =
      legacyConns.length > 0 ||
      sharedRealConns.length > 0 ||
      providerConns.length === 0;
    const isLegacyOrNoAuthShared = legacyConns.length > 0 || providerConns.length === 0;

    const disabledIds = new Set([
      ...(disabledModelsSafe[alias] || []),
      ...(disabledModelsSafe[providerId] || []),
    ]);
    const removeDisabled = (list) =>
      disabledIds.size === 0 ? list : list.filter((m) => !disabledIds.has(m.id));

    // For provider-as-model kinds (webSearch/webFetch): emit a single entry where value === providerId (or providerId@tag)
    if (kindFilter && PROVIDER_AS_MODEL_KINDS.has(kindFilter)) {
      if (hasSharedGroup) {
        const canUseShared = isLegacyOrNoAuthShared || sharedRealConns.some((c) =>
          isModelAllowedOnConnection(c, null, { isProviderAsModel: true, providerId })
        );
        if (canUseShared) {
          let sharedModels = removeDisabled([{ id: providerId, name: providerInfo.name, value: providerId }]);
          if (legacyConns.length > 0) {
            sharedModels = filterByLegacyEnabledModels(sharedModels, legacyConns, alias);
          }
          if (sharedModels.length > 0) {
            groups[providerId] = {
              name: providerInfo.name,
              alias,
              color: providerInfo.color,
              models: sharedModels,
            };
          }
        }
      }

      for (const conn of isolatedConns) {
        if (disabledIds.has(providerId)) continue;
        if (!isModelAllowedOnConnection(conn, null, { isProviderAsModel: true, providerId })) continue;
        const tag = conn.accountTag.trim();
        groups[`${providerId}@${tag}`] = {
          name: `${providerInfo.name} (@${tag})`,
          alias: `${alias}@${tag}`,
          color: providerInfo.color,
          providerId,
          accountTag: tag,
          isIsolated: true,
          connectionId: conn.id,
          connectionName: conn.name || conn.email || "",
          models: [
            {
              id: providerId,
              name: `${providerInfo.name} (@${tag})`,
              value: `${providerId}@${tag}`,
              accountTag: tag,
            },
          ],
        };
      }
      return;
    }

    if (providerInfo.passthroughModels) {
      const matchedNode = providerNodesSafe.find((node) => node.id === providerId);
      const baseDisplayName = matchedNode?.name || providerInfo.name;
      const aliasModels = Object.entries(modelAliasesSafe)
        .filter(([, fullModel]) => typeof fullModel === "string" && fullModel.startsWith(`${alias}/`))
        .map(([aliasName, fullModel]) => ({
          id: fullModel.replace(`${alias}/`, ""),
          name: aliasName,
          value: fullModel,
        }));
      const customRegisteredModels = customModelsSafe
        .filter((m) => m.providerAlias === alias)
        .map((m) => ({
          id: m.id,
          name: m.name || m.id,
          value: `${alias}/${m.id}`,
          kind: getModelKind(m),
          isCustom: true,
        }));

      const isTypedKind = Boolean(kindFilter && TYPED_KINDS.has(kindFilter));
      let baseCandidates;
      if (isTypedKind) {
        const registeredTyped = customRegisteredModels.filter((m) => getModelKind(m) === kindFilter);
        baseCandidates = [
          ...registeredTyped,
          ...getModelsByProviderId(providerId)
            .filter((m) => getModelKind(m) === kindFilter)
            .map((m) => ({ id: m.id, name: m.name, value: `${alias}/${m.id}`, kind: getModelKind(m) }))
            .filter((m) => !registeredTyped.some((registered) => registered.value === m.value)),
        ];
      } else {
        // LLM/null kind: merge hardcoded models (e.g. mimo-free → mimo-auto) with user-added models.
        const liveProviderModels = asArray(live[providerId]);
        const registeredLlms = customRegisteredModels.filter((m) => !getModelKind(m) || getModelKind(m) === "llm");
        const seen = new Set([...aliasModels, ...registeredLlms].map((m) => m.value));
        const hardcoded = (liveProviderModels.length > 0 ? liveProviderModels : getModelsByProviderId(providerId))
          .filter((m) => !getModelKind(m) || getModelKind(m) === "llm")
          .map((m) => ({ id: m.id, name: m.name, value: `${alias}/${m.id}`, kind: getModelKind(m), caps: liveModelCaps(m) }))
          .filter((m) => !seen.has(m.value));
        baseCandidates = [
          ...registeredLlms,
          ...aliasModels.filter((m) => !registeredLlms.some((registered) => registered.value === m.value)),
          ...hardcoded,
        ];
      }

      if (hasSharedGroup) {
        let combined = baseCandidates;
        if (isLegacyOrNoAuthShared) {
          if (isTypedKind && combined.length === 0 && ALLOW_PROVIDER_FALLBACK_KINDS.has(kindFilter)) {
            const supports = (providerInfo.serviceKinds || ["llm"]).includes(kindFilter);
            if (supports) combined = [{ id: providerId, name: providerInfo.name, value: alias }];
          }
          combined = removeDisabled(combined);
          if (legacyConns.length > 0) {
            combined = filterByLegacyEnabledModels(combined, legacyConns, alias);
          }
        } else {
          if (!isTypedKind) {
            const extras = extractExtraAllowedModels(sharedRealConns, {
              aliases: [alias, providerId],
              providerId,
              knownIds: combined.map((m) => m.id),
              providerInfo,
            }).map((m) => ({ ...m, value: `${alias}/${m.id}` }));
            combined = [...combined, ...extras];
          }
          combined = removeDisabled(combined).filter((m) =>
            sharedRealConns.some((c) => isModelAllowedOnConnection(c, m.id))
          );
          if (isTypedKind && baseCandidates.length === 0 && combined.length === 0 && ALLOW_PROVIDER_FALLBACK_KINDS.has(kindFilter)) {
            const supports = (providerInfo.serviceKinds || ["llm"]).includes(kindFilter);
            const canUse = supports && !disabledIds.has(providerId) && sharedRealConns.some((c) =>
              isModelAllowedOnConnection(c, null, { isProviderAsModel: true, providerId })
            );
            if (canUse) combined = [{ id: providerId, name: providerInfo.name, value: alias }];
          }
        }

        if (combined.length > 0) {
          groups[providerId] = {
            name: baseDisplayName,
            alias,
            color: providerInfo.color,
            models: combined,
          };
        }
      }

      for (const conn of isolatedConns) {
        const tag = conn.accountTag.trim();
        const scopedAlias = `${alias}@${tag}`;
        let candidates = baseCandidates;
        if (!isTypedKind) {
          const extras = extractExtraAllowedModels([conn], {
            aliases: [alias, providerId],
            providerId,
            knownIds: baseCandidates.map((m) => m.id),
            providerInfo,
          });
          candidates = [...baseCandidates, ...extras];
        }
        let isolatedModels = removeDisabled(candidates)
          .filter((m) => isModelAllowedOnConnection(conn, m.id))
          .map((m) => ({ ...m, value: `${scopedAlias}/${m.id}` }));

        if (isTypedKind && baseCandidates.length === 0 && isolatedModels.length === 0 && ALLOW_PROVIDER_FALLBACK_KINDS.has(kindFilter)) {
          const supports = (providerInfo.serviceKinds || ["llm"]).includes(kindFilter);
          if (
            supports &&
            !disabledIds.has(providerId) &&
            isModelAllowedOnConnection(conn, null, { isProviderAsModel: true, providerId })
          ) {
            isolatedModels = [{
              id: providerId,
              name: `${providerInfo.name} (@${tag})`,
              value: scopedAlias,
              accountTag: tag,
            }];
          }
        }

        if (isolatedModels.length > 0) {
          groups[`${providerId}@${tag}`] = {
            name: `${baseDisplayName} (@${tag})`,
            alias: scopedAlias,
            color: providerInfo.color,
            providerId,
            accountTag: tag,
            isIsolated: true,
            connectionId: conn.id,
            connectionName: conn.name || conn.email || "",
            models: isolatedModels,
          };
        }
      }
    } else if (isCustomProvider) {
      // Custom (openai/anthropic-compatible) providers are LLM-only — skip for typed media kinds
      if (kindFilter && TYPED_KINDS.has(kindFilter)) return;
      const matchedNode = providerNodesSafe.find((node) => node.id === providerId);

      // Aliases are stored using the raw providerId as key (e.g. "openai-compatible-chat-<uuid>/glm-4.7"),
      // so we must filter by providerId, not by the display prefix.
      const baseNodeModels = Object.entries(modelAliasesSafe)
        .filter(([, fullModel]) => typeof fullModel === "string" && fullModel.startsWith(`${providerId}/`))
        .map(([aliasName, fullModel]) => ({
          id: fullModel.replace(`${providerId}/`, ""),
          name: aliasName,
        }));

      const baseRegisteredCustom = customModelsSafe
        .filter((m) => m.providerAlias === providerId)
        .map((m) => ({
          id: m.id,
          name: m.name || m.id,
          isCustom: true,
        }));

      const seenBaseIds = new Set(baseNodeModels.map((m) => m.id));
      const baseMergedModels = [
        ...baseNodeModels,
        ...baseRegisteredCustom.filter((m) => !seenBaseIds.has(m.id)),
      ];

      if (hasSharedGroup) {
        const connection =
          legacyConns[0] ||
          sharedRealConns[0] ||
          effectiveConnections.find((p) => p.provider === providerId);
        const displayName = matchedNode?.name || connection?.name || providerInfo.name;
        const nodePrefix = connection?.providerSpecificData?.prefix || matchedNode?.prefix || providerId;

        const withValues = baseMergedModels.map((m) => ({
          ...m,
          value: `${nodePrefix}/${m.id}`,
        }));

        if (isLegacyOrNoAuthShared) {
          const modelsToShow = withValues.length > 0 ? withValues : [{
            id: `__placeholder__${providerId}`,
            name: `${nodePrefix}/model-id`,
            value: `${nodePrefix}/model-id`,
            isPlaceholder: true,
          }];
          let finalModels = removeDisabled(modelsToShow);
          if (legacyConns.length > 0) {
            finalModels = filterByLegacyEnabledModels(finalModels, legacyConns, nodePrefix);
          }
          if (finalModels.length > 0) {
            groups[providerId] = {
              name: displayName,
              alias: nodePrefix,
              color: providerInfo.color,
              models: finalModels,
              isCustom: true,
              hasModels: withValues.length > 0,
            };
          }
        } else {
          const extras = extractExtraAllowedModels(sharedRealConns, {
            aliases: [nodePrefix, matchedNode?.prefix, providerId],
            providerId,
            knownIds: withValues.map((m) => m.id),
            providerInfo,
          }).map((m) => ({ ...m, value: `${nodePrefix}/${m.id}` }));
          const finalModels = removeDisabled([...withValues, ...extras]).filter((m) =>
            sharedRealConns.some((c) => isModelAllowedOnConnection(c, m.id))
          );
          if (finalModels.length > 0) {
            groups[providerId] = {
              name: displayName,
              alias: nodePrefix,
              color: providerInfo.color,
              models: finalModels,
              isCustom: true,
              hasModels: true,
            };
          }
        }
      }

      for (const conn of isolatedConns) {
        const tag = conn.accountTag.trim();
        const connPrefix = conn.providerSpecificData?.prefix || matchedNode?.prefix || providerId;
        const baseDisplayName = matchedNode?.name || conn.name || providerInfo.name;
        const scopedAlias = `${connPrefix}@${tag}`;
        const extras = extractExtraAllowedModels([conn], {
          aliases: [connPrefix, matchedNode?.prefix, providerId],
          providerId,
          knownIds: baseMergedModels.map((m) => m.id),
          providerInfo,
        });
        const isolatedModels = removeDisabled([...baseMergedModels, ...extras])
          .filter((m) => isModelAllowedOnConnection(conn, m.id))
          .map((m) => ({ ...m, value: `${scopedAlias}/${m.id}` }));

        if (isolatedModels.length > 0) {
          groups[`${providerId}@${tag}`] = {
            name: `${baseDisplayName} (@${tag})`,
            alias: scopedAlias,
            color: providerInfo.color,
            providerId,
            accountTag: tag,
            isIsolated: true,
            connectionId: conn.id,
            connectionName: conn.name || conn.email || "",
            isCustom: true,
            hasModels: true,
            models: isolatedModels,
          };
        }
      }
    } else {
      const liveModels = asArray(live[providerId]);
      const hardcodedModels = liveModels.length > 0
        ? liveModels
        : getModelsByProviderId(providerId);
      const hardcodedIds = new Set(hardcodedModels.map((m) => m.id));

      // Custom models: if no hardcoded models (e.g. openrouter), show all aliases for this provider
      // Otherwise only show aliases where aliasName === modelId ("Add Model" button pattern)
      const hasHardcoded = hardcodedModels.length > 0;
      const customAliasModels = Object.entries(modelAliasesSafe)
        .filter(([aliasName, fullModel]) =>
          typeof fullModel === "string" &&
          fullModel.startsWith(`${alias}/`) &&
          (hasHardcoded ? aliasName === fullModel.replace(`${alias}/`, "") : true) &&
          !hardcodedIds.has(fullModel.replace(`${alias}/`, ""))
        )
        .map(([aliasName, fullModel]) => {
          const modelId = fullModel.replace(`${alias}/`, "");
          return { id: modelId, name: aliasName, value: fullModel, isCustom: true };
        });

      // Custom models registered via /api/models/custom (provider "Add Model" button)
      const customAliasIds = new Set(customAliasModels.map((m) => m.id));
      const customRegisteredModels = customModelsSafe
        .filter((m) => m.providerAlias === alias && !hardcodedIds.has(m.id) && !customAliasIds.has(m.id))
        .map((m) => ({ id: m.id, name: m.name || m.id, value: `${alias}/${m.id}`, isCustom: true }));

      const merged = [
        ...applyQoderModelNames(hardcodedModels, customModelsSafe, alias).map((m) => ({
          id: m.id,
          name: m.name,
          value: `${alias}/${m.id}`,
          kind: getModelKind(m),
          caps: liveModelCaps(m),
        })),
        ...customAliasModels,
        ...customRegisteredModels,
      ];
      // Dedupe by value (alias may equal hardcoded id, causing React key collision)
      const seen = new Set();
      const dedupedMerged = merged.filter((m) => {
        if (seen.has(m.value)) return false;
        seen.add(m.value);
        return true;
      });

      if (hasSharedGroup) {
        if (isLegacyOrNoAuthShared) {
          let allModels = filterByKind(dedupedMerged);
          // Provider-as-model fallback: providers that support the kind but have no hardcoded models
          // can still be picked (value = providerAlias). Skips embedding (always needs model).
          if (allModels.length === 0 && kindFilter && ALLOW_PROVIDER_FALLBACK_KINDS.has(kindFilter)) {
            const supports = (providerInfo.serviceKinds || ["llm"]).includes(kindFilter);
            if (supports) {
              allModels = [{ id: providerId, name: providerInfo.name, value: alias }];
            }
          }
          allModels = removeDisabled(allModels);
          if (legacyConns.length > 0) {
            allModels = filterByLegacyEnabledModels(allModels, legacyConns, alias);
          }
          if (allModels.length > 0) {
            groups[providerId] = {
              name: providerInfo.name,
              alias,
              color: providerInfo.color,
              models: allModels,
            };
          }
        } else {
          const extras = extractExtraAllowedModels(sharedRealConns, {
            aliases: [alias, providerId],
            providerId,
            knownIds: dedupedMerged.map((m) => m.id),
            providerInfo,
          }).map((m) => ({ ...m, value: `${alias}/${m.id}` }));
          const kindFilteredBase = filterByKind(dedupedMerged);
          let allModels = removeDisabled(filterByKind([...dedupedMerged, ...extras])).filter((m) =>
            sharedRealConns.some((c) => isModelAllowedOnConnection(c, m.id))
          );
          if (
            kindFilteredBase.length === 0 &&
            allModels.length === 0 &&
            kindFilter &&
            ALLOW_PROVIDER_FALLBACK_KINDS.has(kindFilter)
          ) {
            const supports = (providerInfo.serviceKinds || ["llm"]).includes(kindFilter);
            const canUse =
              supports &&
              !disabledIds.has(providerId) &&
              sharedRealConns.some((c) => isModelAllowedOnConnection(c, null, { isProviderAsModel: true, providerId }));
            if (canUse) {
              allModels = [{ id: providerId, name: providerInfo.name, value: alias }];
            }
          }
          if (allModels.length > 0) {
            groups[providerId] = {
              name: providerInfo.name,
              alias,
              color: providerInfo.color,
              models: allModels,
            };
          }
        }
      }

      for (const conn of isolatedConns) {
        const tag = conn.accountTag.trim();
        const scopedAlias = `${alias}@${tag}`;
        const extras = extractExtraAllowedModels([conn], {
          aliases: [alias, providerId],
          providerId,
          knownIds: dedupedMerged.map((m) => m.id),
          providerInfo,
        });
        const kindFilteredBase = filterByKind(dedupedMerged);
        let isolatedModels = removeDisabled(filterByKind([...dedupedMerged, ...extras]))
          .filter((m) => isModelAllowedOnConnection(conn, m.id))
          .map((m) => ({ ...m, value: `${scopedAlias}/${m.id}` }));

        if (
          kindFilteredBase.length === 0 &&
          isolatedModels.length === 0 &&
          kindFilter &&
          ALLOW_PROVIDER_FALLBACK_KINDS.has(kindFilter)
        ) {
          const supports = (providerInfo.serviceKinds || ["llm"]).includes(kindFilter);
          if (
            supports &&
            !disabledIds.has(providerId) &&
            isModelAllowedOnConnection(conn, null, { isProviderAsModel: true, providerId })
          ) {
            isolatedModels = [{
              id: providerId,
              name: `${providerInfo.name} (@${tag})`,
              value: scopedAlias,
              accountTag: tag,
            }];
          }
        }

        if (isolatedModels.length > 0) {
          groups[`${providerId}@${tag}`] = {
            name: `${providerInfo.name} (@${tag})`,
            alias: scopedAlias,
            color: providerInfo.color,
            providerId,
            accountTag: tag,
            isIsolated: true,
            connectionId: conn.id,
            connectionName: conn.name || conn.email || "",
            models: isolatedModels,
          };
        }
      }
    }
  });

  return groups;
}

/**
 * Flatten grouped models to the routing values a caller can hand to a tool
 * ("alias/model-id"). Used by "Add All Active Models"; the picker reads groups
 * directly so it keeps names/kinds.
 */
export function collectModelValues(groups) {
  const values = [];
  const seen = new Set();
  Object.values(groups || {}).forEach((group) => {
    asArray(group?.models).forEach((model) => {
      const value = typeof model === "string" ? model : model?.value;
      if (!value || seen.has(value)) return;
      seen.add(value);
      values.push(value);
    });
  });
  return values;
}
