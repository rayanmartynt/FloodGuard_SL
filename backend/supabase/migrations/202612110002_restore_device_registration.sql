create function public.register_iot_device(
  p_device_id text,
  p_device_name text,
  p_station_id uuid,
  p_firmware_version text,
  p_api_key_hash text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  registered_device public.iot_devices%rowtype;
  restored boolean := false;
begin
  if not exists (
    select 1 from public.user_profiles
    where id = p_user_id and role = 'administrator'
  ) then
    raise exception 'administrator_required' using errcode = '42501';
  end if;

  insert into public.iot_devices (
    device_id, device_name, station_id, firmware_version, api_key_hash, hardware_type
  ) values (
    p_device_id, p_device_name, p_station_id, p_firmware_version,
    p_api_key_hash, 'Arduino UNO R4 WiFi'
  )
  on conflict (device_id) do nothing
  returning * into registered_device;

  if not found then
    update public.iot_devices
    set archived_at = null,
        is_active = true,
        api_key_hash = p_api_key_hash,
        device_name = p_device_name,
        station_id = p_station_id,
        firmware_version = p_firmware_version,
        last_seen = null,
        sensor_status = 'online'
    where device_id = p_device_id and archived_at is not null
    returning * into registered_device;

    if not found then
      raise exception 'device_id_in_use' using errcode = '23505';
    end if;
    restored := true;
  end if;

  insert into public.audit_logs (user_id, action, description)
  values (
    p_user_id,
    case when restored then 'device.restore' else 'device.create' end,
    format('%s IoT device %s.',
      case when restored then 'Restored' else 'Registered' end, p_device_id)
  );

  return jsonb_build_object(
    'device', jsonb_build_object(
      'id', registered_device.id,
      'device_id', registered_device.device_id,
      'device_name', registered_device.device_name
    ),
    'restored', restored
  );
end;
$$;

revoke all on function public.register_iot_device(text, text, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.register_iot_device(text, text, uuid, text, text, uuid) to service_role;

notify pgrst, 'reload schema';
