-- Bibliothèque façon Letterboxd : un enregistrement par titre TMDB (film ou série entière),
-- au-dessus des entrées de suivi par plateforme (watch_entries).
--  • Listes : watched (Vus) · watching (En cours) · watchlist (À voir) ; privé, propriétaire seul.
--  • Note de 1 à 10 (demi-étoiles : ½ à 5 étoiles), coup de cœur, avis court, date du dernier visionnage.
--  • Remplissage automatique par déclencheur sur watch_entries : l'extension n'a rien à changer.
--  • Remplace la table watchlist (vide), utilisée seulement par l'import de l'historique local.

create table public.library_titles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tmdb_type text not null check (tmdb_type in ('movie', 'tv')),
  tmdb_id int not null check (tmdb_id > 0),
  status text not null check (status in ('watched', 'watching', 'watchlist')),
  rating smallint check (rating between 1 and 10),
  liked boolean not null default false,
  review text check (char_length(review) <= 500),
  title text check (char_length(title) between 1 and 200),
  year text check (year ~ '^\d{4}$'),
  poster text check (poster like 'https://image.tmdb.org/%'),
  backdrop text check (backdrop like 'https://image.tmdb.org/%'),
  last_watched_at timestamptz,
  seen_season int check (seen_season > 0),      -- série : dernière saison vue en entier
  ask_rating boolean not null default false,     -- carte « Ta note ? » à proposer une fois
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,                        -- « Retirer de la bibliothèque » (l'historique reste)
  unique (user_id, tmdb_type, tmdb_id)
);
create index library_titles_list_idx on public.library_titles (user_id, status, last_watched_at desc nulls last)
  where deleted_at is null;

alter table public.library_titles enable row level security;
grant select, insert, update on public.library_titles to authenticated;
create policy library_select on public.library_titles for select to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy library_insert on public.library_titles for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy library_update on public.library_titles for update to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()))
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));

-- Remplissage automatique depuis le suivi :
--  • film vu : fin de la vidéo ou 90 % ;
--  • série vue : dernier épisode de la dernière saison sortie (connue par l'enrichissement TMDB) ;
--  • un titre « À voir » lancé passe « En cours » ; une série vue revient « En cours » à une nouvelle saison ;
--  • un titre retiré qui est regardé à nouveau revient dans la bibliothèque.
-- Ne doit jamais empêcher l'enregistrement du visionnage : en cas d'erreur, simple avertissement.
create function private.sync_library_from_entry()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_type text := new.tmdb ->> 'type';
  v_id int;
  v_finished boolean;
  v_poster text := case when new.poster like 'https://image.tmdb.org/%' then new.poster end;
  v_backdrop text := case when new.backdrop like 'https://image.tmdb.org/%' then new.backdrop end;
  v_title text := nullif(left(coalesce(new.series_title, new.title), 200), '');
  l public.library_titles;
begin
  if coalesce(v_type, '') not in ('movie', 'tv') or coalesce(jsonb_typeof(new.tmdb -> 'id'), '') <> 'number' then return null; end if;
  v_id := (new.tmdb ->> 'id')::int;
  v_finished := new.status = 'completed' or (new.duration > 0 and new.position / new.duration >= 0.9);
  if v_type = 'tv' then
    v_finished := v_finished and jsonb_typeof(new.tmdb -> 'lastSeason') = 'number' and jsonb_typeof(new.tmdb -> 'lastEpisode') = 'number'
      and new.season >= (new.tmdb ->> 'lastSeason')::int and new.episode >= (new.tmdb ->> 'lastEpisode')::int;
  end if;
  v_finished := coalesce(v_finished, false);

  select * into l from public.library_titles
    where user_id = new.user_id and tmdb_type = v_type and tmdb_id = v_id for update;
  if not found then
    insert into public.library_titles (user_id, tmdb_type, tmdb_id, status, title, poster, backdrop, last_watched_at, seen_season, ask_rating)
    values (new.user_id, v_type, v_id, case when v_finished then 'watched' else 'watching' end, v_title, v_poster, v_backdrop,
            new.last_watched_at, case when v_finished and v_type = 'tv' then new.season end, v_finished)
    on conflict (user_id, tmdb_type, tmdb_id) do nothing;
    return null;
  end if;

  update public.library_titles set
    status = case
      when v_finished then 'watched'
      when l.deleted_at is not null or l.status = 'watchlist' then 'watching'
      when l.status = 'watched' and v_type = 'tv' and new.season > coalesce(l.seen_season, 0) then 'watching'
      else l.status end,
    seen_season = case when v_finished and v_type = 'tv' then greatest(coalesce(l.seen_season, 0), new.season) else l.seen_season end,
    ask_rating = case when v_finished and (l.status <> 'watched' or l.deleted_at is not null) and l.rating is null then true else l.ask_rating end,
    last_watched_at = greatest(l.last_watched_at, new.last_watched_at),
    title = coalesce(l.title, v_title), poster = coalesce(l.poster, v_poster), backdrop = coalesce(l.backdrop, v_backdrop),
    deleted_at = null, updated_at = now()
  where id = l.id;
  return null;
exception when others then
  raise warning 'library sync skipped for entry %: %', new.id, sqlerrm;
  return null;
end $$;
revoke execute on function private.sync_library_from_entry() from public, anon, authenticated;

create trigger watch_entries_sync_library
  after insert or update on public.watch_entries
  for each row when (new.deleted_at is null and new.tmdb is not null)
  execute function private.sync_library_from_entry();

-- La liste « À voir » de l'import local va désormais dans la bibliothèque
insert into public.library_titles (user_id, tmdb_type, tmdb_id, status, title, year, poster, created_at, updated_at)
select user_id, tmdb_type, tmdb_id, 'watchlist', title, year, poster, added_at, updated_at
from public.watchlist where deleted_at is null
on conflict (user_id, tmdb_type, tmdb_id) do nothing;

create or replace function public.import_local_library(p_entries jsonb, p_watchlist jsonb default '[]')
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
      insert into public.library_titles (user_id, tmdb_type, tmdb_id, status, title, year, poster)
      values (v_uid, x -> 'tmdb' ->> 'type', (x -> 'tmdb' ->> 'id')::int, 'watchlist', left(x ->> 'title', 200),
              case when x ->> 'year' ~ '^\d{4}$' then x ->> 'year' end,
              case when x ->> 'poster' like 'https://image.tmdb.org/%' then x ->> 'poster' end)
      on conflict (user_id, tmdb_type, tmdb_id) do nothing;
    end loop;
  end if;
  update public.profiles set local_import_at = now(), updated_at = now() where user_id = v_uid;
  return v_n;
end $$;

drop table public.watchlist;

-- Entrées déjà enrichies : passage dans la bibliothèque (le déclencheur fait le travail)
update public.watch_entries set updated_at = updated_at where deleted_at is null and tmdb is not null;
