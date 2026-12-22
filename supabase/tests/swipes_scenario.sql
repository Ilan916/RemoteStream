-- Scénario de vérification de « Ce soir » : swipes (propriétaire seul, annulation) et analytics_events
-- (écriture seule). À exécuter sur le projet de développement ; tout est annulé à la fin.
-- Chaque ligne du résultat doit valoir la valeur attendue écrite après « = » dans son libellé.
begin;
insert into auth.users (id, instance_id, aud, role, email, is_anonymous, raw_user_meta_data, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sw-a@example.test', false, '{}', now(), now()),
       ('bbbbbbbb-0000-4000-8000-0000000000b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sw-b@example.test', false, '{}', now(), now()),
       ('dddddddd-0000-4000-8000-0000000000d3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, true, '{}', now(), now());
create temp table r (n serial, k text, v text);
grant all on r to authenticated; grant usage, select on sequence r_n_seq to authenticated;
set local role authenticated;

-- A : swipe, changement d'avis, annulation
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-0000000000a1","role":"authenticated","is_anonymous":false}', true);
insert into public.swipes (user_id, tmdb_type, tmdb_id, decision, genres) values ('aaaaaaaa-0000-4000-8000-0000000000a1', 'movie', 27205, 'like', '{28,878}');
insert into public.swipes (user_id, tmdb_type, tmdb_id, decision) values ('aaaaaaaa-0000-4000-8000-0000000000a1', 'tv', 1399, 'pass');
insert into r(k,v) values ('A voit ses swipes = 2', (select count(*)::text from public.swipes));
update public.swipes set decision = 'seen' where tmdb_id = 27205;
insert into r(k,v) values ('A change d''avis = seen', (select decision from public.swipes where tmdb_id = 27205));
delete from public.swipes where tmdb_id = 1399;
insert into r(k,v) values ('A annule = 1', (select count(*)::text from public.swipes));
do $$ begin
  insert into public.swipes (user_id, tmdb_type, tmdb_id, decision) values ('aaaaaaaa-0000-4000-8000-0000000000a1', 'movie', 1, 'adore');
  insert into r(k,v) values ('décision inconnue = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('décision inconnue = refus', 'refus'); end $$;
insert into public.analytics_events (name, props) values ('swipe', '{"decision":"like"}');
insert into r(k,v) values ('A écrit un événement = ok', 'ok');
do $$ begin
  perform 1 from public.analytics_events; insert into r(k,v) values ('A lit les événements = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('A lit les événements = refus', 'refus'); end $$;
do $$ begin
  delete from public.analytics_events; insert into r(k,v) values ('A efface les événements = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('A efface les événements = refus', 'refus'); end $$;
do $$ begin
  insert into public.analytics_events (user_id, name) values ('bbbbbbbb-0000-4000-8000-0000000000b2', 'swipe');
  insert into r(k,v) values ('A écrit au nom de B = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('A écrit au nom de B = refus', 'refus'); end $$;
do $$ begin
  insert into public.analytics_events (name) values ('DROP TABLE');
  insert into r(k,v) values ('nom invalide = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('nom invalide = refus', 'refus'); end $$;

-- B : ne voit ni ne modifie les swipes de A
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-0000000000b2","role":"authenticated","is_anonymous":false}', true);
insert into r(k,v) values ('B voit = 0', (select count(*)::text from public.swipes));
delete from public.swipes where tmdb_id = 27205;
-- Identité anonyme (extension) : ni lecture ni écriture
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-0000000000d3","role":"authenticated","is_anonymous":true}', true);
do $$ begin
  insert into public.swipes (user_id, tmdb_type, tmdb_id, decision) values ('dddddddd-0000-4000-8000-0000000000d3', 'movie', 2, 'like');
  insert into r(k,v) values ('anonyme écrit = refus', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('anonyme écrit = refus', 'refus'); end $$;

reset role;
insert into r(k,v) values ('le swipe de A a survécu à B = 1', (select count(*)::text from public.swipes where user_id = 'aaaaaaaa-0000-4000-8000-0000000000a1'));
select n, k, v from r order by n;
rollback;
