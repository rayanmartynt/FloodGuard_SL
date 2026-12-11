import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canManage, getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

const deviceSchema = z.object({
  device_id: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  device_name: z.string().trim().min(2).max(120),
  station_id: z.string().uuid(),
  firmware_version: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400 }); }
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid device data.", details: parsed.error.flatten() }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });

  const apiKey = randomBytes(32).toString("base64url");
  const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
  const { data, error } = await admin.rpc("register_iot_device", {
    p_device_id: parsed.data.device_id,
    p_device_name: parsed.data.device_name,
    p_station_id: parsed.data.station_id,
    p_firmware_version: parsed.data.firmware_version ?? null,
    p_api_key_hash: apiKeyHash,
    p_user_id: user.id,
  });
  if (error) {
    console.error("Device registration failed", error.message);
    if (error.code === "23505") return NextResponse.json({ error: "This device ID is already registered. Use a different ID or manage the existing device." }, { status: 409 });
    if (error.code === "23503") return NextResponse.json({ error: "Monitoring station not found. Refresh the page and select an existing station." }, { status: 400 });
    if (error.code === "42501") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    if (error.code === "PGRST202") return NextResponse.json({ error: "Device registration requires a database update. Run migration 202612110002_restore_device_registration.sql in the Supabase SQL Editor." }, { status: 503 });
    return NextResponse.json({ error: "Unable to register device. Please try again or contact an administrator." }, { status: 503 });
  }
  return NextResponse.json({
    device: data.device,
    restored: data.restored,
    api_key: apiKey,
    warning: data.restored
      ? "Device restored with its existing history. The old key is invalid. Copy this new key now; it cannot be retrieved again."
      : "Copy this key now; it cannot be retrieved again.",
  }, { status: data.restored ? 200 : 201 });
}
