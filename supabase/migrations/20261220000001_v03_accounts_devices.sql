-- Stream Remote V0.3 : comptes, appareils, contrôle exclusif, synchronisation, droits d'accès.
-- Règles : RLS sur toutes les tables exposées ; politiques « to authenticated » + propriété de la ligne ;
-- fonctions privilégiées en SECURITY DEFINER avec search_path vide et vérification de auth.uid().
-- Les appareils (extension, futures TV) ont leur propre identité : un utilisateur anonyme Supabase,
-- relié au compte du propriétaire par la table devices au moment de l'appairage.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists unaccent with schema extensions;

create schema if not exists private;
grant usage on schema private to authenticated;

-- ===================================================================== Types
create type public.device_kind as enum (
  'browser_extension', 'pwa', 'ios_phone', 'android_phone',
  'android_tv', 'tizen_tv', 'webos_tv', 'apple_tv', 'apple_watch', 'wear_os'
);
create type public.device_role as enum ('controller', 'target', 'companion');

-- ===================================================================== Tables
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 40),
  avatar_path text check (char_length(avatar_path) <= 200),
  language text check (language ~ '^[a-z]{2}$'),
  catalog_region text check (catalog_region ~ '^[A-Z]{2}$'),
  favorite_platforms text[] not null default '{}' check (cardinality(favorite_platforms) <= 40),
  favorite_genres int[] not null default '{}' check (cardinality(favorite_genres) <= 40),
  -- Privé par défaut : préparé pour la dimension sociale, sans rien de public en V0.3
  privacy jsonb not null default '{"profile": "private", "activity": "private"}',
  local_import_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key in ('smart_skip', 'track_history', 'app')),
  value jsonb not null,
  device_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Identité propre de l'appareil (utilisateur anonyme) ; vide pour un téléphone connecté au compte
  auth_uid uuid unique references auth.users (id) on delete set null,
  kind public.device_kind not null,
  role public.device_role not null,
  companion_of uuid references public.devices (id) on delete set null,
  name text not null check (char_length(name) between 1 and 40),
  capabilities text[] not null default '{}' check (cardinality(capabilities) <= 20),
  platform_info jsonb not null default '{}',
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index devices_user_id_idx on public.devices (user_id);
create index devices_companion_of_idx on public.devices (companion_of);

create table public.pairing_codes (
  code_hash text primary key,
  device_auth_uid uuid not null references auth.users (id) on delete cascade,
  device_info jsonb not null,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index pairing_codes_device_idx on public.pairing_codes (device_auth_uid);

-- Bail de contrôle : une seule télécommande active par appareil cible.
-- Le jeton n'est connu que de la télécommande qui l'a obtenu ; seul son hash est stocké.
create table public.control_leases (
  target_device_id uuid primary key references public.devices (id) on delete cascade,
  controller_device_id uuid references public.devices (id) on delete set null,
  epoch bigint not null default 0,
  token_hash text,
  granted_at timestamptz
);
create index control_leases_controller_idx on public.control_leases (controller_device_id);

create table public.watch_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content_id text not null check (content_id ~ '^[a-z0-9]+:[A-Za-z0-9_.-]{1,80}$'),
  platform text not null,
  type text check (type in ('movie', 'episode')),
  title text,
  series_title text,
  series_key text,
  season int,
  episode int,
  position numeric,
  duration numeric,
  status text check (status in ('started', 'in_progress', 'completed')),
  link text,
  tmdb jsonb,
  poster text,
  backdrop text,
  last_watched_at timestamptz,
  device_id uuid references public.devices (id) on delete set null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, content_id)
);
create index watch_entries_recent_idx on public.watch_entries (user_id, last_watched_at desc) where deleted_at is null;
create index watch_entries_device_idx on public.watch_entries (device_id);

create table public.watch_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  content_id text not null,
  kind text not null,
  at timestamptz not null,
  device_id uuid references public.devices (id) on delete set null,
  -- Un même événement renvoyé par la file d'attente n'est compté qu'une fois
  unique (user_id, content_id, at, kind)
);
create index watch_events_device_idx on public.watch_events (device_id);

create table public.watchlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  tmdb_type text not null check (tmdb_type in ('movie', 'tv')),
  tmdb_id int not null check (tmdb_id > 0),
  title text not null check (char_length(title) between 1 and 200),
  year text check (year ~ '^\d{4}$'),
  poster text check (poster like 'https://image.tmdb.org/%'),
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, tmdb_type, tmdb_id)
);

-- Droits d'accès, indépendants de l'authentification (aucun paiement en V0.3 : tout compte est « beta »)
create table public.entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'beta',
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled', 'expired')),
  max_screens int not null default 5,
  primary_controller_device_id uuid references public.devices (id) on delete set null,
  valid_until timestamptz,
  source text not null default 'beta',
  updated_at timestamptz not null default now()
);
create index entitlements_primary_idx on public.entitlements (primary_controller_device_id);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

-- ===================================================================== Fonctions internes
create function private.is_anonymous()
returns boolean language sql stable set search_path = ''
as $$ select coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) $$;

-- Appareil (identité anonyme) actif correspondant à l'appelant
create function private.caller_device()
returns public.devices language sql stable security definer set search_path = ''
as $$
  select d.* from public.devices d
  where d.auth_uid = (select auth.uid()) and d.revoked_at is null
$$;

-- Propriétaire des données de l'appelant : lui-même, ou le propriétaire de l'appareil appelant
create function private.owner_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select case when not private.is_anonymous() then (select auth.uid())
              else (select d.user_id from public.devices d
                    where d.auth_uid = (select auth.uid()) and d.revoked_at is null) end
$$;

-- Fenêtre glissante simple : true si la limite est dépassée
create function private.rate_limited(p_key text, p_max int, p_window interval)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / extract(epoch from p_window)) * extract(epoch from p_window));
  v_count int;
begin
  insert into public.rate_limits as r (key, window_start, count) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning count into v_count;
  delete from public.rate_limits where window_start < now() - interval '1 day';
  return v_count > p_max;
end $$;

-- Droits d'accès par fonctionnalité (beta : tout compte actif a accès)
create function private.has_access(p_user uuid, p_feature text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = p_user and e.status = 'active'
      and (e.valid_until is null or e.valid_until > now())
  )
$$;

create function private.device_owned(p_device uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.devices d where d.id = p_device and d.user_id = (select auth.uid()))
$$;

-- Accès à un canal Realtime « device:<id> » : appareils du même compte, ou l'appareil lui-même
create function private.can_use_device_topic(p_topic text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if p_topic !~ '^device:[0-9a-f-]{36}$' then return false; end if;
  v_id := substring(p_topic from 8)::uuid;
  return exists (
    select 1 from public.devices d
    where d.id = v_id and d.revoked_at is null
      and ((not private.is_anonymous() and d.user_id = (select auth.uid())) or d.auth_uid = (select auth.uid()))
  );
end $$;

-- Clé de regroupement d'une série (même règle que server/library/store.js)
create function private.series_key(p_platform text, p_title text)
returns text language sql immutable set search_path = ''
as $$
  select nullif(left(trim(both '-' from regexp_replace(lower(extensions.unaccent(p_title)), '[^a-z0-9]+', '-', 'g')), 80), '')
$$;

-- Les fonctions internes ne sont appelables que par les politiques et les fonctions publiques
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_anonymous(), private.owner_id(), private.device_owned(uuid),
  private.can_use_device_topic(text) to authenticated;

-- Profil et droits créés à l'inscription (pas pour les identités d'appareil anonymes)
create function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(new.is_anonymous, false) then return new; end if;
  insert into public.profiles (user_id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 40))
  on conflict do nothing;
  insert into public.entitlements (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ===================================================================== RLS
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.devices enable row level security;
alter table public.pairing_codes enable row level security;
alter table public.control_leases enable row level security;
alter table public.watch_entries enable row level security;
alter table public.watch_events enable row level security;
alter table public.watchlist enable row level security;
alter table public.entitlements enable row level security;
alter table public.rate_limits enable row level security;

revoke all on all tables in schema public from anon, authenticated;

-- Profil : le propriétaire (compte réel)
grant select, update on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Réglages : écrits par le compte, lus aussi par ses appareils (l'extension applique Smart Skip)
grant select, insert, update, delete on public.user_settings to authenticated;
create policy settings_select on public.user_settings for select to authenticated
  using (user_id = (select private.owner_id()));
create policy settings_insert on public.user_settings for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy settings_update on public.user_settings for update to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()))
  with check (user_id = (select auth.uid()));
create policy settings_delete on public.user_settings for delete to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()));

-- Appareils : le propriétaire voit et renomme les siens ; un appareil voit sa propre ligne
grant select on public.devices to authenticated;
grant update (name) on public.devices to authenticated;
create policy devices_select on public.devices for select to authenticated
  using ((user_id = (select auth.uid()) and not (select private.is_anonymous())) or auth_uid = (select auth.uid()));
create policy devices_rename on public.devices for update to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()) and revoked_at is null)
  with check (user_id = (select auth.uid()));

-- Bail : lu par le propriétaire et par l'appareil cible ; modifié uniquement par fonction
grant select on public.control_leases to authenticated;
create policy leases_select on public.control_leases for select to authenticated
  using (exists (
    select 1 from public.devices d where d.id = target_device_id and d.revoked_at is null
      and ((d.user_id = (select auth.uid()) and not (select private.is_anonymous())) or d.auth_uid = (select auth.uid()))
  ));

-- Bibliothèque : lecture par le propriétaire ; écriture par fonctions (règles de fusion)
grant select on public.watch_entries, public.watch_events to authenticated;
create policy entries_select on public.watch_entries for select to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy events_select on public.watch_events for select to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()));

grant select, insert, update on public.watchlist to authenticated;
create policy watchlist_select on public.watchlist for select to authenticated
  using (user_id = (select auth.uid()));
create policy watchlist_insert on public.watchlist for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy watchlist_update on public.watchlist for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.entitlements to authenticated;
create policy entitlements_select on public.entitlements for select to authenticated
  using (user_id = (select auth.uid()));
-- pairing_codes et rate_limits : RLS active, aucune politique, aucun droit (fonctions uniquement)

-- Realtime : canaux privés device:<id>
create policy device_topic_receive on realtime.messages for select to authenticated
  using ((select private.can_use_device_topic((select realtime.topic()))));
create policy device_topic_send on realtime.messages for insert to authenticated
  with check ((select private.can_use_device_topic((select realtime.topic()))));

-- Changements suivis en direct : bail (contrôle exclusif), appareils, réglages
alter publication supabase_realtime add table public.control_leases, public.devices, public.user_settings;

-- ===================================================================== Fonctions publiques (RPC)
-- Appairage, côté appareil : code à 8 caractères, 10 minutes, stocké sous forme de hash
create function public.create_pairing_code(p_kind public.device_kind, p_name text, p_capabilities text[] default '{}')
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(8);
  v_code text := '';
  i int;
begin
  if (select auth.uid()) is null or not private.is_anonymous() then raise exception 'device_identity_required'; end if;
  if exists (select 1 from public.devices d where d.auth_uid = (select auth.uid()) and d.revoked_at is null) then
    raise exception 'already_paired';
  end if;
  if private.rate_limited('pair-create:' || (select auth.uid()), 10, interval '1 hour') then raise exception 'rate_limited'; end if;
  for i in 0..7 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % length(v_alphabet)) + 1, 1);
  end loop;
  delete from public.pairing_codes p where p.device_auth_uid = (select auth.uid()) and p.claimed_at is null;
  insert into public.pairing_codes (code_hash, device_auth_uid, device_info, expires_at)
  values (encode(extensions.digest(v_code, 'sha256'), 'hex'), (select auth.uid()),
          jsonb_build_object('kind', p_kind, 'name', left(coalesce(nullif(trim(p_name), ''), 'Appareil'), 40),
                             'capabilities', to_jsonb(coalesce(p_capabilities, '{}'))),
          now() + interval '10 minutes');
  return query select v_code, now() + interval '10 minutes';
end $$;

-- Appairage, côté compte : le code relie l'identité de l'appareil au compte
create function public.claim_pairing_code(p_code text, p_name text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.pairing_codes;
  v_device uuid;
  v_kind public.device_kind;
begin
  if v_uid is null or private.is_anonymous() then raise exception 'account_required'; end if;
  if private.rate_limited('pair-claim:' || v_uid, 5, interval '10 minutes') then raise exception 'rate_limited'; end if;
  select * into v_row from public.pairing_codes p
  where p.code_hash = encode(extensions.digest(upper(replace(coalesce(p_code, ''), '-', '')), 'sha256'), 'hex')
  for update;
  if not found or v_row.claimed_at is not null or v_row.expires_at < now() then raise exception 'invalid_code'; end if;
  if not private.has_access(v_uid, 'pair') then raise exception 'no_access'; end if;
  if (select count(*) from public.devices d where d.user_id = v_uid and d.role = 'target' and d.revoked_at is null)
     >= (select e.max_screens from public.entitlements e where e.user_id = v_uid) then
    raise exception 'too_many_screens';
  end if;
  v_kind := (v_row.device_info ->> 'kind')::public.device_kind;
  insert into public.devices (user_id, auth_uid, kind, role, name, capabilities)
  values (v_uid, v_row.device_auth_uid, v_kind,
          case when v_kind in ('apple_watch', 'wear_os') then 'companion'::public.device_role else 'target'::public.device_role end,
          left(coalesce(nullif(trim(p_name), ''), v_row.device_info ->> 'name'), 40),
          array(select jsonb_array_elements_text(v_row.device_info -> 'capabilities')))
  returning id into v_device;
  update public.pairing_codes set claimed_at = now() where code_hash = v_row.code_hash;
  insert into public.control_leases (target_device_id) values (v_device) on conflict do nothing;
  return v_device;
end $$;

-- Télécommande (téléphone, PWA) : enregistrée au premier usage, puis reconnue par son identifiant
create function public.register_controller(p_device_id uuid, p_kind public.device_kind, p_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null or private.is_anonymous() then raise exception 'account_required'; end if;
  if p_kind not in ('pwa', 'ios_phone', 'android_phone') then raise exception 'invalid_kind'; end if;
  update public.devices set last_seen_at = now()
  where id = p_device_id and user_id = v_uid and role = 'controller' and revoked_at is null
  returning id into v_id;
  if v_id is not null then return v_id; end if;
  if private.rate_limited('controller:' || v_uid, 20, interval '1 day') then raise exception 'rate_limited'; end if;
  insert into public.devices (user_id, kind, role, name)
  values (v_uid, p_kind, 'controller', left(coalesce(nullif(trim(p_name), ''), 'Téléphone'), 40))
  returning id into v_id;
  return v_id;
end $$;

-- Prise de contrôle explicite : nouveau jeton, ancien bail invalidé
create function public.take_control(p_target uuid, p_controller uuid)
returns table (token text, epoch bigint)
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_token text := encode(extensions.gen_random_bytes(32), 'hex'); v_epoch bigint;
begin
  if v_uid is null or private.is_anonymous() then raise exception 'account_required'; end if;
  if not exists (select 1 from public.devices d where d.id = p_target and d.user_id = v_uid and d.role = 'target' and d.revoked_at is null)
     or not exists (select 1 from public.devices d where d.id = p_controller and d.user_id = v_uid and d.role = 'controller' and d.revoked_at is null) then
    raise exception 'device_not_found';
  end if;
  if not private.has_access(v_uid, 'control') then raise exception 'no_access'; end if;
  insert into public.control_leases as l (target_device_id, controller_device_id, epoch, token_hash, granted_at)
  values (p_target, p_controller, 1, encode(extensions.digest(v_token, 'sha256'), 'hex'), now())
  on conflict (target_device_id) do update
    set controller_device_id = excluded.controller_device_id, epoch = l.epoch + 1,
        token_hash = excluded.token_hash, granted_at = now()
  returning l.epoch into v_epoch;
  return query select v_token, v_epoch;
end $$;

create function public.release_control(p_target uuid, p_controller uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.device_owned(p_target) or private.is_anonymous() then raise exception 'device_not_found'; end if;
  update public.control_leases set controller_device_id = null, token_hash = null, epoch = epoch + 1, granted_at = now()
  where target_device_id = p_target and controller_device_id = p_controller;
end $$;

-- Révocation : l'appareil perd tout accès (lignes, canaux, bail). La suppression de son identité
-- anonyme (sessions) est faite ensuite par l'Edge Function revoke-device.
create function public.revoke_device(p_device uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_auth uuid;
begin
  if private.is_anonymous() or not private.device_owned(p_device) then raise exception 'device_not_found'; end if;
  update public.devices set revoked_at = now(), updated_at = now() where id = p_device returning auth_uid into v_auth;
  update public.control_leases set controller_device_id = null, token_hash = null, epoch = epoch + 1
  where target_device_id = p_device or controller_device_id = p_device;
  update public.entitlements set primary_controller_device_id = null where primary_controller_device_id = p_device;
  return v_auth;
end $$;

create function public.set_primary_controller(p_device uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if private.is_anonymous() or not exists (
    select 1 from public.devices d where d.id = p_device and d.user_id = (select auth.uid()) and d.role = 'controller' and d.revoked_at is null
  ) then raise exception 'device_not_found'; end if;
  update public.entitlements set primary_controller_device_id = p_device, updated_at = now() where user_id = (select auth.uid());
end $$;

-- Suivi de visionnage : mêmes règles que server/library/store.js (validateTrack, applyTrack).
-- L'ordre est donné par l'horodatage « at » de l'événement : un événement plus ancien que la
-- dernière lecture complète seulement les champs vides, sans faire reculer la progression.
create function public.record_watch_events(p_events jsonb)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := private.owner_id();
  v_device uuid := (select d.id from public.devices d where d.auth_uid = (select auth.uid()) and d.revoked_at is null);
  ev jsonb; e public.watch_entries;
  v_cid text; v_kind text; v_at timestamptz; v_newer boolean; v_pos numeric; v_dur numeric; v_next text; v_n int := 0;
begin
  if v_owner is null then raise exception 'account_required'; end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 500 then raise exception 'bad_request'; end if;
  if exists (select 1 from public.user_settings s where s.user_id = v_owner and s.key = 'track_history' and s.value = 'false'::jsonb) then
    return 0; -- historique désactivé : rien n'est enregistré
  end if;
  for ev in select * from jsonb_array_elements(p_events) loop
    v_cid := ev ->> 'contentId';
    v_kind := ev ->> 'kind';
    if v_cid is null or v_cid !~ '^[a-z0-9]+:[A-Za-z0-9_.-]{1,80}$' or split_part(v_cid, ':', 1) <> ev ->> 'platform'
       or v_kind is null or v_kind not in ('play', 'pause', 'progress', 'ended', 'close') then continue; end if;
    if (ev ? 'title' and (jsonb_typeof(ev -> 'title') <> 'string' or char_length(ev ->> 'title') > 200))
       or (ev ? 'seriesTitle' and (jsonb_typeof(ev -> 'seriesTitle') <> 'string' or char_length(ev ->> 'seriesTitle') > 200))
       or (ev ? 'season' and (jsonb_typeof(ev -> 'season') <> 'number' or (ev ->> 'season')::numeric not between 0 and 9999))
       or (ev ? 'episode' and (jsonb_typeof(ev -> 'episode') <> 'number' or (ev ->> 'episode')::numeric not between 0 and 99999))
       or (ev ? 'position' and (jsonb_typeof(ev -> 'position') <> 'number' or (ev ->> 'position')::numeric not between 0 and 604800))
       or (ev ? 'duration' and (jsonb_typeof(ev -> 'duration') <> 'number' or (ev ->> 'duration')::numeric not between 1 and 604800))
       or (ev ? 'status' and coalesce(ev ->> 'status', '') not in ('started', 'in_progress', 'completed'))
       or (ev ? 'mediaType' and coalesce(ev ->> 'mediaType', '') not in ('movie', 'episode'))
       or (ev ? 'link' and (coalesce(ev ->> 'link', '') !~ '^https://\S+$' or char_length(ev ->> 'link') > 500)) then
      continue; -- un champ mal formé invalide tout l'événement
    end if;
    v_at := case when jsonb_typeof(ev -> 'at') = 'number' and (ev ->> 'at')::numeric between 1577836800000 and extract(epoch from now()) * 1000 + 60000
                 then to_timestamp((ev ->> 'at')::numeric / 1000) else now() end;

    insert into public.watch_events (user_id, content_id, kind, at, device_id)
    values (v_owner, v_cid, v_kind, v_at, v_device) on conflict do nothing;
    if not found then continue; end if; -- déjà reçu

    select * into e from public.watch_entries w where w.user_id = v_owner and w.content_id = v_cid for update;
    if not found or e.deleted_at is not null then
      insert into public.watch_entries as w (user_id, content_id, platform, status, last_watched_at, device_id)
      values (v_owner, v_cid, ev ->> 'platform', 'started', v_at, v_device)
      on conflict (user_id, content_id) do update
        set deleted_at = null, type = null, title = null, series_title = null, series_key = null, season = null, episode = null,
            position = null, duration = null, status = 'started', link = null, last_watched_at = v_at, device_id = v_device
      returning * into e;
    end if;
    v_newer := v_at >= e.last_watched_at;

    -- Champs : remplacés si l'événement est le plus récent, sinon seulement complétés
    e.type := case when ev ? 'mediaType' and (v_newer or e.type is null) then ev ->> 'mediaType' else e.type end;
    e.title := case when ev ? 'title' and (v_newer or e.title is null) then trim(ev ->> 'title') else e.title end;
    e.season := case when ev ? 'season' and (v_newer or e.season is null) then (ev ->> 'season')::int else e.season end;
    e.episode := case when ev ? 'episode' and (v_newer or e.episode is null) then (ev ->> 'episode')::int else e.episode end;
    e.link := case when ev ? 'link' and (v_newer or e.link is null) then ev ->> 'link' else e.link end;
    if ev ? 'seriesTitle' and (v_newer or e.series_title is null) then
      e.series_title := trim(ev ->> 'seriesTitle');
      e.series_key := e.platform || ':series:' || private.series_key(e.platform, e.series_title);
      e.type := coalesce(e.type, 'episode');
      if e.tmdb is null then -- nouvel épisode d'une série déjà enrichie
        select w.tmdb, coalesce(e.poster, w.poster), coalesce(e.backdrop, w.backdrop) into e.tmdb, e.poster, e.backdrop
        from public.watch_entries w
        where w.user_id = v_owner and w.series_key = e.series_key and w.tmdb is not null and w.deleted_at is null limit 1;
      end if;
    end if;
    if v_newer then
      if ev ? 'duration' then e.duration := (ev ->> 'duration')::numeric; end if;
      v_pos := case when ev ? 'position' then (ev ->> 'position')::numeric end;
      if v_pos is not null then e.position := v_pos; end if;
      v_dur := e.duration;
      v_next := coalesce(ev ->> 'status', case when v_kind = 'ended' then 'completed' end,
        case when v_pos is not null and v_dur is not null then
          case when v_pos >= v_dur * 0.9 then 'completed' when v_pos > 0 then 'in_progress' else 'started' end end);
      if v_next is not null then
        -- Un titre terminé ne redescend pas, sauf revisionnage (retour sous 5 %)
        if e.status = 'completed' and v_next <> 'completed' and not (v_pos is not null and v_dur is not null and v_pos < v_dur * 0.05) then
          v_next := 'completed';
        end if;
        e.status := v_next;
      end if;
      e.last_watched_at := v_at;
      e.device_id := v_device;
    end if;

    update public.watch_entries set type = e.type, title = e.title, series_title = e.series_title, series_key = e.series_key,
      season = e.season, episode = e.episode, position = e.position, duration = e.duration, status = e.status, link = e.link,
      tmdb = e.tmdb, poster = e.poster, backdrop = e.backdrop, last_watched_at = e.last_watched_at, device_id = e.device_id,
      updated_at = now()
    where id = e.id;
    v_n := v_n + 1;
  end loop;
  if v_device is not null then update public.devices set last_seen_at = now() where id = v_device; end if;
  return v_n;
end $$;

-- Suppression d'un élément / de tout l'historique : seuls les identifiants restent (synchronisation)
create function public.delete_watch_entry(p_content_id text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if private.is_anonymous() then raise exception 'account_required'; end if;
  update public.watch_entries set deleted_at = now(), updated_at = now(), type = null, title = null, series_title = null,
    series_key = null, season = null, episode = null, position = null, duration = null, status = null, link = null,
    tmdb = null, poster = null, backdrop = null
  where user_id = (select auth.uid()) and content_id = p_content_id and deleted_at is null;
  if not found then return false; end if;
  delete from public.watch_events where user_id = (select auth.uid()) and content_id = p_content_id;
  return true;
end $$;

create function public.clear_watch_history()
returns int
language plpgsql security definer set search_path = ''
as $$
declare v_n int;
begin
  if private.is_anonymous() then raise exception 'account_required'; end if;
  update public.watch_entries set deleted_at = now(), updated_at = now(), type = null, title = null, series_title = null,
    series_key = null, season = null, episode = null, position = null, duration = null, status = null, link = null,
    tmdb = null, poster = null, backdrop = null
  where user_id = (select auth.uid()) and deleted_at is null;
  get diagnostics v_n = row_count;
  delete from public.watch_events where user_id = (select auth.uid());
  return v_n;
end $$;

-- Migration de l'historique local (avec l'accord de l'utilisateur) : le visionnage le plus récent gagne
create function public.import_local_library(p_entries jsonb, p_watchlist jsonb default '[]')
returns int
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); x jsonb; v_n int := 0; v_at timestamptz;
begin
  if v_uid is null or private.is_anonymous() then raise exception 'account_required'; end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 5000 then raise exception 'bad_request'; end if;
  for x in select * from jsonb_array_elements(p_entries) loop
    continue when coalesce(x ->> 'contentId', '') !~ '^[a-z0-9]+:[A-Za-z0-9_.-]{1,80}$' or coalesce(jsonb_typeof(x -> 'lastWatchedAt'), '') <> 'number';
    v_at := to_timestamp(least((x ->> 'lastWatchedAt')::numeric, extract(epoch from now()) * 1000) / 1000);
    insert into public.watch_entries as w (user_id, content_id, platform, type, title, series_title, series_key, season, episode,
      position, duration, status, link, tmdb, poster, backdrop, last_watched_at)
    values (v_uid, x ->> 'contentId', split_part(x ->> 'contentId', ':', 1),
      case when x ->> 'type' in ('movie', 'episode') then x ->> 'type' end,
      left(x ->> 'title', 200), left(x ->> 'seriesTitle', 200),
      case when x ->> 'seriesTitle' is not null then split_part(x ->> 'contentId', ':', 1) || ':series:' || private.series_key('', x ->> 'seriesTitle') end,
      case when jsonb_typeof(x -> 'season') = 'number' then (x ->> 'season')::int end,
      case when jsonb_typeof(x -> 'episode') = 'number' then (x ->> 'episode')::int end,
      case when jsonb_typeof(x -> 'position') = 'number' then (x ->> 'position')::numeric end,
      case when jsonb_typeof(x -> 'duration') = 'number' then (x ->> 'duration')::numeric end,
      case when x ->> 'status' in ('started', 'in_progress', 'completed') then x ->> 'status' end,
      case when x ->> 'link' ~ '^https://\S+$' then left(x ->> 'link', 500) end,
      case when jsonb_typeof(x -> 'tmdb') = 'object' then x -> 'tmdb' end,
      case when x ->> 'poster' like 'https://image.tmdb.org/%' then x ->> 'poster' end,
      case when x ->> 'backdrop' like 'https://image.tmdb.org/%' then x ->> 'backdrop' end,
      v_at)
    on conflict (user_id, content_id) do update set
      type = coalesce(excluded.type, w.type), title = coalesce(excluded.title, w.title),
      series_title = coalesce(excluded.series_title, w.series_title), series_key = coalesce(excluded.series_key, w.series_key),
      season = coalesce(excluded.season, w.season), episode = coalesce(excluded.episode, w.episode),
      position = case when excluded.last_watched_at > w.last_watched_at then excluded.position else w.position end,
      duration = coalesce(excluded.duration, w.duration),
      status = case when w.status = 'completed' then 'completed'
                    when excluded.last_watched_at > w.last_watched_at then excluded.status else w.status end,
      link = coalesce(excluded.link, w.link), tmdb = coalesce(w.tmdb, excluded.tmdb),
      poster = coalesce(w.poster, excluded.poster), backdrop = coalesce(w.backdrop, excluded.backdrop),
      last_watched_at = greatest(w.last_watched_at, excluded.last_watched_at), updated_at = now()
    where w.deleted_at is null;
    v_n := v_n + 1;
  end loop;
  if jsonb_typeof(p_watchlist) = 'array' then
    for x in select * from jsonb_array_elements(p_watchlist) loop
      continue when coalesce(x -> 'tmdb' ->> 'type', '') not in ('movie', 'tv') or coalesce(jsonb_typeof(x -> 'tmdb' -> 'id'), '') <> 'number'
        or coalesce(x ->> 'title', '') = '';
      insert into public.watchlist (user_id, tmdb_type, tmdb_id, title, year, poster)
      values (v_uid, x -> 'tmdb' ->> 'type', (x -> 'tmdb' ->> 'id')::int, left(x ->> 'title', 200),
              case when x ->> 'year' ~ '^\d{4}$' then x ->> 'year' end,
              case when x ->> 'poster' like 'https://image.tmdb.org/%' then x ->> 'poster' end)
      on conflict do nothing;
    end loop;
  end if;
  update public.profiles set local_import_at = now(), updated_at = now() where user_id = v_uid;
  return v_n;
end $$;

-- Fonctions publiques : jamais pour anon ; réservées aux sessions authentifiées (comptes ou appareils)
revoke execute on function public.create_pairing_code(public.device_kind, text, text[]), public.claim_pairing_code(text, text),
  public.register_controller(uuid, public.device_kind, text), public.take_control(uuid, uuid), public.release_control(uuid, uuid),
  public.revoke_device(uuid), public.set_primary_controller(uuid), public.record_watch_events(jsonb),
  public.delete_watch_entry(text), public.clear_watch_history(), public.import_local_library(jsonb, jsonb)
  from public, anon;
grant execute on function public.create_pairing_code(public.device_kind, text, text[]), public.claim_pairing_code(text, text),
  public.register_controller(uuid, public.device_kind, text), public.take_control(uuid, uuid), public.release_control(uuid, uuid),
  public.revoke_device(uuid), public.set_primary_controller(uuid), public.record_watch_events(jsonb),
  public.delete_watch_entry(text), public.clear_watch_history(), public.import_local_library(jsonb, jsonb)
  to authenticated;

-- ===================================================================== Photos de profil
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and not (select private.is_anonymous()));
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
