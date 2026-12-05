import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/http";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const form = await request.formData();
  const password = z.string().min(12).max(128).safeParse(form.get("password"));
  if (!password.success) return NextResponse.redirect(new URL("/reset-password?error=invalid_password", request.url), 303);
  const supabase = await createClient();
  if (!supabase) return NextResponse.redirect(new URL("/reset-password?error=not_configured", request.url), 303);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.redirect(new URL("/login?error=reset_session_expired", request.url), 303);
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return NextResponse.redirect(new URL("/reset-password?error=update_failed", request.url), 303);
  return NextResponse.redirect(new URL("/profile?password_updated=1", request.url), 303);
}
