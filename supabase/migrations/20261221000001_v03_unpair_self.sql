-- Un appareil (identité anonyme) peut se dissocier lui-même, depuis le popup de l'extension.
-- Renvoie son identité pour que l'Edge Function revoke-device la supprime ensuite.
create function public.unpair_self()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_device uuid;
begin
  if (select auth.uid()) is null or not private.is_anonymous() then raise exception 'device_identity_required'; end if;
  update public.devices set revoked_at = now(), updated_at = now()
  where auth_uid = (select auth.uid()) and revoked_at is null
  returning id into v_device;
  if v_device is not null then
    update public.control_leases set controller_device_id = null, token_hash = null, epoch = epoch + 1
    where target_device_id = v_device;
  end if;
  return (select auth.uid());
end $$;
revoke execute on function public.unpair_self() from public, anon;
grant execute on function public.unpair_self() to authenticated;
