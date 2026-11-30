import pkg from "../../../../package.json" with { type: "json" };

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({
    currentVersion: pkg.version,
    latestVersion: null,
    hasUpdate: false,
    appName: "IR-Gateway",
  });
}
