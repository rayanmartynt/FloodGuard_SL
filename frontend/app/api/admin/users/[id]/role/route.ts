import { NextResponse } from "next/server";
import { z } from "zod";
import { canManage, getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSameOrigin } from "@/lib/http";

const schema = z.object({ role: z.enum(["administrator", "monitoring_officer", "viewer"]) });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!canManage(role)) return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
  if (id === user.id) return NextResponse.json({ error: "Use another administrator account to change your own role." }, { status: 409 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Valid JSON is required." }, { status: 400 }); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: "Invalid user role." }, { status: 400 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });
  const { data, error } = await admin.rpc("set_user_role", { p_user_id: id, p_role: parsed.data.role });
  if (error) {
    console.error("User role update failed", error.message);
    if (error.message.includes("last_administrator")) {
      return NextResponse.json({ error: "The last administrator cannot be demoted." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to update user role." }, { status: 503 });
  }
  const { error: auditError } = await admin.from("audit_logs").insert({
    user_id: user.id, action: "user.role.update", description: `Changed user ${id} role to ${parsed.data.role}.`,
  });
  if (auditError) console.error("User role update audit insert failed", auditError.message);
  return NextResponse.json({ profile: data });
}
