import { NextResponse } from "next/server";
import { pingModelByKind } from "./ping";

// POST /api/models/test - Ping a single model via internal completions or embeddings
export async function POST(request) {
  try {
    const { model, kind, reasoningProbe } = await request.json();
    if (!model) return NextResponse.json({ error: "Model required" }, { status: 400 });
    if (
      reasoningProbe !== undefined &&
      reasoningProbe !== null &&
      (typeof reasoningProbe !== "object" || Array.isArray(reasoningProbe))
    ) {
      return NextResponse.json({ error: "reasoningProbe must be an object" }, { status: 400 });
    }
    const result = await pingModelByKind(
      model,
      kind || "llm",
      undefined,
      reasoningProbe ? { reasoningProbe } : {}
    );
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
