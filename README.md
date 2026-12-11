# FLOODGUARD SL

FloodGuard SL is a Next.js and Supabase foundation for field-verified flood monitoring in Sierra Leone. It deliberately does not generate demo measurements. Until a station, device, and physical Arduino are configured, the dashboard displays empty states.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS
- Supabase Auth, PostgreSQL, Row Level Security, and Realtime
- Device ingestion with HTTPS, Zod validation, SHA-256 API-key verification, and database-backed rate limiting
- Leaflet/OpenStreetMap map markers for stations with stored coordinates
- Recharts history visualization for measurements recorded in the last 24 hours

## Local setup

Requirements: Node.js 20.9+, npm, and a Supabase project.

```powershell
npm install
Copy-Item .env.example frontend\.env.local
```

The website UI lives in `frontend/`. Server-side helpers and Supabase migrations live in `backend/`. Next.js requires API route entry files to stay inside `frontend/app/api/`; those route files call reusable server code in `backend/lib/`. Arduino hardware files remain separate in `arduino/`.

To connect the app to Supabase:

1. In your Supabase project's **Connect** dialog, find the project URL and API keys. The PostgreSQL connection string is not a substitute for these values.
2. Open `frontend/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the public anon/publishable key), and `SUPABASE_SERVICE_ROLE_KEY` (the server-only service role/secret key). Leave `APP_ORIGIN` as `http://localhost:3000` for local development.
3. Keep the service-role key and database password private: do not send them in chat or commit them. The service-role key must never be prefixed with `NEXT_PUBLIC_`.
4. Open the Supabase SQL editor and run `backend/supabase/migrations/202612050001_initial_schema.sql` in a new project before adding data. Configure Supabase Auth's site URL and redirect allowlist for `http://localhost:3000` and `http://localhost:3000/auth/callback`.
5. Restart the Next.js development server after saving environment values. Open the dashboard, select **Sign in**, and register or sign in.

The initial migration creates database objects and is intended for a fresh project; review existing database objects before applying it to an existing project. Apply subsequent migrations in `backend/supabase/migrations/` in order, including `202612110001_archive_devices.sql` for device deletion and `202612110002_restore_device_registration.sql` for registration and restoration of archived devices. Run each new migration once in the Supabase SQL Editor before using the updated application. No Supabase connection is possible until the project URL, API keys, and database schema are configured.

For Vercel offline-device alert scheduling, set a high-entropy `CRON_SECRET`. The configured cron route runs every five minutes, marks stale stations offline, and creates in-app alerts for devices without a heartbeat for five minutes. The endpoint rejects requests without the matching bearer token.

```powershell
npm run dev
```

Run `npm run build`, `npm run start`, `npm run lint`, and `npm run typecheck` from the project root.

Use `/register` to create the first account. New users receive the `viewer` role. Promote the initial administrator from the Supabase SQL editor:

```sql
update public.user_profiles
set role = 'administrator'
where id = (select id from auth.users where email = 'admin@example.org');
```

Create a station via the administrator API or insert it in the Supabase dashboard. The suggested 25 cm warning and 40 cm critical levels are uncalibrated defaults only. Set a measured reference height and field-calibrated thresholds before operational use. Coordinates are optional and must be collected for real deployment locations.

## Administrator API: station and device setup

Authenticate as an administrator in the app, then create a station:

```http
POST /api/admin/stations
Content-Type: application/json

{
  "station_name": "Example field station",
  "location": "Replace with a verified deployment location",
  "reference_height_cm": 70,
  "warning_threshold_cm": 25,
  "critical_threshold_cm": 40,
  "thresholds_calibrated": false
}
```

Use the returned station UUID to register a device:

```http
POST /api/admin/devices
Content-Type: application/json

{
  "device_id": "FGSL-001",
  "device_name": "Drainage sensor 001",
  "station_id": "STATION_UUID"
}
```

The device API secret is returned **once**. Copy it directly into a secure Arduino secrets header; do not save it in source control or expose it in frontend code. The database stores only its SHA-256 hash.

Administrators can use **Delete** on the Device Management page to archive a device. This removes it from the device list and stops its API key from working, while retaining the device identifier, readings, and alerts for historical records. Registering the same device ID restores the existing device, retaining its UUID and history rather than creating a separate device. Restoration applies the submitted name, station, and firmware version, generates a new API key, and clears the previous connection status until a new heartbeat or reading arrives. Historical readings and alerts keep their original station associations. Update the Arduino with the new key; the old key remains invalid. IDs belonging to devices that have not been deleted (including disabled devices) cannot be registered again.

## Arduino endpoints

`POST /api/iot/readings` accepts JSON such as:

```json
{
  "device_id": "FGSL-001",
  "api_key": "PROVISIONED_DEVICE_SECRET",
  "distance_cm": 38.5,
  "water_sensor_value": 450,
  "water_contact": true,
  "sensor_status": "online",
  "firmware_version": "1.0.0"
}
```

The values above only illustrate the payload shape. Do not use them as readings. The server calculates depth as `reference_height_cm - distance_cm`; if the optional `water_depth_cm` is included, it must agree within 2.5 cm. Measurements outside the station's configured range are rejected. The ingestion function stores readings, updates station risk, creates transition alerts and in-app notifications, and publishes database changes to Supabase Realtime.

`POST /api/iot/heartbeat` uses `device_id`, `api_key`, `firmware_version` and `sensor_status`. A device is considered offline by the database view after five minutes without a heartbeat/reading. The rate limiter allows at most 60 requests per minute per source IP hash.

The Arduino sends sensor health (`online`, `degraded`, or `failed`) separately from its local flood-alarm state (`NORMAL`, `WARNING`, `CRITICAL`, or `SENSOR_ERROR`). Water-strip depth estimates control the local alarm only; uploads omit the optional `water_depth_cm` so the server calculates flood depth from ultrasonic distance and the station's configured reference height. Invalid ultrasonic measurements are not uploaded, but heartbeats continue to report sensor health. Set and field-calibrate the dashboard station thresholds separately; the local alarm and dashboard use different depth measurements.

An Arduino UNO R4 WiFi sketch and a secrets-file template are in [`arduino/`](./arduino/). The example reads the HC-SR04 and analog water sensor, displays local status on an I2C LCD, drives green/yellow/red LEDs and an active buzzer driver, and posts readings/heartbeats over TLS. Install the `LiquidCrystal_I2C` Arduino library. Its pin assignments and LCD I2C address are configuration examples; verify them against the actual wiring. Calibrate the water sensor polarity/threshold and station height/flood thresholds, and keep the firmware values synchronized with station settings. The sketch intentionally fails compilation until calibrated values are supplied. Configure the TLS trust chain for the deployed host on the board before field use.

## Authentication and permissions

- Supabase email/password Auth; new users are viewer-only by default.
- Registration and password changes require at least 8 characters. Configure Supabase Auth's password policy to allow 8-character passwords as well; stricter provider settings still apply.
- Database RLS controls station, reading, alert, profile, and notification access.
- Only administrators may create stations and register devices through the server APIs.
- Monitoring officers and administrators may acknowledge alerts. The action is recorded in the alert row.
- Device secret verification and service-role access run on the server only.
- Reset email delivery depends on the Supabase Auth email provider being configured.

The application currently provides in-app notifications only. Email, SMS and WhatsApp delivery are not integrated. No external emergency notification is claimed.

## Data integrity and operational cautions

- Missing readings remain missing; they are not represented as zero.
- Map markers are shown only for stations with entered coordinates. The map center is only a viewing aid, not a sensor location.
- Hardware component diagnostics are shown only when the device reports them; the API currently accepts an overall sensor health state.
- Do not deploy the example thresholds without field calibration and verification.
- Configure HTTPS, Supabase Auth policies, backups, and monitoring before production deployment.

## Validation

```powershell
npm run typecheck
npm run build
```
