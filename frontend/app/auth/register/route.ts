import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isSameOrigin } from "@/lib/http";

const schema = z.object({
  full_name: z.string().trim().min(1).max(120),
  email: z.string().email().max(254),
  password: z.string().min(12).max(128),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const form = await request.formData();
  const parsed = schema.safeParse({
    full_name: form.get("full_name"),
    email: form.get("email"),
    password: form.get("password"),
  });
  if (!parsed.success) return NextResponse.redirect(new URL("/register?error=invalid_input", request.url), 303);
  const supabase = await createClient();
  if (!supabase) return NextResponse.redirect(new URL("/register?error=not_configured", request.url), 303);

  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.full_name } },
  });
  if (error) {
    console.error("User registration failed", error.message);
    return NextResponse.redirect(new URL("/register?error=registration_failed", request.url), 303);
  }
  return NextResponse.redirect(new URL("/login?registered=1", request.url), 303);
}
