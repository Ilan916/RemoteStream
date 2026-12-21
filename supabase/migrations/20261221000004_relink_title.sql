-- Corriger le titre reconnu : « Trouver le titre » (visionnage non reconnu, depuis l'historique) et
-- « Ce n'est pas le bon titre » (fiche de la bibliothèque). Les visionnages concernés (toute la série
-- pour un épisode) sont rattachés au titre choisi ; le déclencheur met la bibliothèque à jour ; la note,
-- le coup de cœur et l'avis passent de l'ancien titre au nouveau, puis l'ancien disparaît.
-- p_to : { type: 'movie'|'tv', id, title?, year?, poster?, backdrop? } (images TMDB seulement).
create function public.relink_title(p_to jsonb, p_content_id text default null, p_from_type text default null, p_from_id int default null)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_type text := p_to ->> 'type';
  v_id int;
  v_title text := nullif(left(p_to ->> 'title', 200), '');
  v_year text := case when p_to ->> 'year' ~ '^\d{4}$' then p_to ->> 'year' end;
  v_poster text := case when p_to ->> 'poster' like 'https://image.tmdb.org/%' then p_to ->> 'poster' end;
  v_backdrop text := case when p_to ->> 'backdrop' like 'https://image.tmdb.org/%' then p_to ->> 'backdrop' end;
  v_series text;
  v_n int := 0;
  e public.watch_entries;
  v_old public.library_titles;
begin
  if v_uid is null or private.is_anonymous() then raise exception 'account_required'; end if;
  if coalesce(v_type, '') not in ('movie', 'tv') or coalesce(jsonb_typeof(p_to -> 'id'), '') <> 'number' then raise exception 'bad_request'; end if;
  v_id := (p_to ->> 'id')::int;
  if v_id <= 0 or (p_content_id is null and (p_from_type is null or p_from_id is null)) then raise exception 'bad_request'; end if;

  -- Depuis l'historique : le visionnage choisi (et sa série) ; son titre actuel, s'il en a un
  if p_content_id is not null then
    select * into e from public.watch_entries where user_id = v_uid and content_id = p_content_id and deleted_at is null;
    if not found then raise exception 'not_found'; end if;
    v_series := e.series_key;
    if e.tmdb ->> 'type' in ('movie', 'tv') and jsonb_typeof(e.tmdb -> 'id') = 'number' then
      p_from_type := e.tmdb ->> 'type';
      p_from_id := (e.tmdb ->> 'id')::int;
    end if;
  end if;
  if p_from_type = v_type and p_from_id = v_id then return 0; end if;

  if p_from_type is not null then
    select * into v_old from public.library_titles
      where user_id = v_uid and tmdb_type = p_from_type and tmdb_id = p_from_id and deleted_at is null;
  end if;

  -- 1) Le bon titre, avec ce que l'utilisateur avait mis sur l'ancien (sans écraser ce qu'il a déjà)
  insert into public.library_titles as l (user_id, tmdb_type, tmdb_id, status, title, year, poster, backdrop, last_watched_at, rating, liked, review)
  values (v_uid, v_type, v_id, coalesce(v_old.status, 'watching'), v_title, v_year, v_poster, v_backdrop,
          v_old.last_watched_at, v_old.rating, coalesce(v_old.liked, false), v_old.review)
  on conflict (user_id, tmdb_type, tmdb_id) do update set
    deleted_at = null,
    rating = coalesce(l.rating, excluded.rating), liked = l.liked or excluded.liked, review = coalesce(l.review, excluded.review),
    title = coalesce(excluded.title, l.title), year = coalesce(excluded.year, l.year),
    poster = coalesce(excluded.poster, l.poster), backdrop = coalesce(excluded.backdrop, l.backdrop),
    last_watched_at = greatest(l.last_watched_at, excluded.last_watched_at), updated_at = now();

  -- 2) Les visionnages rattachés au bon titre (le déclencheur recalcule la liste et la date)
  update public.watch_entries set tmdb = jsonb_build_object('type', v_type, 'id', v_id, 'manual', true),
      poster = coalesce(v_poster, poster), backdrop = coalesce(v_backdrop, backdrop), updated_at = now()
  where user_id = v_uid and deleted_at is null and (
    (p_content_id is not null and (content_id = p_content_id or (v_series is not null and series_key = v_series)))
    or (p_content_id is null and tmdb ->> 'type' = p_from_type and tmdb ->> 'id' = p_from_id::text));
  get diagnostics v_n = row_count;

  -- 3) L'ancien titre disparaît de la bibliothèque (ses visionnages sont partis)
  if v_old.id is not null then
    update public.library_titles set deleted_at = now(), rating = null, liked = false, review = null, ask_rating = false, updated_at = now()
    where id = v_old.id;
  end if;
  return v_n;
end $$;

revoke execute on function public.relink_title(jsonb, text, text, int) from public, anon;
grant execute on function public.relink_title(jsonb, text, text, int) to authenticated;
