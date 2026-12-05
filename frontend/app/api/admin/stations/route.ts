import { NextResponse } from "next/server";
import { z } from "zod";
import { canManage, getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

const stationSchema = z.object({
  station_name: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(200),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  reference_height_cm: z.number().positive().max(1000),
  warning_threshold_cm: z.number().positive().max(1000).default(25),
  critical_threshold_cm: z.number().positive().max(1000).default(40),
  thresholds_calibrated: z.boolean().default(false),
}).refine((value) => value.critical_threshold_cm > value.warning_threshold_cm, {
  path: ["critical_threshold_cm"], message: "Critical threshold must exceed warning threshold.",
}).refine((value) => (value.latitude == null) === (value.longitude == null), {
  message: "Enter both coordinates or leave both blank.",
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400 }); }
  const parsed = stationSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid station data.", details: parsed.error.flatten() }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });
  const { data, error } = await admin.from("monitoring_stations").insert(parsed.data).select("id,station_name").single();
  if (error) {
    console.error("Station creation failed", error.message);
    return NextResponse.json({ error: "Unable to register station." }, { status: 503 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({ user_id: user.id, action: "station.create", description: `Created monitoring station ${data.station_name}.` });
  if (auditError) console.error("Station creation audit insert failed", auditError.message);
  return NextResponse.json({ station: data }, { status: 201 });
}
