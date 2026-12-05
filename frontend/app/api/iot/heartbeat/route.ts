import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeDevice, getClientIpHash, readJson } from "@/lib/iot";

const heartbeatSchema = z.object({
  device_id: z.string().trim().min(1).max(80),
  api_key: z.string().min(32).max(256),
  firmware_version: z.string().trim().max(80).optional(),
  sensor_status: z.enum(["online", "degraded", "failed"]).default("online"),
});

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: body.status });
  const parsed = heartbeatSchema.safeParse(body.value);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid heartbeat payload.", details: parsed.error.flatten() }, { status: 400 });
  }
  const { device_id, api_key, firmware_version, sensor_status } = parsed.data;
  const auth = await authorizeDevice(device_id, api_key, getClientIpHash(request));
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { error } = await auth.supabase.rpc("record_iot_heartbeat", {
    p_device_id: auth.device.id,
    p_firmware_version: firmware_version ?? null,
    p_sensor_status: sensor_status,
  });
  if (error) {
    console.error("IoT heartbeat failed", error.message);
    return NextResponse.json({ error: "Unable to record heartbeat." }, { status: 503 });
  }
  return NextResponse.json({ accepted: true }, { status: 200 });
}
