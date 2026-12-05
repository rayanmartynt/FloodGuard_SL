import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "administrator" | "monitoring_officer" | "viewer";

export async function getCurrentUser() {
  const supabase = await createClient();
  if (!supabase) return { supabase: null, user: null, role: "viewer" as UserRole };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, role: "viewer" as UserRole };

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  const role = isUserRole(profile?.role) ? profile.role : "viewer";
  return { supabase, user: user as User, role };
}

export function isUserRole(value: unknown): value is UserRole {
  return value === "administrator" || value === "monitoring_officer" || value === "viewer";
}

export function canManage(role: UserRole) {
  return role === "administrator";
}
