// Affiches, images larges et fiche TMDB des contenus du compte qui n'en ont pas encore.
// Même logique que server/library/enrich.js : une recherche par série ou film, titre identique
// d'abord ; pour une série, dernière saison et nombre d'épisodes (série « terminée »).
// Appelée par le téléphone (session du compte) ; écrit avec la clé de service, uniquement sur les
// lignes de l'appelant. Clé TMDB : secret TMDB_API_KEY du projet, jamais côté client.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const URL_ = Deno.env.get('SUPABASE_URL')!;
const key = (name: string, legacy: string) => {
  try {
    return JSON.parse(Deno.env.get(name) ?? '{}').default ?? Deno.env.get(legacy);
  } catch {
    return Deno.env.get(legacy);
  }
};
const PUBLISHABLE = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const SECRET = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const TMDB_KEY = (Deno.env.get('TMDB_API_KEY') ?? '').trim();
const IMG = 'https://image.tmdb.org/t/p/';
const GROUPS_PER_CALL = 8;

async function tmdb(path: string, params: Record<string, string> = {}) {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: 'application/json' };
  if (TMDB_KEY.startsWith('eyJ')) headers.authorization = `Bearer ${TMDB_KEY}`;
  else url.searchParams.set('api_key', TMDB_KEY);
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`tmdb ${res.status}`);
  return res.json();
}
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const image = (p: string | null, size: string) => (p ? `${IMG}${size}${p}` : null);

type Row = { id: string; content_id: string; series_key: string | null; series_title: string | null; title: string | null; type: string | null };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  const authorization = req.headers.get('Authorization');
  if (!authorization) return reply(401, { error: 'unauthorized' });
  if (!TMDB_KEY) return reply(503, { error: 'no_key' });

  const asCaller = createClient(URL_, PUBLISHABLE, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user || user.is_anonymous) return reply(401, { error: 'unauthorized' });

  const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });
  const { data: rows, error } = await admin.from('watch_entries')
    .select('id, content_id, series_key, series_title, title, type')
    .eq('user_id', user.id).is('deleted_at', null).is('tmdb', null)
    .or('title.not.is.null,series_title.not.is.null').limit(200);
  if (error) return reply(500, { error: 'internal' });

  // Un appel TMDB par série ou film (groupe), quelques groupes par appel
  const groups = new Map<string, Row[]>();
  for (const r of rows as Row[]) {
    const k = r.series_key || r.content_id;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  let updated = 0;
  for (const [, g] of [...groups].slice(0, GROUPS_PER_CALL)) {
    const first = g[0];
    const series = !!first.series_key;
    const query = (series ? first.series_title : first.title) ?? '';
    const kind = series ? 'tv' : first.type === 'movie' ? 'movie' : 'multi';
    let patch: Record<string, unknown>;
    try {
      const found = await tmdb(`/search/${kind}`, { query, language: 'fr-FR', include_adult: 'false' });
      const usable = (found.results ?? [])
        .map((r: any) => ({ ...r, kind: kind === 'multi' ? r.media_type : kind }))
        .filter((r: any) => r.kind === 'movie' || r.kind === 'tv');
      const hit = usable.find((r: any) => norm(r.title || r.name || '') === norm(query)) || usable[0];
      if (!hit) {
        patch = { tmdb: { unmatched: true, checkedAt: Date.now() } }; // pas retenté à chaque ouverture
      } else {
        const ref: Record<string, unknown> = { type: hit.kind, id: hit.id };
        if (hit.kind === 'tv') {
          const details = await tmdb(`/tv/${hit.id}`, { language: 'fr-FR' });
          const lastSeason = details.number_of_seasons || null;
          const season = lastSeason ? await tmdb(`/tv/${hit.id}/season/${lastSeason}`) : null;
          Object.assign(ref, { lastSeason, lastEpisode: season ? (season.episodes ?? []).length || null : null, checkedAt: Date.now() });
        }
        patch = { tmdb: ref, poster: image(hit.poster_path, 'w185'), backdrop: image(hit.backdrop_path, 'w780') };
      }
    } catch {
      continue; // TMDB indisponible : on réessaiera plus tard
    }
    const { error: upErr } = await admin.from('watch_entries').update(patch)
      .eq('user_id', user.id).in('id', g.map((r) => r.id));
    if (!upErr) updated += g.length;
  }
  return reply(200, { updated, remaining: Math.max(0, groups.size - GROUPS_PER_CALL) });
});
