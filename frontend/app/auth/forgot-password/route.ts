import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/http";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const form = await request.formData();
  const email = z.string().email().safeParse(form.get("email"));
  if (!email.success) return NextResponse.redirect(new URL("/forgot-password?error=invalid_email", request.url), 303);
  const supabase = await createClient();
  if (!supabase) return NextResponse.redirect(new URL("/forgot-password?error=not_configured", request.url), 303);
  const redirectOrigin = process.env.APP_ORIGIN || new URL(request.url).origin;
  const redirectTo = new URL("/auth/callback?next=/reset-password", redirectOrigin).toString();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, { redirectTo });
  if (error) console.error("Password reset request failed", error.message);
  return NextResponse.redirect(new URL("/forgot-password?sent=1", request.url), 303);
}
