import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isSameOrigin } from "@/lib/http";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid alert id." }, { status: 400 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.redirect(new URL("/login", request.url), 303);
  if (role !== "administrator" && role !== "monitoring_officer") {
    return NextResponse.json({ error: "Insufficient permissions." }, { status: 403 });
  }
  const response = String((await request.formData()).get("response") || "").trim();
  if (response.length > 4000) return NextResponse.json({ error: "Response must be 4,000 characters or fewer." }, { status: 400 });
  const { error } = await supabase.from("flood_alerts").update({
    acknowledged: true,
    acknowledged_by: user.id,
    acknowledged_at: new Date().toISOString(),
    response: response || null,
  }).eq("id", id).eq("acknowledged", false);
  if (error) {
    console.error("Alert acknowledgement failed", error.message);
    return NextResponse.json({ error: "Unable to acknowledge alert." }, { status: 503 });
  }
  const admin = createAdminClient();
  if (admin) {
    const { error: auditError } = await admin.from("audit_logs").insert({
      user_id: user.id,
      action: "alert.acknowledge",
      description: `Acknowledged flood alert ${id}.`,
    });
    if (auditError) console.error("Alert acknowledgement audit insert failed", auditError.message);
  } else {
    console.error("Alert acknowledgement audit insert skipped: server database configuration is missing.");
  }
  return NextResponse.redirect(new URL("/alerts", request.url), 303);
}
