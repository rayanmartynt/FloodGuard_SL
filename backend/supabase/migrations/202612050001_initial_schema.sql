create extension if not exists pgcrypto;

create type public.user_role as enum ('administrator', 'monitoring_officer', 'viewer');
create type public.station_status as enum ('normal', 'warning', 'critical', 'offline');
create type public.sensor_health as enum ('online', 'degraded', 'failed');
create type public.alert_severity as enum ('info', 'warning', 'critical');
create type public.alert_type as enum ('normal', 'warning', 'critical', 'sensor_failure', 'device_offline', 'communication_failure');

create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role public.user_role not null default 'viewer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.monitoring_stations (
  id uuid primary key default gen_random_uuid(),
  station_name text not null,
  location text not null,
  latitude double precision,
  longitude double precision,
  reference_height_cm numeric(8,2) not null check (reference_height_cm > 0),
  warning_threshold_cm numeric(8,2) not null default 25 check (warning_threshold_cm > 0),
  critical_threshold_cm numeric(8,2) not null default 40 check (critical_threshold_cm > warning_threshold_cm),
  thresholds_calibrated boolean not null default false,
  status public.station_status not null default 'offline',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint station_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint station_longitude_range check (longitude is null or longitude between -180 and 180)
);

create table public.iot_devices (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique check (length(device_id) between 1 and 80),
  station_id uuid not null references public.monitoring_stations(id) on delete restrict,
  device_name text not null,
  hardware_type text not null default 'Arduino UNO R4 WiFi',
  api_key_hash text not null check (api_key_hash ~ '^[0-9a-f]{64}$'),
  firmware_version text,
  is_active boolean not null default true,
  sensor_status public.sensor_health not null default 'online',
  last_seen timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sensor_readings (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.iot_devices(id) on delete restrict,
  station_id uuid not null references public.monitoring_stations(id) on delete restrict,
  distance_cm numeric(8,2) not null check (distance_cm between 0 and 1000),
  water_depth_cm numeric(8,2) not null check (water_depth_cm between 0 and 1000),
  water_sensor_value integer check (water_sensor_value between 0 and 65535),
  water_contact boolean not null,
  sensor_status public.sensor_health not null,
  recorded_at timestamptz not null default now()
);

create table public.flood_alerts (
  id bigint generated always as identity primary key,
  station_id uuid not null references public.monitoring_stations(id) on delete restrict,
  device_id uuid references public.iot_devices(id) on delete set null,
  alert_type public.alert_type not null,
  severity public.alert_severity not null,
  message text not null,
  acknowledged boolean not null default false,
  acknowledged_by uuid references public.user_profiles(id) on delete set null,
  acknowledged_at timestamptz,
  response text,
  created_at timestamptz not null default now(),
  constraint alert_response_length check (response is null or length(response) <= 4000),
  constraint alert_ack_state check (
    (acknowledged = false and acknowledged_by is null and acknowledged_at is null)
    or (acknowledged = true and acknowledged_by is not null and acknowledged_at is not null)
  )
);

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  alert_id bigint references public.flood_alerts(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references public.user_profiles(id) on delete set null,
  action text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table public.device_api_requests (
  id bigint generated always as identity primary key,
  device_id text not null,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index sensor_readings_station_time_idx on public.sensor_readings(station_id, recorded_at desc);
create index sensor_readings_device_time_idx on public.sensor_readings(device_id, recorded_at desc);
create index flood_alerts_station_time_idx on public.flood_alerts(station_id, created_at desc);
create index flood_alerts_open_idx on public.flood_alerts(created_at desc) where acknowledged = false;
create index notifications_user_unread_idx on public.notifications(user_id, created_at desc) where is_read = false;
create index device_api_requests_limit_idx on public.device_api_requests(device_id, ip_hash, created_at desc);
create index device_api_requests_ip_idx on public.device_api_requests(ip_hash, created_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger user_profiles_touch before update on public.user_profiles
for each row execute function public.touch_updated_at();
create trigger monitoring_stations_touch before update on public.monitoring_stations
for each row execute function public.touch_updated_at();
create trigger iot_devices_touch before update on public.iot_devices
for each row execute function public.touch_updated_at();

create or replace function public.create_user_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.create_user_profile();

create or replace function public.current_user_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.user_profiles where id = (select auth.uid())
$$;
revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;
revoke all on function public.create_user_profile() from public, anon, authenticated;

create or replace function public.set_user_role(p_user_id uuid, p_role public.user_role)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  admin_count integer;
  previous_role public.user_role;
begin
  perform pg_advisory_xact_lock(hashtext('floodguard-user-role-management'));
  select role into previous_role from public.user_profiles where id = p_user_id for update;
  if not found then raise exception 'user_not_found'; end if;
  if previous_role = 'administrator' and p_role <> 'administrator' then
    select count(*) into admin_count from public.user_profiles where role = 'administrator';
    if admin_count <= 1 then raise exception 'last_administrator'; end if;
  end if;
  update public.user_profiles set role = p_role where id = p_user_id;
  return jsonb_build_object('id', p_user_id, 'role', p_role);
end;
$$;
revoke all on function public.set_user_role(uuid, public.user_role) from public, anon, authenticated;
grant execute on function public.set_user_role(uuid, public.user_role) to service_role;

create or replace function public.allow_iot_request(
  p_device_id text,
  p_ip_hash text,
  p_limit integer default 60,
  p_window_seconds integer default 60
)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  request_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_ip_hash));
  select count(*) into request_count from public.device_api_requests
  where ip_hash = p_ip_hash
    and created_at > now() - make_interval(secs => p_window_seconds);
  if request_count >= p_limit then return false; end if;
  insert into public.device_api_requests(device_id, ip_hash) values (p_device_id, p_ip_hash);
  return true;
end;
$$;

create or replace function public.record_iot_heartbeat(
  p_device_id uuid,
  p_firmware_version text,
  p_sensor_status public.sensor_health
)
returns void language plpgsql security definer set search_path = public as $$
declare
  device_row public.iot_devices%rowtype;
  old_status public.sensor_health;
  alert_id bigint;
  alert_title text;
  alert_message text;
begin
  select * into device_row from public.iot_devices
  where id = p_device_id and is_active = true for update;
  if not found then raise exception 'inactive_device'; end if;
  old_status := device_row.sensor_status;
  update public.iot_devices set
    last_seen = now(),
    sensor_status = p_sensor_status,
    firmware_version = coalesce(p_firmware_version, firmware_version)
  where id = p_device_id and is_active = true;

  if p_sensor_status in ('degraded', 'failed') and p_sensor_status is distinct from old_status then
    if p_sensor_status = 'failed' then
      alert_title := 'Sensor failure';
      alert_message := 'Device heartbeat reports failed sensor diagnostics.';
      update public.monitoring_stations set status = 'offline'
      where id = device_row.station_id;
    else
      alert_title := 'Sensor degraded';
      alert_message := 'Device heartbeat reports degraded sensor diagnostics.';
    end if;
    insert into public.flood_alerts (station_id, device_id, alert_type, severity, message)
    values (
      device_row.station_id,
      device_row.id,
      'sensor_failure'::public.alert_type,
      'warning',
      alert_message
    ) returning id into alert_id;
    insert into public.notifications (user_id, alert_id, title, message)
    select id, alert_id, alert_title, alert_message from public.user_profiles
    where role in ('administrator', 'monitoring_officer');
  end if;
end;
$$;

create or replace function public.configure_station_thresholds(
  p_station_id uuid,
  p_warning_threshold_cm numeric,
  p_critical_threshold_cm numeric,
  p_thresholds_calibrated boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  station_row public.monitoring_stations%rowtype;
  latest_depth numeric;
  next_status public.station_status;
begin
  if p_warning_threshold_cm <= 0 or p_critical_threshold_cm <= p_warning_threshold_cm
    or p_critical_threshold_cm > 1000 then
    raise exception 'invalid_thresholds';
  end if;
  select * into station_row from public.monitoring_stations where id = p_station_id for update;
  if not found then raise exception 'station_not_found'; end if;

  select water_depth_cm into latest_depth from public.sensor_readings
  where station_id = p_station_id order by recorded_at desc limit 1;
  if latest_depth is null then
    next_status := 'offline';
  elsif latest_depth >= p_critical_threshold_cm then
    next_status := 'critical';
  elsif latest_depth >= p_warning_threshold_cm then
    next_status := 'warning';
  else
    next_status := 'normal';
  end if;

  update public.monitoring_stations set
    warning_threshold_cm = p_warning_threshold_cm,
    critical_threshold_cm = p_critical_threshold_cm,
    thresholds_calibrated = p_thresholds_calibrated,
    status = next_status
  where id = p_station_id;

  return jsonb_build_object('id', p_station_id, 'status', next_status);
end;
$$;

create or replace function public.process_offline_devices()
returns integer language plpgsql security definer set search_path = public as $$
declare
  device_row public.iot_devices%rowtype;
  contact_time timestamptz;
  new_alert_id bigint;
  alert_count integer := 0;
  lock_acquired boolean;
begin
  select pg_try_advisory_xact_lock(hashtext('floodguard-offline-device-alerts')) into lock_acquired;
  if not lock_acquired then return 0; end if;

  for device_row in
    select * from public.iot_devices
    where is_active
      and coalesce(last_seen, created_at) < now() - interval '5 minutes'
    for update
  loop
    contact_time := coalesce(device_row.last_seen, device_row.created_at);
    if not exists (
      select 1 from public.flood_alerts
      where device_id = device_row.id and alert_type = 'device_offline'
        and created_at > contact_time
    ) then
      insert into public.flood_alerts (station_id, device_id, alert_type, severity, message)
      values (device_row.station_id, device_row.id, 'device_offline', 'warning',
        format('Device %s has not communicated for more than five minutes.', device_row.device_id))
      returning id into new_alert_id;
      insert into public.notifications (user_id, alert_id, title, message)
      select id, new_alert_id, 'Device offline',
        format('Device %s has not communicated for more than five minutes.', device_row.device_id)
      from public.user_profiles where role in ('administrator', 'monitoring_officer');
      alert_count := alert_count + 1;
    end if;

    if not exists (
      select 1 from public.iot_devices active_device
      where active_device.station_id = device_row.station_id
        and active_device.is_active
        and active_device.last_seen >= now() - interval '5 minutes'
    ) then
      update public.monitoring_stations set status = 'offline'
      where id = device_row.station_id;
    end if;
  end loop;
  return alert_count;
end;
$$;

create or replace function public.ingest_iot_reading(
  p_device_id uuid,
  p_distance_cm numeric,
  p_reported_depth_cm numeric,
  p_water_sensor_value integer,
  p_water_contact boolean,
  p_sensor_status public.sensor_health,
  p_firmware_version text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  device_row public.iot_devices%rowtype;
  station_row public.monitoring_stations%rowtype;
  calculated_depth numeric(8,2);
  next_status public.station_status;
  old_status public.station_status;
  inserted_alert_id bigint;
  resolved_alert_type public.alert_type;
  resolved_severity public.alert_severity;
  resolved_message text;
  inserted_reading_id bigint;
begin
  select * into device_row from public.iot_devices where id = p_device_id and is_active = true for update;
  if not found then raise exception 'inactive_device'; end if;
  select * into station_row from public.monitoring_stations where id = device_row.station_id for update;
  if not found then raise exception 'station_not_found'; end if;

  calculated_depth := round(station_row.reference_height_cm - p_distance_cm, 2);
  if p_distance_cm < 0 or calculated_depth < 0
    or (p_reported_depth_cm is not null and abs(p_reported_depth_cm - calculated_depth) > 2.5) then
    raise exception 'invalid_measurement';
  end if;

  old_status := station_row.status;
  if p_sensor_status = 'failed' then
    next_status := 'offline';
  elsif calculated_depth >= station_row.critical_threshold_cm then
    next_status := 'critical';
  elsif calculated_depth >= station_row.warning_threshold_cm then
    next_status := 'warning';
  else
    next_status := 'normal';
  end if;

  insert into public.sensor_readings (
    device_id, station_id, distance_cm, water_depth_cm, water_sensor_value,
    water_contact, sensor_status
  ) values (
    device_row.id, station_row.id, p_distance_cm, calculated_depth,
    p_water_sensor_value, p_water_contact, p_sensor_status
  ) returning id into inserted_reading_id;

  update public.iot_devices set
    last_seen = now(),
    sensor_status = p_sensor_status,
    firmware_version = coalesce(p_firmware_version, firmware_version)
  where id = device_row.id;
  update public.monitoring_stations set status = next_status where id = station_row.id;

  if p_sensor_status = 'failed' and device_row.sensor_status is distinct from 'failed' then
    resolved_alert_type := 'sensor_failure';
    resolved_severity := 'warning';
    resolved_message := 'Sensor diagnostics report failure; measurements require inspection.';
  elsif next_status in ('warning', 'critical') and next_status is distinct from old_status then
    resolved_alert_type := next_status::text::public.alert_type;
    if next_status = 'critical' then
      resolved_severity := 'critical';
      resolved_message := format('Water depth reached %s cm (critical threshold: %s cm).', calculated_depth, station_row.critical_threshold_cm);
    else
      resolved_severity := 'warning';
      resolved_message := format('Water depth reached %s cm (warning threshold: %s cm).', calculated_depth, station_row.warning_threshold_cm);
    end if;
  end if;

  if resolved_alert_type is not null then
    insert into public.flood_alerts (station_id, device_id, alert_type, severity, message)
    values (station_row.id, device_row.id, resolved_alert_type, resolved_severity, resolved_message)
    returning id into inserted_alert_id;
    insert into public.notifications (user_id, alert_id, title, message)
    select id, inserted_alert_id, initcap(resolved_alert_type::text), resolved_message
    from public.user_profiles where role in ('administrator', 'monitoring_officer');
  end if;

  return jsonb_build_object(
    'reading_id', inserted_reading_id,
    'station_id', station_row.id,
    'water_depth_cm', calculated_depth,
    'risk_status', next_status,
    'alert_id', inserted_alert_id
  );
end;
$$;

create view public.iot_devices_with_status with (security_invoker = true) as
select d.id, d.device_id, d.station_id, d.device_name, d.hardware_type,
  d.firmware_version, d.is_active, d.sensor_status, d.last_seen, d.created_at, d.updated_at,
  case
  when not d.is_active then 'disabled'
  when d.last_seen is null or d.last_seen < now() - interval '5 minutes' then 'offline'
  else 'online'
end as connection_status
from public.iot_devices d;

create view public.latest_sensor_readings with (security_invoker = true) as
select distinct on (station_id) station_id, device_id, distance_cm, water_depth_cm,
  water_sensor_value, water_contact, sensor_status, recorded_at
from public.sensor_readings order by station_id, recorded_at desc;

create view public.monitoring_stations_with_status with (security_invoker = true) as
select s.id, s.station_name, s.location, s.latitude, s.longitude,
  s.reference_height_cm, s.warning_threshold_cm, s.critical_threshold_cm,
  s.thresholds_calibrated, s.created_at, s.updated_at,
  case when not exists (
    select 1 from public.iot_devices d
    where d.station_id = s.id and d.is_active
      and d.last_seen >= now() - interval '5 minutes'
  ) then 'offline'::public.station_status else s.status end as status
from public.monitoring_stations s;

alter table public.user_profiles enable row level security;
alter table public.monitoring_stations enable row level security;
alter table public.iot_devices enable row level security;
alter table public.sensor_readings enable row level security;
alter table public.flood_alerts enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.device_api_requests enable row level security;

create policy "Profiles readable by self or administrators" on public.user_profiles
for select to authenticated using (id = (select auth.uid()) or public.current_user_role() = 'administrator');
create policy "Administrators manage profiles" on public.user_profiles
for all to authenticated using (public.current_user_role() = 'administrator')
with check (public.current_user_role() = 'administrator');
revoke insert, update, delete on public.user_profiles from authenticated;

create policy "Authenticated users read stations" on public.monitoring_stations
for select to authenticated using (true);
create policy "Administrators manage stations" on public.monitoring_stations
for all to authenticated using (public.current_user_role() = 'administrator')
with check (public.current_user_role() = 'administrator');

create policy "Authenticated users read devices" on public.iot_devices
for select to authenticated using (true);
create policy "Administrators manage devices" on public.iot_devices
for all to authenticated using (public.current_user_role() = 'administrator')
with check (public.current_user_role() = 'administrator');

create policy "Authenticated users read readings" on public.sensor_readings
for select to authenticated using (true);
create policy "Authenticated users read alerts" on public.flood_alerts
for select to authenticated using (true);
create policy "Operators acknowledge alerts" on public.flood_alerts
for update to authenticated using (
  public.current_user_role() in ('administrator', 'monitoring_officer')
) with check (
  public.current_user_role() in ('administrator', 'monitoring_officer')
  and acknowledged = true
  and acknowledged_by = (select auth.uid())
);
revoke update on public.flood_alerts from authenticated;
grant update (acknowledged, acknowledged_by, acknowledged_at, response) on public.flood_alerts to authenticated;
create policy "Users read own notifications" on public.notifications
for select to authenticated using (user_id = (select auth.uid()));
create policy "Users update own notifications" on public.notifications
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
revoke update on public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;
create policy "Administrators read audit logs" on public.audit_logs
for select to authenticated using (public.current_user_role() = 'administrator');

revoke select on public.iot_devices from anon, authenticated;
grant select (id, device_id, station_id, device_name, hardware_type, firmware_version,
  is_active, sensor_status, last_seen, created_at, updated_at) on public.iot_devices to authenticated;
grant select on public.iot_devices_with_status to authenticated;
grant select on public.latest_sensor_readings to authenticated;
grant select on public.monitoring_stations_with_status to authenticated;
revoke all on public.device_api_requests from public, anon, authenticated;

revoke all on function public.allow_iot_request(text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.record_iot_heartbeat(uuid, text, public.sensor_health) from public, anon, authenticated;
revoke all on function public.configure_station_thresholds(uuid, numeric, numeric, boolean) from public, anon, authenticated;
revoke all on function public.process_offline_devices() from public, anon, authenticated;
revoke all on function public.ingest_iot_reading(uuid, numeric, numeric, integer, boolean, public.sensor_health, text) from public, anon, authenticated;
grant execute on function public.allow_iot_request(text, text, integer, integer) to service_role;
grant execute on function public.record_iot_heartbeat(uuid, text, public.sensor_health) to service_role;
grant execute on function public.configure_station_thresholds(uuid, numeric, numeric, boolean) to service_role;
grant execute on function public.process_offline_devices() to service_role;
grant execute on function public.ingest_iot_reading(uuid, numeric, numeric, integer, boolean, public.sensor_health, text) to service_role;

do $$
begin
  begin alter publication supabase_realtime add table public.sensor_readings; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.monitoring_stations; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.flood_alerts; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
end;
$$;

-- Set the first administrator manually after creating their Auth user:
-- update public.user_profiles set role = 'administrator' where id = '<auth-user-uuid>';
