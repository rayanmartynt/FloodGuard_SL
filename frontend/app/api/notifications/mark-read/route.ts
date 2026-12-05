import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isSameOrigin } from "@/lib/http";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.redirect(new URL("/login", request.url), 303);
  const form = await request.formData();
  const id = String(form.get("id") || "");
  let query = supabase.from("notifications").update({ is_read: true }).eq("user_id", user.id);
  if (id) {
    if (!/^\d+$/.test(id)) return NextResponse.json({ error: "Invalid notification id." }, { status: 400 });
    query = query.eq("id", id);
  }
  const { error } = await query;
  if (error) {
    console.error("Mark notification read failed", error.message);
    return NextResponse.json({ error: "Unable to update notification." }, { status: 503 });
  }
  return NextResponse.redirect(new URL("/notifications", request.url), 303);
}
