-- Efficacité du cache du catalogue : par jour et par type de requête (search, title, providers,
-- discover), combien de réponses viennent du cache (hits) et combien ont demandé TMDB (misses).
-- Écrit uniquement par la fonction « catalog » (clé de service) ; lu dans le tableau de bord Supabase.

create table public.catalog_cache_stats (
  day date not null default current_date,
  kind text not null check (kind ~ '^[a-z]{1,20}$'),
  hits int not null default 0 check (hits >= 0),
  misses int not null default 0 check (misses >= 0),
  primary key (day, kind)
);

alter table public.catalog_cache_stats enable row level security;
revoke all on table public.catalog_cache_stats from anon, authenticated;

-- Incrément atomique (plusieurs instances de la fonction peuvent compter en même temps)
create function public.catalog_cache_bump(p_kind text, p_hit boolean)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.catalog_cache_stats as s (day, kind, hits, misses)
  values (current_date, p_kind, case when p_hit then 1 else 0 end, case when p_hit then 0 else 1 end)
  on conflict (day, kind) do update
    set hits = s.hits + excluded.hits, misses = s.misses + excluded.misses;
$$;

revoke execute on function public.catalog_cache_bump(text, boolean) from public, anon, authenticated;
grant execute on function public.catalog_cache_bump(text, boolean) to service_role;
