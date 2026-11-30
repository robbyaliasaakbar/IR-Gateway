import { NextResponse } from "next/server";
import { getApiKeys, createApiKey } from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { validateKeyExpiresAtInput, validateKeyLimitInput } from "@/shared/utils/keyLimit.js";

export const dynamic = "force-dynamic";

// GET /api/keys - List API keys
export async function GET() {
  try {
    const keys = await getApiKeys();
    return NextResponse.json({ keys });
  } catch (error) {
    console.log("Error fetching keys:", error);
    return NextResponse.json({ error: "Failed to fetch keys" }, { status: 500 });
  }
}

// POST /api/keys - Create new API key
export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const { name, limit, expiresAt } = body || {};

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    let validLimit;
    if (limit !== undefined) {
      const checked = validateKeyLimitInput(limit);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      validLimit = checked.value;
    }

    let validExpiresAt;
    if (expiresAt !== undefined) {
      const checked = validateKeyExpiresAtInput(expiresAt, { allowPast: false });
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      validExpiresAt = checked.value;
    }

    // Always get machineId from server
    const machineId = await getConsistentMachineId();
    const apiKey = await createApiKey(
      name.trim(),
      machineId,
      {
        ...(validLimit !== undefined ? { limit: validLimit } : {}),
        ...(validExpiresAt !== undefined ? { expiresAt: validExpiresAt } : {}),
      }
    );

    return NextResponse.json({
      id: apiKey.id,
      key: apiKey.key,
      name: apiKey.name,
      machineId: apiKey.machineId,
      isActive: apiKey.isActive,
      createdAt: apiKey.createdAt,
      expiresAt: apiKey.expiresAt,
      isExpired: apiKey.isExpired,
      access: apiKey.access,
      limit: apiKey.limit,
    }, { status: 201 });
  } catch (error) {
    console.log("Error creating key:", error);
    return NextResponse.json({ error: "Failed to create key" }, { status: 500 });
  }
}
