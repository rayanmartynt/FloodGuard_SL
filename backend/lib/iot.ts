import { createHash, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export async function authorizeDevice(deviceId: string, apiKey: string, ipHash: string) {
  const supabase = createAdminClient();
  if (!supabase) return { ok: false as const, status: 503, error: "IoT service is not configured." };

  const { data: rateAllowed, error: rateError } = await supabase.rpc("allow_iot_request", {
    p_device_id: deviceId,
    p_ip_hash: ipHash,
    p_limit: 60,
    p_window_seconds: 60,
  });
  if (rateError) {
    console.error("IoT rate-limit check failed", rateError.message);
    return { ok: false as const, status: 503, error: "Unable to validate request rate." };
  }
  if (rateAllowed !== true) return { ok: false as const, status: 429, error: "Too many requests." };

  const { data: device, error } = await supabase
    .from("iot_devices")
    .select("id,device_id,station_id,is_active,api_key_hash")
    .eq("device_id", deviceId)
    .maybeSingle();
  if (error) {
    console.error("IoT device lookup failed", error.message);
    return { ok: false as const, status: 503, error: "Unable to verify device." };
  }

  const suppliedHash = createHash("sha256").update(apiKey).digest();
  const storedHash = device?.api_key_hash ? Buffer.from(device.api_key_hash, "hex") : Buffer.alloc(0);
  const matches = storedHash.length === suppliedHash.length && timingSafeEqual(storedHash, suppliedHash);
  if (!device || !device.is_active || !matches) {
    return { ok: false as const, status: 401, error: "Invalid or inactive device credentials." };
  }
  return { ok: true as const, supabase, device };
}

export function getClientIpHash(request: Request) {
  const ip = request.headers.get("x-real-ip")?.trim() || "unknown";
  return createHash("sha256").update(ip).digest("hex");
}

export async function readJson(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 16_384) return { ok: false as const, status: 413, error: "Request body is too large." };
  const reader = request.body?.getReader();
  if (!reader) return { ok: false as const, status: 400, error: "Request body is required." };
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 16_384) {
      await reader.cancel();
      return { ok: false as const, status: 413, error: "Request body is too large." };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  try {
    return { ok: true as const, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false as const, status: 400, error: "Request body must be valid JSON." };
  }
}
