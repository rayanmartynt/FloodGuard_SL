import { NextResponse } from "next/server";
import { z } from "zod";
import { canManage, getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

const schema = z.object({
  warning_threshold_cm: z.number().positive().max(1000),
  critical_threshold_cm: z.number().positive().max(1000),
  thresholds_calibrated: z.boolean(),
}).refine((value) => value.critical_threshold_cm > value.warning_threshold_cm, {
  path: ["critical_threshold_cm"], message: "Critical threshold must exceed warning threshold.",
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Invalid station id." }, { status: 400 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400 }); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid threshold configuration.", details: parsed.error.flatten() }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });
  const { data, error } = await admin.rpc("configure_station_thresholds", {
    p_station_id: id,
    p_warning_threshold_cm: parsed.data.warning_threshold_cm,
    p_critical_threshold_cm: parsed.data.critical_threshold_cm,
    p_thresholds_calibrated: parsed.data.thresholds_calibrated,
  });
  if (error) {
    console.error("Station threshold update failed", error.message);
    return NextResponse.json({ error: "Unable to update station thresholds." }, { status: 503 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: user.id,
    action: "station.thresholds.update",
    description: `Updated thresholds for station ${id}.`,
  });
  if (auditError) console.error("Threshold update audit insert failed", auditError.message);
  return NextResponse.json({ station: data });
}
