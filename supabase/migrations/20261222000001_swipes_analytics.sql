-- « Ce soir » : décisions de swipe (une par titre) et mesure d'usage.
--  • swipes : like (ça me tente) · pass (pas pour moi) · seen (déjà vu) ; servent à ne plus proposer
--    un titre et à pondérer les genres. Supprimable : « retour » annule le dernier swipe.
--  • analytics_events : événements d'usage (swipes, lancements…) ; écriture seule pour les comptes,
--    aucune lecture côté appli (analyse dans le tableau de bord Supabase).

create table public.swipes (
  user_id uuid not null references auth.users (id) on delete cascade,
  tmdb_type text not null check (tmdb_type in ('movie', 'tv')),
  tmdb_id int not null check (tmdb_id > 0),
  decision text not null check (decision in ('like', 'pass', 'seen')),
  genres int[] not null default '{}' check (cardinality(genres) <= 12),   -- genres TMDB du titre (pondération)
  created_at timestamptz not null default now(),
  primary key (user_id, tmdb_type, tmdb_id)
);
create index swipes_recent_idx on public.swipes (user_id, created_at desc);

alter table public.swipes enable row level security;
grant select, insert, update, delete on public.swipes to authenticated;
create policy swipes_select on public.swipes for select to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy swipes_insert on public.swipes for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy swipes_update on public.swipes for update to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()))
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));
create policy swipes_delete on public.swipes for delete to authenticated
  using (user_id = (select auth.uid()) and not (select private.is_anonymous()));

create table public.analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (name ~ '^[a-z][a-z_]{1,39}$'),
  props jsonb not null default '{}' check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 2048),
  created_at timestamptz not null default now()
);
create index analytics_events_name_idx on public.analytics_events (name, created_at desc);
create index analytics_events_user_idx on public.analytics_events (user_id);

alter table public.analytics_events enable row level security;
grant insert on public.analytics_events to authenticated;
create policy analytics_insert on public.analytics_events for insert to authenticated
  with check (user_id = (select auth.uid()) and not (select private.is_anonymous()));
