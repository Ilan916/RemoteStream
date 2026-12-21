-- Cache du catalogue TMDB pour l'Edge Function « catalog » (recherche, plateformes, fiches).
-- Lu et écrit uniquement par la fonction (clé de service) : RLS activé sans aucune règle,
-- et aucun droit pour les rôles clients.
create table public.catalog_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);

alter table public.catalog_cache enable row level security;
revoke all on table public.catalog_cache from anon, authenticated;

-- Purge des entrées expirées (faite de temps en temps par la fonction)
create index catalog_cache_expires_at_idx on public.catalog_cache (expires_at);
