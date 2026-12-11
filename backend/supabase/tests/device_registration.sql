-- Run after all migrations in a test database. All fixtures are rolled back.
begin;

do $$
declare
  admin_id uuid := gen_random_uuid();
  viewer_id uuid := gen_random_uuid();
  original_station_id uuid := gen_random_uuid();
  next_station_id uuid := gen_random_uuid();
  device_label text := 'registration-test-' || gen_random_uuid()::text;
  device_uuid uuid;
  result jsonb;
begin
  insert into auth.users (id) values (admin_id), (viewer_id);
  update public.user_profiles set role = 'administrator' where id = admin_id;
  insert into public.monitoring_stations (id, station_name, location, reference_height_cm)
  values (original_station_id, 'Registration test', 'Test', 70),
         (next_station_id, 'Restoration test', 'Test', 70);

  begin
    perform public.register_iot_device(device_label, 'Test', original_station_id, null, repeat('a', 64), viewer_id);
    raise exception 'Non-administrator registration was allowed';
  exception when insufficient_privilege then
    null;
  end;

  result := public.register_iot_device(device_label, 'Original', original_station_id, '1.0', repeat('a', 64), admin_id);
  assert result->>'restored' = 'false';
  device_uuid := (result->'device'->>'id')::uuid;
  assert device_uuid is not null;

  begin
    perform public.register_iot_device(device_label, 'Duplicate', original_station_id, null, repeat('b', 64), admin_id);
    raise exception 'Duplicate active device registration was allowed';
  exception when unique_violation then
    null;
  end;
  assert (select api_key_hash = repeat('a', 64) from public.iot_devices where id = device_uuid);

  update public.iot_devices set is_active = false where id = device_uuid;
  begin
    perform public.register_iot_device(device_label, 'Disabled duplicate', original_station_id, null, repeat('b', 64), admin_id);
    raise exception 'Duplicate disabled device registration was allowed';
  exception when unique_violation then
    null;
  end;

  insert into public.sensor_readings (
    device_id, station_id, distance_cm, water_depth_cm, water_contact, sensor_status
  ) values (device_uuid, original_station_id, 50, 20, false, 'online');
  insert into public.flood_alerts (device_id, station_id, alert_type, severity, message)
  values (device_uuid, original_station_id, 'warning', 'warning', 'Test alert');
  update public.iot_devices set last_seen = now(), sensor_status = 'failed' where id = device_uuid;
  perform public.archive_iot_device(device_uuid, admin_id);

  begin
    perform public.register_iot_device(device_label, 'Invalid station', gen_random_uuid(), null, repeat('b', 64), admin_id);
    raise exception 'Invalid station was accepted';
  exception when foreign_key_violation then
    null;
  end;
  assert (select archived_at is not null and api_key_hash = repeat('a', 64)
          from public.iot_devices where id = device_uuid);

  result := public.register_iot_device(device_label, 'Restored', next_station_id, null, repeat('b', 64), admin_id);
  assert result->>'restored' = 'true';
  assert (result->'device'->>'id')::uuid = device_uuid;
  assert result->'device'->>'device_name' = 'Restored';
  assert (select archived_at is null and is_active and last_seen is null
                 and sensor_status = 'online' and api_key_hash = repeat('b', 64)
                 and station_id = next_station_id and firmware_version is null
          from public.iot_devices where id = device_uuid);
  assert (select connection_status = 'offline' from public.iot_devices_with_status where id = device_uuid);
  assert (select count(*) = 1 from public.sensor_readings where device_id = device_uuid and station_id = original_station_id);
  assert (select count(*) = 1 from public.flood_alerts where device_id = device_uuid and station_id = original_station_id);
  assert (select count(*) = 1 from public.audit_logs
          where user_id = admin_id and action = 'device.restore');
  assert not has_function_privilege('authenticated', 'public.register_iot_device(text,text,uuid,text,text,uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.register_iot_device(text,text,uuid,text,text,uuid)', 'execute');
  assert has_function_privilege('service_role', 'public.register_iot_device(text,text,uuid,text,text,uuid)', 'execute');
end;
$$;

rollback;
