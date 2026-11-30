import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aggregateComboCapabilities,
  setCatalogSource,
} from "../../open-sse/providers/capabilities.js";
import { augmentModelsWithCapacityAdapter } from "../../open-sse/services/capacityAdapter.js";
import { resolveCaps } from "@/shared/hooks/useModelCaps.js";

const db = vi.hoisted(() => ({
  getProviderConnections: vi.fn(),
  getCombos: vi.fn(),
  getCustomModels: vi.fn(),
  getModelAliases: vi.fn(),
}));

const disabledDb = vi.hoisted(() => ({
  getDisabledModels: vi.fn(),
}));

vi.mock("@/lib/localDb", () => db);
vi.mock("@/lib/disabledModelsDb", () => disabledDb);

const { buildModelsList } = await import("../../src/app/api/v1/models/route.js");

beforeEach(() => {
  vi.clearAllMocks();
  db.getProviderConnections.mockResolvedValue([]);
  db.getCombos.mockResolvedValue([]);
  db.getCustomModels.mockResolvedValue([]);
  db.getModelAliases.mockResolvedValue({});
  disabledDb.getDisabledModels.mockResolvedValue({});
  setCatalogSource(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setCatalogSource(null);
});

describe("/v1/models clean isolation behavior", () => {
  it("hides all provider models when all connections are isolated, skips live/compatible fetches, and keeps combos + valid clean aliases without leaking @tag", async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error("Should never be called for isolated connections");
    });
    vi.stubGlobal("fetch", fetchSpy);

    db.getProviderConnections.mockResolvedValue([
      {
        id: "cx-iso-1",
        provider: "codex",
        isActive: true,
        accountTag: "akun1",
        isolated: true,
        allowedModels: ["gpt-5.3-codex", "gpt-5.6-sol"],
      },
      {
        id: "cmc-iso-1",
        provider: "commandcode",
        isActive: true,
        accountTag: "akun1",
        isolated: true,
        allowedModels: ["claude-sonnet-5-5"],
        apiKey: "user_secret",
      },
      {
        id: "oct-iso-1",
        provider: "openai-compatible-chat-1",
        isActive: true,
        accountTag: "key1",
        isolated: true,
        allowedModels: ["model-a"],
        apiKey: "sk-oct",
        providerSpecificData: {
          prefix: "oct",
          baseUrl: "https://oct.example.test/v1",
        },
      },
      // Also isolate opencode so noAuth fallback doesn't pollute assertions
      {
        id: "oc-iso",
        provider: "opencode",
        isActive: true,
        accountTag: "priv",
        isolated: true,
        allowedModels: ["big-pickle"],
      },
    ]);

    db.getCombos.mockResolvedValue([
      { name: "codex-combo", models: ["cx@akun1/gpt-5.3-codex", "cx@akun2/gpt-5.3-codex"] },
      { name: "sol-combo", models: ["cx@akun1/gpt-5.6-sol"] },
    ]);

    db.getModelAliases.mockResolvedValue({
      "codex-pribadi": "cx@akun1/gpt-5.3-codex",
      "sol-pribadi": "cx@akun1/gpt-5.6-sol",
      "disallowed-alias": "cx@akun1/gpt-5.4",
      "missing-tag-alias": "cx@unknown/gpt-5.3-codex",
      "empty-tag-alias": "cx@/gpt-5.3-codex",
      "oct-pribadi": "oct@key1/model-a",
      "codex-combo": "cx@akun1/gpt-5.3-codex", // collides with combo name -> combo wins
    });

    const models = await buildModelsList(["llm"]);
    const ids = models.map((m) => m.id);

    // Live resolver (commandcode) & compatible fetch (openai-compatible) must not be triggered
    expect(fetchSpy).not.toHaveBeenCalled();

    // No provider listing or @accountTag leaked anywhere
    expect(ids.some((id) => id.includes("@"))).toBe(false);
    expect(ids.some((id) => id.startsWith("cx/"))).toBe(false);
    expect(ids.some((id) => id.startsWith("cmc/"))).toBe(false);
    expect(ids.some((id) => id.startsWith("oct/"))).toBe(false);

    // Combos are published with accurate capabilities & context limits
    const codexCombo = models.find((m) => m.id === "codex-combo");
    expect(codexCombo).toMatchObject({
      id: "codex-combo",
      owned_by: "combo",
      context_length: 400000,
      max_completion_tokens: 128000,
      capabilities: {
        reasoning: true,
        search: true,
        contextWindow: 400000,
        maxOutput: 128000,
      },
    });

    const solCombo = models.find((m) => m.id === "sol-combo");
    expect(solCombo).toMatchObject({
      id: "sol-combo",
      owned_by: "combo",
      context_length: 372000,
      max_completion_tokens: 128000,
      capabilities: {
        contextWindow: 372000,
        maxOutput: 128000,
      },
    });

    // Valid clean aliases pointing to allowed isolated seats are published cleanly
    const codexAlias = models.find((m) => m.id === "codex-pribadi");
    expect(codexAlias).toMatchObject({
      id: "codex-pribadi",
      owned_by: "alias",
      context_length: 400000,
      max_completion_tokens: 128000,
    });

    const solAlias = models.find((m) => m.id === "sol-pribadi");
    expect(solAlias).toMatchObject({
      id: "sol-pribadi",
      owned_by: "alias",
      context_length: 372000,
      max_completion_tokens: 128000,
    });

    expect(ids).toContain("oct-pribadi");
    expect(models.find((m) => m.id === "oct-pribadi")).toMatchObject({
      id: "oct-pribadi",
      owned_by: "alias",
    });

    // Invalid or disallowed aliases are never published
    expect(ids).not.toContain("disallowed-alias");
    expect(ids).not.toContain("missing-tag-alias");
    expect(ids).not.toContain("empty-tag-alias");

    // Combo collision keeps owned_by: "combo"
    expect(models.filter((m) => m.id === "codex-combo")).toHaveLength(1);
    expect(codexCombo.owned_by).toBe("combo");
  });

  it("publishes only union of allowedModels from shared (isolated:false) accounts when mixed with isolated accounts", async () => {
    db.getProviderConnections.mockResolvedValue([
      {
        id: "cx-iso",
        provider: "codex",
        isActive: true,
        accountTag: "akun1",
        isolated: true,
        allowedModels: ["gpt-5.3-codex"],
        // Legacy enabledModels must NOT leak or block real connections
        providerSpecificData: { enabledModels: ["gpt-6.2-sol"] },
      },
      {
        id: "cx-shared-1",
        provider: "codex",
        isActive: true,
        accountTag: "akun2",
        isolated: false,
        allowedModels: ["gpt-5.4"],
        providerSpecificData: { enabledModels: ["gpt-6.2-sol"] },
      },
      {
        id: "cx-shared-2",
        provider: "codex",
        isActive: true,
        accountTag: "akun3",
        isolated: false,
        allowedModels: ["gpt-5.1-codex-mini"],
      },
    ]);

    const models = await buildModelsList(["llm"], { skipDynamicFetch: true });
    const codexIds = models.filter((m) => m.owned_by === "cx").map((m) => m.id);

    expect(codexIds).toEqual(["cx/gpt-5.4", "cx/gpt-5.1-codex-mini"]);
    expect(models.some((m) => m.id.includes("@"))).toBe(false);
    expect(codexIds).not.toContain("cx/gpt-5.3-codex");
    expect(codexIds).not.toContain("cx/gpt-6.2-sol");
  });

  it("hides provider entirely when shared accounts have empty allowedModels", async () => {
    db.getProviderConnections.mockResolvedValue([
      {
        id: "cx-shared-empty",
        provider: "codex",
        isActive: true,
        accountTag: "akun1",
        isolated: false,
        allowedModels: [],
        providerSpecificData: { enabledModels: ["gpt-6.2-sol"] },
      },
    ]);

    const models = await buildModelsList(["llm"], { skipDynamicFetch: true });
    expect(models.some((m) => m.owned_by === "cx")).toBe(false);
  });

  it("gates shared webSearch/webFetch on isModelAllowedOnConnection(provider-as-model)", async () => {
    // 1. Isolated only -> hidden
    db.getProviderConnections.mockResolvedValueOnce([
      {
        id: "tv-iso",
        provider: "tavily",
        isActive: true,
        accountTag: "kerja",
        isolated: true,
        allowedModels: ["tavily"],
      },
    ]);
    let web = await buildModelsList(["webSearch", "webFetch"]);
    expect(web.some((m) => m.owned_by === "tavily")).toBe(false);

    // 2. Shared with empty allowedModels -> hidden
    db.getProviderConnections.mockResolvedValueOnce([
      {
        id: "tv-shared-empty",
        provider: "tavily",
        isActive: true,
        accountTag: "kerja",
        isolated: false,
        allowedModels: [],
      },
    ]);
    web = await buildModelsList(["webSearch", "webFetch"]);
    expect(web.some((m) => m.owned_by === "tavily")).toBe(false);

    // 3. Shared allowing tavily -> search + fetch exposed
    db.getProviderConnections.mockResolvedValueOnce([
      {
        id: "tv-shared-ok",
        provider: "tavily",
        isActive: true,
        accountTag: "kerja",
        isolated: false,
        allowedModels: ["tavily"],
      },
    ]);
    web = await buildModelsList(["webSearch", "webFetch"]);
    expect(web.filter((m) => m.owned_by === "tavily").map((m) => m.id)).toEqual([
      "tavily/search",
      "tavily/fetch",
    ]);

    // 4. Shared allowing "*" -> search + fetch exposed
    db.getProviderConnections.mockResolvedValueOnce([
      {
        id: "tv-shared-wild",
        provider: "tavily",
        isActive: true,
        accountTag: "kerja",
        isolated: false,
        allowedModels: ["*"],
      },
    ]);
    web = await buildModelsList(["webSearch", "webFetch"]);
    expect(web.filter((m) => m.owned_by === "tavily").map((m) => m.id)).toEqual([
      "tavily/search",
      "tavily/fetch",
    ]);
  });

  it("comboSeatCapabilities resolves provider-scoped limits for tagged seats with thinking suffixes", async () => {
    db.getProviderConnections.mockResolvedValue([
      {
        id: "cx-1",
        provider: "codex",
        isActive: true,
        accountTag: "akun1",
        isolated: true,
        allowedModels: ["gpt-5.6-sol"],
      },
    ]);
    db.getCombos.mockResolvedValue([
      { name: "sol-thinking-combo", models: ["cx@akun1/gpt-5.6-sol(high)"] },
    ]);

    const models = await buildModelsList(["llm"]);
    const combo = models.find((m) => m.id === "sol-thinking-combo");
    expect(combo).toMatchObject({
      context_length: 372000,
      max_completion_tokens: 128000,
      capabilities: {
        contextWindow: 372000,
        maxOutput: 128000,
      },
    });
  });

  it("keeps @accountTag aliases published even when disabledModels disables the shared pool model", async () => {
    db.getProviderConnections.mockResolvedValue([
      {
        id: "ag-iso",
        provider: "antigravity",
        isActive: true,
        accountTag: "indeepcleaningid",
        isolated: true,
        allowedModels: ["gemini-4-hydrogen-low"],
      },
      {
        id: "ag-shared",
        provider: "antigravity",
        isActive: true,
        accountTag: "shared",
        isolated: false,
        allowedModels: ["gemini-4-hydrogen-low", "gemini-4-hydrogen-high"],
      },
    ]);
    db.getModelAliases.mockResolvedValue({
      "mindi-iso-low": "ag@indeepcleaningid/gemini-4-hydrogen-low",
      "mindi-shared-low": "ag/gemini-4-hydrogen-low",
      "mindi-shared-high": "ag/gemini-4-hydrogen-high",
    });
    disabledDb.getDisabledModels.mockResolvedValue({
      ag: ["gemini-4-hydrogen-low"],
    });

    const models = await buildModelsList(["llm"]);
    const ids = models.map((m) => m.id);

    expect(ids).toContain("mindi-iso-low");
    expect(ids).not.toContain("mindi-shared-low");
    expect(ids).toContain("mindi-shared-high");
    expect(ids).not.toContain("ag/gemini-4-hydrogen-low");
    expect(ids).toContain("ag/gemini-4-hydrogen-high");
  });
});

describe("Tagged provider@accountTag/model in capabilities, capacityAdapter & useModelCaps", () => {
  it("aggregateComboCapabilities strips @accountTag for local lookup while passing original fullId to resolveCaps", () => {
    const seen = [];
    const caps = aggregateComboCapabilities(
      ["cx@akun1/gpt-5.6-sol", "cx@akun2/gpt-5.3-codex"],
      null,
      (fullId) => {
        seen.push(fullId);
        return null;
      },
    );

    expect(seen).toEqual(["cx@akun1/gpt-5.6-sol", "cx@akun2/gpt-5.3-codex"]);
    expect(caps.contextWindow).toBe(372000);
    expect(caps.maxOutput).toBe(128000);
    expect(caps.reasoning).toBe(true);
    expect(caps.search).toBe(true);
  });

  it("augmentModelsWithCapacityAdapter strips @accountTag and resolves provider alias in modelSatisfies", () => {
    const settings = {
      capacityAdapter: {
        vision: {
          enabled: true,
          models: ["codex@akun2/gpt-5.6-sol"],
        },
      },
    };

    // gpt-5.3-codex has vision: false -> gets augmented with vision-capable tagged adapter
    expect(
      augmentModelsWithCapacityAdapter(
        ["cx@akun1/gpt-5.3-codex"],
        new Set(["vision"]),
        settings,
      ),
    ).toEqual(["codex@akun2/gpt-5.6-sol", "cx@akun1/gpt-5.3-codex"]);

    // cx@akun1/gpt-5.4 has vision: true -> already satisfies, stays untouched
    expect(
      augmentModelsWithCapacityAdapter(
        ["cx@akun1/gpt-5.4"],
        new Set(["vision"]),
        settings,
      ),
    ).toEqual(["cx@akun1/gpt-5.4"]);
  });

  it("useModelCaps resolveCaps resolves tagged keys via byFull clean alias and fallback provider table", () => {
    const fallbackSol = resolveCaps({}, {}, "cx@akun1/gpt-5.6-sol");
    expect(fallbackSol).toMatchObject({
      contextWindow: 372000,
      maxOutput: 128000,
      reasoning: true,
      vision: true,
      search: true,
    });

    const fallbackCodex = resolveCaps({}, {}, "cx@akun1/gpt-5.3-codex");
    expect(fallbackCodex).toMatchObject({
      contextWindow: 400000,
      maxOutput: 128000,
      reasoning: true,
    });

    const cleanFullCaps = {
      vision: true,
      search: true,
      reasoning: true,
      contextWindow: 456000,
      maxOutput: 99000,
    };
    expect(
      resolveCaps({ "cx/gpt-5.3-codex": cleanFullCaps }, {}, "cx@akun1/gpt-5.3-codex"),
    ).toBe(cleanFullCaps);

    const exactTaggedCaps = {
      vision: false,
      search: false,
      reasoning: true,
      contextWindow: 789000,
      maxOutput: 64000,
    };
    expect(
      resolveCaps(
        {
          "cx@akun1/gpt-5.3-codex": exactTaggedCaps,
          "cx/gpt-5.3-codex": cleanFullCaps,
        },
        {},
        "cx@akun1/gpt-5.3-codex",
      ),
    ).toBe(exactTaggedCaps);
  });
});
