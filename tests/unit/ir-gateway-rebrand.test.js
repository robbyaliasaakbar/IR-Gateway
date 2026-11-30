import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const originalDataDir = process.env.DATA_DIR;

describe("IR-Gateway rebrand & local endpoints", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("next/server");
    vi.doUnmock("@/lib/localDb");
    vi.doUnmock("@/lib/network/outboundProxy");
    vi.doUnmock("open-sse/services/combo.js");
    vi.resetModules();
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
  });

  it("dataDir defaults to ~/.ir-gateway without falling back to ~/.9router", async () => {
    delete process.env.DATA_DIR;
    vi.resetModules();
    const { getDataDir } = await import("../../src/lib/dataDir.js");
    const expected = process.platform === "win32"
      ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "ir-gateway")
      : path.join(os.homedir(), ".ir-gateway");
    expect(getDataDir()).toBe(expected);
  });

  it("writableDataDir falls back to ~/.ir-gateway when DATA_DIR is unset", async () => {
    delete process.env.DATA_DIR;
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "ir-gw-home-"));
    vi.spyOn(os, "homedir").mockReturnValue(fakeHome);
    vi.resetModules();
    try {
      const { getWritableDataDir } = await import("../../open-sse/utils/writableDataDir.js");
      expect(getWritableDataDir()).toBe(path.join(fakeHome, ".ir-gateway"));
    } finally {
      fs.rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  it("GET /api/version disables upstream npm check and reports IR-Gateway", async () => {
    const { GET } = await import("../../src/app/api/version/route.js");
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      currentVersion: "0.0.1",
      latestVersion: null,
      hasUpdate: false,
      appName: "IR-Gateway",
    });
  });

  it("GET /api/changelog returns local CHANGELOG.md markdown (and optional json)", async () => {
    const { GET } = await import("../../src/app/api/changelog/route.js");
    const res = await GET(new Request("http://localhost/api/changelog"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/markdown");
    const md = await res.text();
    expect(md).toContain("Custom Build Changelog");

    const jsonRes = await GET(new Request("http://localhost/api/changelog?format=json"));
    expect(jsonRes.status).toBe(200);
    const json = await jsonRes.json();
    expect(json.markdown).toBe(md);
  });

  it("dashboardGuard protects /api/changelog when unauthenticated", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ir-gw-guard-"));
    process.env.DATA_DIR = tempDir;
    delete global._dbAdapter;
    vi.resetModules();
    try {
      vi.doMock("next/server", () => ({
        NextResponse: {
          next: () => new Response(null, { status: 200 }),
          redirect: (url) => new Response(null, { status: 307, headers: { Location: String(url) } }),
          json: (body, init = {}) => new Response(JSON.stringify(body), {
            status: init.status || 200,
            headers: { "Content-Type": "application/json" },
          }),
        },
      }));
      const db = await import("../../src/lib/db/index.js");
      await db.updateSettings({ requireLogin: true });
      const { proxy } = await import("../../src/dashboardGuard.js");
      const unauthReq = new Request("http://localhost/api/changelog");
      unauthReq.nextUrl = new URL("http://localhost/api/changelog");
      unauthReq.cookies = { get: () => undefined };
      const unauthRes = await proxy(unauthReq);
      expect(unauthRes.status).toBe(401);

      const { getConsistentMachineId } = await import("../../src/shared/utils/machineId.js");
      const cliToken = await getConsistentMachineId("9r-cli-auth");
      const cliReq = new Request("http://localhost/api/changelog", {
        headers: { "x-9r-cli-token": cliToken },
      });
      cliReq.nextUrl = new URL("http://localhost/api/changelog");
      cliReq.cookies = { get: () => undefined };
      const cliRes = await proxy(cliReq);
      expect(cliRes.status).toBe(200);
    } finally {
      try { global._dbAdapter?.instance?.close?.(); } catch {}
      delete global._dbAdapter;
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("GET /api/settings exposes active dbLocation", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ir-gw-settings-"));
    process.env.DATA_DIR = tempDir;
    vi.resetModules();
    try {
      vi.doMock("next/server", () => ({
        NextResponse: {
          json: (body, init = {}) => new Response(JSON.stringify(body), {
            status: init.status || 200,
            headers: { "Content-Type": "application/json", ...(init.headers || {}) },
          }),
        },
      }));
      vi.doMock("@/lib/localDb", () => ({
        getSettings: async () => ({ requireLogin: true }),
        updateSettings: vi.fn(),
      }));
      vi.doMock("@/lib/network/outboundProxy", () => ({ applyOutboundProxyEnv: vi.fn() }));
      vi.doMock("open-sse/services/combo.js", () => ({ resetComboRotation: vi.fn() }));

      const { GET } = await import("../../src/app/api/settings/route.js");
      const res = await GET();
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.dbLocation).toBe(path.join(tempDir, "db", "data.sqlite"));
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("copilot-settings accepts both IR-Gateway and legacy 9Router entries and writes IR-Gateway", async () => {
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "ir-gw-copilot-"));
    vi.spyOn(os, "homedir").mockReturnValue(fakeHome);
    if (process.platform === "win32") vi.stubEnv("APPDATA", path.join(fakeHome, "AppData", "Roaming"));
    vi.resetModules();
    try {
      vi.doMock("next/server", () => ({
        NextResponse: {
          json: (body, init = {}) => new Response(JSON.stringify(body), {
            status: init.status || 200,
            headers: { "Content-Type": "application/json" },
          }),
        },
      }));
      const copilotRoute = await import("../../src/app/api/cli-tools/copilot-settings/route.js");
      const getRes0 = await copilotRoute.GET();
      const cfgPath = (await getRes0.json()).configPath;
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      fs.writeFileSync(cfgPath, JSON.stringify([{ name: "9Router", models: [{ id: "m1", url: "http://localhost:20128/v1/chat/completions" }] }]));

      const legacyGet = await (await copilotRoute.GET()).json();
      expect(legacyGet.has9Router).toBe(true);
      expect(legacyGet.currentModel).toBe("m1");

      const postReq = new Request("http://localhost/api/cli-tools/copilot-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: "http://localhost:10128/v1", apiKey: "sk-123", models: ["cc/claude-sonnet-5"] }),
      });
      expect((await copilotRoute.POST(postReq)).status).toBe(200);

      const written = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      expect(written).toHaveLength(1);
      expect(written[0].name).toBe("IR-Gateway");

      const newGet = await (await copilotRoute.GET()).json();
      expect(newGet.has9Router).toBe(true);
      expect(newGet.currentModel).toBe("cc/claude-sonnet-5");
    } finally {
      vi.unstubAllEnvs();
      fs.rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  it("defaults CLI and server wrapper to localhost 127.0.0.1 on port 10128", () => {
    const repoRoot = path.resolve(import.meta.dirname, "../..");
    const cliHelp = execFileSync(process.execPath, [path.join(repoRoot, "cli/cli.js"), "--help"], {
      encoding: "utf8",
    });
    expect(cliHelp).toContain("Usage: IR-Gateway [options]");
    expect(cliHelp).toContain("(default: 10128)");
    expect(cliHelp).toContain("(default: 127.0.0.1)");

    const cliVersion = execFileSync(process.execPath, [path.join(repoRoot, "cli/cli.js"), "--version"], {
      encoding: "utf8",
    }).trim();
    expect(cliVersion).toBe("0.0.1");

    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    expect(pkg.version).toBe("0.0.1");
    expect(pkg.scripts.dev).toContain("--hostname 127.0.0.1 --port 10128");
    expect(pkg.scripts.start).toContain("--hostname 127.0.0.1 --port 10128");

    const customServer = fs.readFileSync(path.join(repoRoot, "custom-server.js"), "utf8");
    expect(customServer).toContain('process.env.HOSTNAME = "127.0.0.1"');
    expect(customServer).toContain('process.env.PORT = "10128"');
  });
});
