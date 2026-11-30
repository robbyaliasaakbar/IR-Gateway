import { NextResponse } from "next/server";
import { resetApiKeyUsage } from "@/lib/localDb";

// POST /api/keys/[id]/reset - Manually reset a key's token usage counter
export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const updated = await resetApiKeyUsage(id);
    if (!updated) {
      return NextResponse.json({ error: "Key not found" }, { status: 404 });
    }
    return NextResponse.json({ key: updated });
  } catch (error) {
    console.log("Error resetting key usage:", error);
    return NextResponse.json({ error: "Failed to reset key usage" }, { status: 500 });
  }
}
