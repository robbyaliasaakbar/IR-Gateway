import fs from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function getChangelogCandidates() {
  const cwd = process.cwd();
  return [
    path.join(cwd, "CHANGELOG.md"),
    path.resolve(cwd, "..", "CHANGELOG.md"),
    path.resolve(cwd, "..", "..", "CHANGELOG.md"),
  ];
}

async function readLocalChangelog() {
  for (const candidate of getChangelogCandidates()) {
    try {
      const content = await fs.readFile(candidate, "utf-8");
      if (typeof content === "string") return content;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export async function GET(request) {
  try {
    const markdown = await readLocalChangelog();
    if (markdown === null) {
      return new Response("Changelog not found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    const url = new URL(request.url);
    if (url.searchParams.get("format") === "json") {
      return Response.json(
        { markdown },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    return new Response(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response(error?.message || "Failed to read changelog", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}
