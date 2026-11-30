import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { buildModelGroups, collectModelValues } from "@/shared/utils/selectableModels.js";

describe("buildModelGroups / collectModelValues — per-account isolation", () => {
  it("hides isolated connections with empty allowedModels (0 groups, 0 values, no compatible placeholders)", () => {
    const groups = buildModelGroups({
      connections: [
        {
          id: "cx-empty",
          provider: "codex",
          name: "Codex Empty",
          accountTag: "akun1",
          isActive: true,
          isolated: true,
          allowedModels: [],
        },
        {
          id: "oct-empty",
          provider: "openai-compatible-chat-1",
          name: "Octopus Empty",
          accountTag: "key1",
          isActive: true,
          isolated: true,
          allowedModels: [],
          providerSpecificData: { prefix: "oct" },
        },
      ],
      providerNodes: [
        { id: "openai-compatible-chat-1", name: "Octopus", prefix: "oct", type: "openai-compatible" },
      ],
      customModels: [
        { providerAlias: "openai-compatible-chat-1", id: "model-x", type: "llm" },
      ],
    });

    expect(groups.codex).toBeUndefined();
    expect(groups["codex@akun1"]).toBeUndefined();
    expect(groups["openai-compatible-chat-1"]).toBeUndefined();
    expect(groups["openai-compatible-chat-1@key1"]).toBeUndefined();

    // Only no-auth free providers without connections (e.g. opencode) appear
    const values = collectModelValues(groups);
    expect(values.some((v) => v.startsWith("cx"))).toBe(false);
    expect(values.some((v) => v.startsWith("oct"))).toBe(false);
    expect(values.some((v) => v.includes("model-id"))).toBe(false);
  });

  it("splits 3 isolated Codex accounts into 3 separate groups sorted by priority with exact allowedModels", () => {
    const groups = buildModelGroups({
      connections: [
        {
          id: "cx-3",
          provider: "codex",
          name: "Third",
          email: "third@example.com",
          accountTag: "akun3",
          priority: 3,
          isActive: true,
          isolated: true,
          allowedModels: ["gpt-6-sol"],
        },
        {
          id: "cx-1",
          provider: "codex",
          name: "Primary",
          email: "first@example.com",
          accountTag: "akun1",
          priority: 1,
          isActive: true,
          isolated: true,
          allowedModels: ["gpt-5.3-codex", "gpt-5.4"],
        },
        {
          id: "cx-2",
          provider: "codex",
          email: "second@example.com",
          accountTag: "akun2",
          priority: 2,
          isActive: true,
          isolated: true,
          allowedModels: ["gpt-5.1-codex-mini"],
        },
      ],
    });

    expect(groups.codex).toBeUndefined();

    const codexKeys = Object.keys(groups).filter((k) => k.startsWith("codex@"));
    expect(codexKeys).toEqual(["codex@akun1", "codex@akun2", "codex@akun3"]);

    expect(groups["codex@akun1"]).toMatchObject({
      name: "OpenAI Codex (@akun1)",
      alias: "cx@akun1",
      providerId: "codex",
      accountTag: "akun1",
      isIsolated: true,
      connectionId: "cx-1",
      connectionName: "Primary",
    });
    expect(groups["codex@akun1"].models.map((m) => m.value)).toEqual([
      "cx@akun1/gpt-5.3-codex",
      "cx@akun1/gpt-5.4",
    ]);

    expect(groups["codex@akun2"]).toMatchObject({
      name: "OpenAI Codex (@akun2)",
      alias: "cx@akun2",
      providerId: "codex",
      accountTag: "akun2",
      isIsolated: true,
      connectionId: "cx-2",
      connectionName: "second@example.com",
    });
    expect(groups["codex@akun2"].models.map((m) => m.value)).toEqual([
      "cx@akun2/gpt-5.1-codex-mini",
    ]);

    expect(groups["codex@akun3"].models.map((m) => m.value)).toEqual([
      "cx@akun3/gpt-6-sol",
    ]);

    const values = collectModelValues(groups);
    expect(values).toContain("cx@akun1/gpt-5.3-codex");
    expect(values).toContain("cx@akun1/gpt-5.4");
    expect(values).toContain("cx@akun2/gpt-5.1-codex-mini");
    expect(values).toContain("cx@akun3/gpt-6-sol");
  });

  it("emits isolated search/fetch group as provider@tag when allowed", () => {
    const groups = buildModelGroups({
      kindFilter: "webSearch",
      connections: [
        {
          id: "tv-1",
          provider: "tavily",
          name: "Tavily Kerja",
          accountTag: "kerja",
          isActive: true,
          isolated: true,
          allowedModels: ["tavily"],
        },
        {
          id: "tv-2",
          provider: "tavily",
          name: "Tavily Kosong",
          accountTag: "kosong",
          isActive: true,
          isolated: true,
          allowedModels: [],
        },
      ],
    });

    expect(groups.tavily).toBeUndefined();
    expect(groups["tavily@kosong"]).toBeUndefined();
    expect(groups["tavily@kerja"]).toMatchObject({
      name: "Tavily (@kerja)",
      alias: "tavily@kerja",
      providerId: "tavily",
      accountTag: "kerja",
      isIsolated: true,
      connectionId: "tv-1",
      connectionName: "Tavily Kerja",
      models: [
        {
          id: "tavily",
          name: "Tavily (@kerja)",
          value: "tavily@kerja",
          accountTag: "kerja",
        },
      ],
    });
    expect(collectModelValues(groups)).toContain("tavily@kerja");
    expect(collectModelValues(groups)).not.toContain("tavily");
  });

  it("supports isolated connections on compatible nodes with custom prefix", () => {
    const groups = buildModelGroups({
      connections: [
        {
          id: "oct-1",
          provider: "openai-compatible-chat-1",
          name: "Key 1",
          accountTag: "key1",
          priority: 1,
          isActive: true,
          isolated: true,
          allowedModels: ["model-a"],
          providerSpecificData: { prefix: "oct" },
        },
        {
          id: "oct-2",
          provider: "openai-compatible-chat-1",
          name: "Key 2",
          accountTag: "key2",
          priority: 2,
          isActive: true,
          isolated: true,
          allowedModels: ["model-b"],
          providerSpecificData: { prefix: "oct" },
        },
      ],
      providerNodes: [
        { id: "openai-compatible-chat-1", name: "Octopus", prefix: "oct", type: "openai-compatible" },
      ],
      customModels: [
        { providerAlias: "openai-compatible-chat-1", id: "model-a", type: "llm" },
        { providerAlias: "openai-compatible-chat-1", id: "model-c", type: "llm" },
      ],
    });

    expect(groups["openai-compatible-chat-1"]).toBeUndefined();
    expect(groups["openai-compatible-chat-1@key1"]).toMatchObject({
      name: "Octopus (@key1)",
      alias: "oct@key1",
      providerId: "openai-compatible-chat-1",
      accountTag: "key1",
      isIsolated: true,
      connectionId: "oct-1",
      isCustom: true,
      hasModels: true,
    });
    expect(groups["openai-compatible-chat-1@key1"].models.map((m) => m.value)).toEqual([
      "oct@key1/model-a",
    ]);
    expect(groups["openai-compatible-chat-1@key2"].models.map((m) => m.value)).toEqual([
      "oct@key2/model-b",
    ]);

    const values = collectModelValues(groups);
    expect(values).toContain("oct@key1/model-a");
    expect(values).toContain("oct@key2/model-b");
    expect(values).not.toContain("oct@key1/model-c");
    expect(values).not.toContain("oct/model-a");
  });

  it("separates shared pool union group before isolated account groups on mixed provider", () => {
    const groups = buildModelGroups({
      connections: [
        {
          id: "cx-iso",
          provider: "codex",
          name: "Pribadi",
          accountTag: "akun1",
          priority: 1,
          isActive: true,
          isolated: true,
          allowedModels: ["gpt-5.3-codex"],
          providerSpecificData: { enabledModels: ["gpt-6.2-sol"] },
        },
        {
          id: "cx-s1",
          provider: "codex",
          name: "Shared A",
          accountTag: "akun2",
          priority: 2,
          isActive: true,
          isolated: false,
          allowedModels: ["gpt-5.4"],
          providerSpecificData: { enabledModels: ["gpt-6.2-sol"] },
        },
        {
          id: "cx-s2",
          provider: "codex",
          name: "Shared B",
          accountTag: "akun3",
          priority: 3,
          isActive: true,
          isolated: false,
          allowedModels: ["gpt-5.1-codex-mini"],
        },
      ],
    });

    const keys = Object.keys(groups);
    const sharedIdx = keys.indexOf("codex");
    const isoIdx = keys.indexOf("codex@akun1");
    expect(sharedIdx).toBeGreaterThanOrEqual(0);
    expect(isoIdx).toBeGreaterThan(sharedIdx);

    expect(groups.codex.models.map((m) => m.value)).toEqual([
      "cx/gpt-5.4",
      "cx/gpt-5.1-codex-mini",
    ]);
    expect(groups["codex@akun1"].models.map((m) => m.value)).toEqual([
      "cx@akun1/gpt-5.3-codex",
    ]);

    expect(groups["codex@akun2"]).toBeUndefined();
    expect(groups["codex@akun3"]).toBeUndefined();
  });

  it("keeps isolated accounts independent from disabledModels while still filtering shared pool, and supports provider-fallback TTS", () => {
    const groups = buildModelGroups({
      connections: [
        {
          id: "cmc-1",
          provider: "commandcode",
          name: "CMC Work",
          accountTag: "work",
          isActive: true,
          isolated: true,
          allowedModels: ["claude-sonnet-5-5", "claude-fable-5-2"],
        },
        {
          id: "ag-iso",
          provider: "antigravity",
          name: "AG Pribadi",
          accountTag: "indeepcleaningid",
          priority: 1,
          isActive: true,
          isolated: true,
          allowedModels: [
            "gemini-4-hydrogen-low",
            "gemini-4-hydrogen-medium",
            "gemini-4-hydrogen-high",
            "gemini-4-hydrogen-xhigh",
          ],
        },
        {
          id: "ag-shared",
          provider: "antigravity",
          name: "AG Shared",
          accountTag: "shared",
          priority: 2,
          isActive: true,
          isolated: false,
          allowedModels: ["gemini-4-hydrogen-low", "gemini-4-hydrogen-high"],
        },
      ],
      liveModels: {
        commandcode: [
          { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", contextLength: 1000000, isVL: true, isReasoning: true },
          { id: "claude-fable-5-2", name: "Claude Fable 5.2" },
        ],
      },
      disabledModels: {
        cmc: ["claude-fable-5-2"],
        ag: [
          "gemini-4-hydrogen-low",
          "gemini-4-hydrogen-medium",
          "gemini-4-hydrogen-high",
          "gemini-4-hydrogen-xhigh",
        ],
      },
    });

    expect(groups.commandcode).toBeUndefined();
    expect(groups["commandcode@work"].models.map((m) => m.value)).toEqual([
      "cmc@work/claude-sonnet-5-5",
      "cmc@work/claude-fable-5-2",
    ]);
    expect(groups["commandcode@work"].models[0].caps).toMatchObject({
      vision: true,
      reasoning: true,
      contextWindow: 1000000,
    });

    // Shared pool Antigravity had all its allowed models disabled, so shared group is hidden,
    // while the isolated Antigravity account still surfaces all 4 of its allowedModels.
    expect(groups.antigravity).toBeUndefined();
    expect(groups["antigravity@indeepcleaningid"].models.map((m) => m.value)).toEqual([
      "ag@indeepcleaningid/gemini-4-hydrogen-xhigh",
      "ag@indeepcleaningid/gemini-4-hydrogen-high",
      "ag@indeepcleaningid/gemini-4-hydrogen-medium",
      "ag@indeepcleaningid/gemini-4-hydrogen-low",
    ]);

    // Isolated webSearch and compatible connections also stay independent of disabledModels
    const searchGroups = buildModelGroups({
      kindFilter: "webSearch",
      connections: [
        {
          id: "tv-iso",
          provider: "tavily",
          name: "Tavily Iso",
          accountTag: "kerja",
          isActive: true,
          isolated: true,
          allowedModels: ["tavily"],
        },
      ],
      disabledModels: { tavily: ["tavily"] },
    });
    expect(searchGroups["tavily@kerja"]?.models.map((m) => m.value)).toEqual(["tavily@kerja"]);

    const compatGroups = buildModelGroups({
      connections: [
        {
          id: "oct-iso",
          provider: "openai-compatible-chat-1",
          name: "Key 1",
          accountTag: "key1",
          isActive: true,
          isolated: true,
          allowedModels: ["model-a"],
          providerSpecificData: { prefix: "oct" },
        },
      ],
      providerNodes: [
        { id: "openai-compatible-chat-1", name: "Octopus", prefix: "oct", type: "openai-compatible" },
      ],
      customModels: [{ providerAlias: "openai-compatible-chat-1", id: "model-a", type: "llm" }],
      disabledModels: { "openai-compatible-chat-1": ["model-a"], oct: ["model-a"] },
    });
    expect(compatGroups["openai-compatible-chat-1@key1"]?.models.map((m) => m.value)).toEqual(["oct@key1/model-a"]);

    // Provider-as-model fallback (TTS provider without hardcoded models)
    const ttsGroups = buildModelGroups({
      kindFilter: "tts",
      connections: [
        {
          id: "el-1",
          provider: "elevenlabs",
          name: "EL Work",
          accountTag: "studio",
          isActive: true,
          isolated: true,
          allowedModels: ["elevenlabs"],
        },
      ],
      disabledModels: { el: ["elevenlabs"] },
    });
    expect(ttsGroups.elevenlabs).toBeUndefined();
    expect(ttsGroups["elevenlabs@studio"]).toMatchObject({
      name: "ElevenLabs (@studio)",
      alias: "el@studio",
      isIsolated: true,
      models: [
        {
          id: "elevenlabs",
          name: "ElevenLabs (@studio)",
          value: "el@studio",
          accountTag: "studio",
        },
      ],
    });
  });

  it("disables shared-pool model Test buttons when all active connections are isolated", () => {
    const providerPageSrc = fs.readFileSync(
      new URL("../../src/app/(dashboard)/dashboard/providers/[id]/page.js", import.meta.url),
      "utf8",
    );
    const compatibleSectionSrc = fs.readFileSync(
      new URL("../../src/app/(dashboard)/dashboard/providers/[id]/CompatibleModelsSection.js", import.meta.url),
      "utf8",
    );

    expect(providerPageSrc).toContain("const canTestSharedPool = isFreeNoAuth || hasSharedPoolActive;");
    expect(providerPageSrc).toContain("onTest={canTestSharedPool ? () => handleTestModel(model.id) : undefined}");
    expect(providerPageSrc).toContain("Shared Pool Catalog");
    expect(compatibleSectionSrc).toContain("conn.isActive !== false && conn.isolated !== true");
    expect(compatibleSectionSrc).toContain("onTest={showTestButton ? () => handleTestModel(id) : undefined}");
  });
});
