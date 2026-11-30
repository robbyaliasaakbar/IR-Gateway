import { NextResponse } from "next/server";
import { createProviderConnection } from "@/models";
import { fetchPublic, trimTrailingSlashes } from "@/shared/utils/ssrfGuard.js";
import { isLocalRequest } from "@/dashboardGuard";

const GITLAB_DEFAULT_BASE = "https://gitlab.com";

/**
 * POST /api/oauth/gitlab/pat
 * Authenticate GitLab Duo with a Personal Access Token (PAT)
 */
export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const { token, baseUrl } = body;
    if (!token?.trim()) {
      return NextResponse.json({ error: "Personal Access Token is required" }, { status: 400 });
    }

    const rawBase = typeof baseUrl === "string" && baseUrl.trim() ? baseUrl.trim() : GITLAB_DEFAULT_BASE;
    let parsedBase;
    try {
      parsedBase = new URL(rawBase);
    } catch {
      return NextResponse.json({ error: "Invalid GitLab base URL" }, { status: 400 });
    }
    if (
      (parsedBase.protocol !== "https:" && parsedBase.protocol !== "http:") ||
      parsedBase.username ||
      parsedBase.password
    ) {
      return NextResponse.json({ error: "Invalid GitLab base URL" }, { status: 400 });
    }
    const base = `${parsedBase.origin}${trimTrailingSlashes(parsedBase.pathname)}`;

    // Verify token by fetching current user (SSRF-guarded for remote callers)
    let userRes;
    try {
      userRes = await fetchPublic(
        `${base}/api/v4/user`,
        {
          headers: { "Private-Token": token.trim(), Accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        },
        { allowLocal: isLocalRequest(request) }
      );
    } catch (err) {
      if (typeof err?.message === "string" && err.message.startsWith("Blocked URL:")) {
        return NextResponse.json({ error: "URL not allowed" }, { status: 400 });
      }
      throw err;
    }

    if (!userRes.ok) {
      const err = await userRes.text();
      return NextResponse.json({ error: `GitLab token verification failed: ${err}` }, { status: 401 });
    }

    const user = await userRes.json();
    const email = user.email || user.public_email || "";

    await createProviderConnection({
      provider: "gitlab",
      authType: "oauth",
      accessToken: token.trim(),
      refreshToken: null,
      expiresAt: null,
      email,
      displayName: user.name || user.username || email,
      testStatus: "active",
      providerSpecificData: {
        username: user.username || "",
        email,
        name: user.name || "",
        baseUrl: base,
        authKind: "personal_access_token",
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("GitLab PAT auth error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
