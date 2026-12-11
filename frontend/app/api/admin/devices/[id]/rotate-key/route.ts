import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { canManage, getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Invalid device id." }, { status: 400 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });

  const apiKey = randomBytes(32).toString("base64url");
  const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
  const { data, error } = await admin.from("iot_devices").update({ api_key_hash: apiKeyHash })
    .eq("id", id).is("archived_at", null).select("device_id").maybeSingle();
  if (error || !data) {
    if (error) console.error("Device key rotation failed", error.message);
    return NextResponse.json({ error: "Unable to rotate device key." }, { status: error ? 503 : 404 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: user.id, action: "device.key.rotate", description: `Rotated API credential for device ${data.device_id}.`,
  });
  if (auditError) console.error("Device key rotation audit insert failed", auditError.message);
  return NextResponse.json({ api_key: apiKey, warning: "Copy this key now; the previous key is no longer valid." });
}
