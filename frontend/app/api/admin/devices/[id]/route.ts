import { NextResponse } from "next/server";
import { z } from "zod";
import { canManage, getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

const schema = z.object({ is_active: z.boolean() });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Invalid device id." }, { status: 400 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400 }); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid device status." }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });
  const { data, error } = await admin.from("iot_devices").update({ is_active: parsed.data.is_active })
    .eq("id", id).is("archived_at", null).select("id,device_id,is_active").maybeSingle();
  if (error || !data) {
    if (error) console.error("Device status update failed", error.message);
    return NextResponse.json({ error: "Unable to update device status." }, { status: error ? 503 : 404 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: user.id,
    action: parsed.data.is_active ? "device.activate" : "device.deactivate",
    description: `${parsed.data.is_active ? "Activated" : "Deactivated"} device ${data.device_id}.`,
  });
  if (auditError) console.error("Device update audit insert failed", auditError.message);
  return NextResponse.json({ device: data });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Invalid device id." }, { status: 400 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });

  const { data, error } = await admin.rpc("archive_iot_device", {
    p_device_id: id,
    p_user_id: user.id,
  });
  if (error) {
    console.error("Device archival failed", error.message);
    return NextResponse.json({ error: "Unable to delete device. Please try again or contact an administrator." }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "Device not found or already deleted." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
