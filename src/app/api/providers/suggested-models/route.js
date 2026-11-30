import { NextResponse } from "next/server";
import { PROVIDER_MEDIA } from "open-sse/providers/index.js";
import { FILTERS } from "./filters.js";

export const dynamic = "force-dynamic";

const ALLOWED_FETCHER_URLS = new Map(
  Object.values(PROVIDER_MEDIA)
    .map((p) => p?.modelsFetcher?.url)
    .filter((u) => typeof u === "string" && u.length > 0)
    .map((u) => [u, u])
);

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  const type = searchParams.get("type");

  if (!url || !type) {
    return NextResponse.json({ error: "Missing url or type" }, { status: 400 });
  }

  const filter = FILTERS[type];
  if (!filter) {
    return NextResponse.json({ error: "Unknown filter type" }, { status: 400 });
  }

  const targetUrl = ALLOWED_FETCHER_URLS.get(url);
  if (!targetUrl) {
    return NextResponse.json({ error: "Unknown models fetcher URL" }, { status: 400 });
  }

  try {
    const res = await fetch(targetUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      return NextResponse.json({ data: [] });
    }
    const json = await res.json();
    const raw = json.data ?? json.models ?? json;
    // Object-shaped catalogs (minimax-code's {providers:[…]}) ride in as a
    // single-element array so every filter keeps an array input contract.
    const data = filter(Array.isArray(raw) ? raw : typeof raw === "object" && raw !== null ? [raw] : []);
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ data: [] });
  }
}
