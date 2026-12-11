alter table public.iot_devices
  add column archived_at timestamptz,
  add constraint archived_device_inactive check (archived_at is null or not is_active);

grant select (archived_at) on public.iot_devices to authenticated;

create or replace view public.iot_devices_with_status with (security_invoker = true) as
select d.id, d.device_id, d.station_id, d.device_name, d.hardware_type,
  d.firmware_version, d.is_active, d.sensor_status, d.last_seen, d.created_at, d.updated_at,
  case
    when not d.is_active then 'disabled'
    when d.last_seen is null or d.last_seen < now() - interval '5 minutes' then 'offline'
    else 'online'
  end as connection_status
from public.iot_devices d
where d.archived_at is null;

create function public.archive_iot_device(p_device_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  archived_device_id text;
begin
  if not exists (
    select 1 from public.user_profiles
    where id = p_user_id and role = 'administrator'
  ) then
    raise exception 'administrator_required';
  end if;

  update public.iot_devices
  set is_active = false, archived_at = now()
  where id = p_device_id and archived_at is null
  returning device_id into archived_device_id;

  if not found then
    return false;
  end if;

  insert into public.audit_logs (user_id, action, description)
  values (p_user_id, 'device.archive', format('Archived IoT device %s.', archived_device_id));

  return true;
end;
$$;

revoke all on function public.archive_iot_device(uuid, uuid) from public, anon, authenticated;
grant execute on function public.archive_iot_device(uuid, uuid) to service_role;
