import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeDevice, getClientIpHash, readJson } from "@/lib/iot";

const readingSchema = z.object({
  device_id: z.string().trim().min(1).max(80),
  api_key: z.string().min(32).max(256),
  distance_cm: z.number().finite().min(0).max(1000),
  water_depth_cm: z.number().finite().min(0).max(1000).optional(),
  water_sensor_value: z.number().int().min(0).max(65535).nullable().optional(),
  water_contact: z.boolean(),
  sensor_status: z.enum(["online", "degraded", "failed"]).default("online"),
  firmware_version: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  const parsedBody = await readJson(request);
  if (!parsedBody.ok) return NextResponse.json({ error: parsedBody.error }, { status: parsedBody.status });
  const parsed = readingSchema.safeParse(parsedBody.value);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reading payload.", details: parsed.error.flatten() }, { status: 400 });
  }
  const { device_id, api_key, ...reading } = parsed.data;
  const auth = await authorizeDevice(device_id, api_key, getClientIpHash(request));
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await auth.supabase.rpc("ingest_iot_reading", {
    p_device_id: auth.device.id,
    p_distance_cm: reading.distance_cm,
    p_reported_depth_cm: reading.water_depth_cm ?? null,
    p_water_sensor_value: reading.water_sensor_value ?? null,
    p_water_contact: reading.water_contact,
    p_sensor_status: reading.sensor_status,
    p_firmware_version: reading.firmware_version ?? null,
  });
  if (error) {
    console.error("IoT reading ingestion failed", error.message);
    const invalidMeasurement = error.message.includes("invalid_measurement");
    return NextResponse.json(
      { error: invalidMeasurement ? "Reading does not match the station configuration." : "Unable to store sensor reading." },
      { status: invalidMeasurement ? 422 : 503 },
    );
  }
  return NextResponse.json({ accepted: true, result: data }, { status: 201 });
}
