import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  const supplied = Buffer.from(authorization);
  const expected = Buffer.from(`Bearer ${expectedSecret || ""}`);
  if (!expectedSecret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server database configuration is missing." }, { status: 503 });
  const { data, error } = await admin.rpc("process_offline_devices");
  if (error) {
    console.error("Offline-device alert job failed", error.message);
    return NextResponse.json({ error: "Unable to process offline devices." }, { status: 503 });
  }
  return NextResponse.json({ alerts_created: data });
}
