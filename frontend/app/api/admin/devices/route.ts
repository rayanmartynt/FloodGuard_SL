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
  const { data, error } = await admin.from("iot_devices").insert({
    ...parsed.data,
    api_key_hash: apiKeyHash,
    hardware_type: "Arduino UNO R4 WiFi",
  }).select("id,device_id,device_name").single();
  if (error) {
    console.error("Device registration failed", error.message);
    return NextResponse.json({ error: "Unable to register device. Check the station and device ID." }, { status: 503 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({ user_id: user.id, action: "device.create", description: `Registered IoT device ${data.device_id}.` });
  if (auditError) console.error("Device creation audit insert failed", auditError.message);
  return NextResponse.json({ device: data, api_key: apiKey, warning: "Copy this key now; it cannot be retrieved again." }, { status: 201 });
}
