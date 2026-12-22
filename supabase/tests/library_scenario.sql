-- Scénario de vérification de la bibliothèque (library_titles) : remplissage automatique depuis le suivi,
-- revisionnage, nouvelle saison, « À voir » lancé, titre retiré puis revu, entrée non reconnue, isolation,
-- correction du titre reconnu (relink_title).
-- À exécuter sur le projet de développement (éditeur SQL ou MCP execute_sql). Tout est annulé à la fin.
-- Chaque ligne du résultat doit valoir la valeur attendue écrite après « = » dans son libellé.
begin;
insert into auth.users (id, instance_id, aud, role, email, is_anonymous, raw_user_meta_data, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lib-a@example.test', false, '{}', now(), now()),
       ('bbbbbbbb-0000-4000-8000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lib-b@example.test', false, '{}', now(), now()),
       ('dddddddd-0000-4000-8000-0000000000d3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, true, '{}', now(), now());
create temp table r (n serial, k text, v text);
grant all on r to authenticated; grant usage, select on sequence r_n_seq to authenticated;

-- Suivi de A (écrit comme le fait record_watch_events : propriétaire du compte, hors RLS)
do $$ declare a uuid := 'aaaaaaaa-0000-4000-8000-0000000000a1'; s text; begin
  -- Film commencé puis vu à 92 %
  insert into public.watch_entries (user_id, content_id, platform, type, title, position, duration, status, tmdb, poster, last_watched_at)
  values (a, 'netflix:111', 'netflix', 'movie', 'Dune', 600, 6000, 'in_progress', '{"type":"movie","id":438631}',
          'https://image.tmdb.org/t/p/w185/dune.jpg', now() - interval '2 hours');
  insert into r(k,v) values ('film commencé = watching', (select status from public.library_titles where user_id = a and tmdb_id = 438631));
  update public.watch_entries set position = 5520, last_watched_at = now() where content_id = 'netflix:111';
  select status || '/' || ask_rating into s from public.library_titles where user_id = a and tmdb_id = 438631;
  insert into r(k,v) values ('film à 92 % = watched/true', s);
  -- Revisionnage partiel : reste « Vus », pas de nouvelle question
  update public.library_titles set rating = 9, ask_rating = false where user_id = a and tmdb_id = 438631;
  update public.watch_entries set position = 100, status = 'in_progress', last_watched_at = now() + interval '1 day' where content_id = 'netflix:111';
  select status || '/' || ask_rating into s from public.library_titles where user_id = a and tmdb_id = 438631;
  insert into r(k,v) values ('revisionnage = watched/false', s);

  -- Série : épisode du milieu, puis dernier épisode sorti terminé, puis nouvelle saison
  insert into public.watch_entries (user_id, content_id, platform, type, title, series_title, season, episode, position, duration, status, tmdb, poster, last_watched_at)
  values (a, 'netflix:201', 'netflix', 'episode', 'Secrets', 'Dark', 1, 3, 100, 3000, 'in_progress',
          '{"type":"tv","id":70523,"lastSeason":2,"lastEpisode":8}', 'https://cdn.netflix.com/not-tmdb.jpg', now());
  select status || '/' || coalesce(poster, 'null') || '/' || title into s from public.library_titles where user_id = a and tmdb_id = 70523;
  insert into r(k,v) values ('série commencée = watching/null/Dark', s);
  insert into public.watch_entries (user_id, content_id, platform, type, title, series_title, season, episode, position, duration, status, tmdb, last_watched_at)
  values (a, 'netflix:202', 'netflix', 'episode', 'Fin', 'Dark', 2, 8, 2990, 3000, 'completed',
          '{"type":"tv","id":70523,"lastSeason":2,"lastEpisode":8}', now());
  select status || '/' || seen_season || '/' || ask_rating into s from public.library_titles where user_id = a and tmdb_id = 70523;
  insert into r(k,v) values ('dernier épisode = watched/2/true', s);
  insert into public.watch_entries (user_id, content_id, platform, type, title, series_title, season, episode, position, duration, status, tmdb, last_watched_at)
  values (a, 'netflix:203', 'netflix', 'episode', 'Retour', 'Dark', 3, 1, 50, 3000, 'started',
          '{"type":"tv","id":70523,"lastSeason":3,"lastEpisode":8}', now());
  insert into r(k,v) values ('nouvelle saison = watching', (select status from public.library_titles where user_id = a and tmdb_id = 70523));

  -- « À voir » puis lancé
  insert into public.library_titles (user_id, tmdb_type, tmdb_id, status, title) values (a, 'movie', 157336, 'watchlist', 'Interstellar');
  insert into public.watch_entries (user_id, content_id, platform, type, title, position, duration, status, tmdb, last_watched_at)
  values (a, 'prime:301', 'prime', 'movie', 'Interstellar', 60, 10000, 'started', '{"type":"movie","id":157336}', now());
  insert into r(k,v) values ('à voir lancé = watching', (select status from public.library_titles where user_id = a and tmdb_id = 157336));

  -- Retiré puis regardé à nouveau : revient
  update public.library_titles set deleted_at = now() where user_id = a and tmdb_id = 157336;
  update public.watch_entries set position = 200, last_watched_at = now() + interval '1 hour' where content_id = 'prime:301';
  insert into r(k,v) values ('retiré puis revu = watching/true',
    (select status || '/' || (deleted_at is null) from public.library_titles where user_id = a and tmdb_id = 157336));

  -- Entrée non reconnue par TMDB : rien dans la bibliothèque, et le suivi est bien enregistré
  insert into public.watch_entries (user_id, content_id, platform, type, title, status, tmdb, last_watched_at)
  values (a, 'netflix:999', 'netflix', 'movie', 'Inconnu', 'started', '{"unmatched":true}', now());
  insert into r(k,v) values ('non reconnue (bibliothèque 3, suivi 1) = 3/1',
    (select count(*) from public.library_titles where user_id = a) || '/' || (select count(*) from public.watch_entries where content_id = 'netflix:999'));
end $$;

set local role authenticated;
-- A voit sa bibliothèque et peut noter
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-0000000000a1","role":"authenticated","is_anonymous":false}', true);
insert into r(k,v) values ('A voit ses titres = 3', (select count(*)::text from public.library_titles));
do $$ begin
  update public.library_titles set rating = 8, liked = true, review = 'Superbe.' where tmdb_id = 70523;
  insert into r(k,v) values ('A note = 8/true', (select rating || '/' || liked from public.library_titles where tmdb_id = 70523));
  begin update public.library_titles set rating = 11 where tmdb_id = 70523; insert into r(k,v) values ('note 11 refusée = refus', 'ACCEPTE (BUG)');
  exception when others then insert into r(k,v) values ('note 11 refusée = refus', 'refus'); end;
  begin update public.library_titles set user_id = 'bbbbbbbb-0000-4000-8000-0000000000b2' where tmdb_id = 70523;
    insert into r(k,v) values ('donner à B refusé = refus', 'ACCEPTE (BUG)');
  exception when others then insert into r(k,v) values ('donner à B refusé = refus', 'refus'); end;
end $$;
-- B (autre compte) et D (identité anonyme d'appareil) ne voient rien
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-0000000000b2","role":"authenticated","is_anonymous":false}', true);
insert into r(k,v) values ('B voit = 0', (select count(*)::text from public.library_titles));
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-0000000000d3","role":"authenticated","is_anonymous":true}', true);
insert into r(k,v) values ('anonyme voit = 0', (select count(*)::text from public.library_titles));
do $$ begin
  insert into public.library_titles (user_id, tmdb_type, tmdb_id, status) values ('dddddddd-0000-4000-8000-0000000000d3', 'movie', 1, 'watchlist');
  insert into r(k,v) values ('anonyme écrit = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('anonyme écrit = refus', 'refus'); end $$;

-- Corriger le titre reconnu (relink_title) : film mal reconnu, série non reconnue, autre compte refusé
reset role;
do $$ declare a uuid := 'aaaaaaaa-0000-4000-8000-0000000000a1'; begin
  insert into public.watch_entries (user_id, content_id, platform, type, title, position, duration, status, tmdb, last_watched_at)
  values (a, 'netflix:500', 'netflix', 'movie', 'Le Mauvais', 100, 6000, 'in_progress', '{"type":"movie","id":111}', now());
  update public.library_titles set rating = 6, review = 'Bien.' where user_id = a and tmdb_id = 111;
  insert into public.watch_entries (user_id, content_id, platform, type, title, series_title, series_key, season, episode, status, tmdb, last_watched_at)
  values (a, 'netflix:601', 'netflix', 'episode', 'Un', 'Inconnue', 'netflix:series:inconnue', 1, 1, 'completed', '{"unmatched":true}', now()),
         (a, 'netflix:602', 'netflix', 'episode', 'Deux', 'Inconnue', 'netflix:series:inconnue', 1, 2, 'started', '{"unmatched":true}', now());
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-0000000000a1","role":"authenticated","is_anonymous":false}', true);
insert into r(k,v) values ('bon titre depuis la bibliothèque (1 visionnage) = 1',
  public.relink_title('{"type":"movie","id":222,"title":"Le Bon","poster":"https://image.tmdb.org/t/p/w185/bon.jpg"}', null, 'movie', 111)::text);
insert into r(k,v) values ('note et avis reportés, ancien retiré = 6/Bien./0',
  (select rating || '/' || review from public.library_titles where tmdb_id = 222) || '/' ||
  (select count(*) from public.library_titles where tmdb_id = 111 and deleted_at is null));
insert into r(k,v) values ('série trouvée depuis l''historique (2 épisodes) = 2',
  public.relink_title('{"type":"tv","id":333,"title":"Trouvée"}', 'netflix:602')::text);
insert into r(k,v) values ('série dans la bibliothèque = watching',
  (select status from public.library_titles where tmdb_id = 333));
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-0000000000b2","role":"authenticated","is_anonymous":false}', true);
do $$ begin perform public.relink_title('{"type":"movie","id":9}', 'netflix:500'); insert into r(k,v) values ('B corrige chez A = not_found', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('B corrige chez A = not_found', sqlerrm); end $$;

reset role;
select n, k, v from r order by n;
rollback;
