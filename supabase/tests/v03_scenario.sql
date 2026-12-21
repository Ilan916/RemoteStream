-- Scénario de vérification V0.3 (comptes, appareils, contrôle exclusif, isolation, suivi, révocation).
-- À exécuter sur le projet de développement (éditeur SQL ou MCP execute_sql). Tout est annulé à la fin.
-- Chaque ligne du résultat doit valoir « true », un code d'erreur attendu, ou le nombre indiqué en commentaire.
-- Attendus pour les droits : téléphone principal true, ordinateur refusé device_not_found, limite d'écrans
-- too_many_screens, abonnement inactif no_access (appairage) mais compte utilisable true.
begin;
insert into auth.users (id, instance_id, aud, role, email, is_anonymous, raw_user_meta_data, created_at, updated_at)
values ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-a@example.test', false, '{"full_name":"Test A"}', now(), now()),
       ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-b@example.test', false, '{}', now(), now()),
       ('dddddddd-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, true, '{}', now(), now());
create temp table r (n serial, k text, v text);
grant all on r to authenticated; grant usage, select on sequence r_n_seq to authenticated;
create temp table ctx (k text primary key, v text); grant all on ctx to authenticated;
set local role authenticated;

-- D (extension, identité anonyme) crée un code
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":true}', true);
insert into ctx select 'code', code from public.create_pairing_code('browser_extension', 'Chrome', array['navigate','playback']);

-- B : faux code refusé (attendu : invalid_code)
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}', true);
do $$ begin perform public.claim_pairing_code('ZZZZZZZZ'); insert into r(k,v) values ('B faux code','ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('B faux code', sqlerrm); end $$;

-- A : appairage, deux télécommandes, prise de contrôle successive
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}', true);
do $$ declare t uuid; c1 uuid; c2 uuid; tok1 text; tok2 text; e1 bigint; e2 bigint; begin
  t := public.claim_pairing_code(lower((select v from ctx where k = 'code')), 'Mac salon');
  insert into ctx values ('t', t::text);
  c1 := public.register_controller(null, 'pwa', 'iPhone 1'); c2 := public.register_controller(null, 'pwa', 'iPhone 2');
  insert into ctx values ('c1', c1::text), ('c2', c2::text);
  insert into r(k,v) values ('A reconnu même téléphone', (public.register_controller(c1, 'pwa', 'x') = c1)::text);
  select token, epoch into tok1, e1 from public.take_control(t, c1);
  select token, epoch into tok2, e2 from public.take_control(t, c2);
  insert into ctx values ('tok1', tok1), ('tok2', tok2);
  insert into r(k,v) values ('epoch augmente', (e2 = e1 + 1)::text);
  insert into r(k,v) values ('A voit ses appareils (3)', (select count(*)::text from public.devices));
  insert into r(k,v) values ('A canal autorisé', private.can_use_device_topic('device:' || t)::text);
  begin perform public.claim_pairing_code((select v from ctx where k = 'code')); insert into r(k,v) values ('code réutilisé', 'ACCEPTE (BUG)');
  exception when others then insert into r(k,v) values ('code réutilisé', sqlerrm); end;
end $$;

-- B : isolation (attendu : 0, 0, false, device_not_found)
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}', true);
do $$ declare t uuid := (select v::uuid from ctx where k='t'); begin
  insert into r(k,v) values ('B voit appareils de A (0)', (select count(*)::text from public.devices));
  insert into r(k,v) values ('B voit bail de A (0)', (select count(*)::text from public.control_leases));
  insert into r(k,v) values ('B canal de A', private.can_use_device_topic('device:' || t)::text);
  begin perform public.take_control(t, (select v::uuid from ctx where k='c1')); insert into r(k,v) values ('B prend le contrôle', 'ACCEPTE (BUG)');
  exception when others then insert into r(k,v) values ('B prend le contrôle', sqlerrm); end;
end $$;

-- D : seul le jeton de la dernière télécommande est valide ; suivi sans doublon ni recul
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":true}', true);
do $$ declare t uuid := (select v::uuid from ctx where k='t'); h text; n int; begin
  select token_hash into h from public.control_leases where target_device_id = t;
  insert into r(k,v) values ('jeton télécommande 2 valide', (h = encode(extensions.digest((select v from ctx where k='tok2'), 'sha256'), 'hex'))::text);
  insert into r(k,v) values ('jeton télécommande 1 refusé', (h <> encode(extensions.digest((select v from ctx where k='tok1'), 'sha256'), 'hex'))::text);
  n := public.record_watch_events('[{"contentId":"netflix:81947717","platform":"netflix","kind":"play","seriesTitle":"Dark","season":2,"episode":4,"position":600,"duration":3000,"at":1797700000000},
                                     {"contentId":"netflix:81947717","platform":"netflix","kind":"progress","position":900,"at":1797700060000}]');
  insert into r(k,v) values ('D enregistre (2)', n::text);
  n := public.record_watch_events('[{"contentId":"netflix:81947717","platform":"netflix","kind":"progress","position":900,"at":1797700060000}]');
  insert into r(k,v) values ('doublon ignoré', (n = 0)::text);
  perform public.record_watch_events('[{"contentId":"netflix:81947717","platform":"netflix","kind":"progress","position":100,"at":1797699000000}]');
  insert into r(k,v) values ('D ne lit pas la bibliothèque (0)', (select count(*)::text from public.watch_entries));
end $$;

-- A : progression intacte (pos=900), puis révocation de l'extension
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}', true);
do $$ declare w public.watch_entries; begin
  select * into w from public.watch_entries;
  insert into r(k,v) values ('progression non reculée', (w.position = 900 and w.status = 'in_progress')::text);
  perform public.revoke_device((select v::uuid from ctx where k='t'));
end $$;

-- D révoqué (attendu : false, account_required)
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated","is_anonymous":true}', true);
do $$ begin
  insert into r(k,v) values ('D révoqué : canal', private.can_use_device_topic('device:' || (select v from ctx where k='t'))::text);
  begin perform public.record_watch_events('[]'); insert into r(k,v) values ('D révoqué : suivi', 'ACCEPTE (BUG)');
  exception when others then insert into r(k,v) values ('D révoqué : suivi', sqlerrm); end;
end $$;

-- Droits d'accès : téléphone principal, limite d'écrans, abonnement inactif
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}', true);
do $$ declare c1 uuid := (select v::uuid from ctx where k='c1'); begin
  perform public.set_primary_controller(c1);
  insert into r(k,v) values ('téléphone principal', ((select primary_controller_device_id from public.entitlements) = c1)::text);
  begin perform public.set_primary_controller((select v::uuid from ctx where k='t')); insert into r(k,v) values ('ordinateur refusé comme principal', 'ACCEPTE (BUG)');
  exception when others then insert into r(k,v) values ('ordinateur refusé comme principal', sqlerrm); end;
end $$;
reset role;
update public.entitlements set max_screens = 0 where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
insert into auth.users (id, instance_id, aud, role, is_anonymous, created_at, updated_at)
values ('dddddddd-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true, now(), now());
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated","is_anonymous":true}', true);
insert into ctx select 'code2', code from public.create_pairing_code('browser_extension', 'Chrome 2', array['navigate']);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}', true);
do $$ begin perform public.claim_pairing_code((select v from ctx where k='code2')); insert into r(k,v) values ('limite d''écrans', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('limite d''écrans', sqlerrm); end $$;
reset role;
update public.entitlements set status = 'expired', max_screens = 5 where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}', true);
do $$ begin perform public.claim_pairing_code((select v from ctx where k='code2')); insert into r(k,v) values ('abonnement inactif : appairage', 'ACCEPTE (BUG)');
exception when others then insert into r(k,v) values ('abonnement inactif : appairage', sqlerrm); end $$;
do $$ begin perform public.register_controller(null, 'pwa', 'iPhone 3'); insert into r(k,v) values ('abonnement inactif : compte toujours utilisable', 'true');
exception when others then insert into r(k,v) values ('abonnement inactif : compte toujours utilisable', sqlerrm); end $$;
-- Profil : B ne peut ni lire ni modifier celui de A (attendu : 0 et 0)
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}', true);
do $$ declare n int; begin
  insert into r(k,v) values ('B lit le profil de A (0)', (select count(*)::text from public.profiles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'));
  update public.profiles set display_name = 'pirate' where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  insert into r(k,v) values ('B modifie le profil de A (0)', n::text);
end $$;

select k, v from r order by n;
rollback;
