// Tests de la bibliothèque de visionnage : dossier temporaire, aucun accès réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, validateTrack, MAX_EVENTS, migrate, SCHEMA_VERSION } from '../library/store.js';
import { createEnricher } from '../library/enrich.js';
import { validateWatchlistItem } from '../library/routes.js';

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'library-test-'));

// Horloge contrôlée : chaque appel avance d'une seconde
function clock(start = 1_750_000_000_000) {
  let t = start;
  return () => (t += 1000);
}

function newStore(dir = tmpDir()) {
  return createStore({ dir, now: clock(), saveDelay: 60_000 });
}

const base = { platform: 'netflix', deviceId: 'mac-1' };
const ev = (fields) => ({ ...base, contentId: 'netflix:80057281', kind: 'progress', ...fields });

test('fusion : un champ absent ou nul ne remplace jamais une valeur connue', () => {
  const s = newStore();
  s.track(ev({ kind: 'play', title: 'Épisode 1', seriesTitle: 'Stranger Things', season: 1, episode: 1, link: 'https://www.netflix.com/watch/80057281', mediaType: 'episode' }));
  s.track(ev({ position: 120, duration: 3000, title: null, season: null }));
  const e = s.getEntry('netflix:80057281');
  assert.equal(e.title, 'Épisode 1');
  assert.equal(e.seriesTitle, 'Stranger Things');
  assert.equal(e.season, 1);
  assert.equal(e.episode, 1);
  assert.equal(e.link, 'https://www.netflix.com/watch/80057281');
  assert.equal(e.position, 120);
  assert.equal(e.status, 'in_progress');
  assert.equal(e.type, 'episode');
  assert.equal(e.seriesKey, 'netflix:series:stranger-things');
  // Rien d'inventé : pas d'affiche ni de TMDB sans enrichissement
  assert.equal(e.poster, null);
  assert.equal(e.tmdb, null);
  assert.equal('deviceId' in e, false, 'champs internes non exposés');
});

test('un film inconnu reste sans type plutôt que deviné', () => {
  const s = newStore();
  s.track(ev({ contentId: 'netflix:1', kind: 'play' }));
  assert.equal(s.getEntry('netflix:1').type, null);
  assert.equal(s.getEntry('netflix:1').title, null);
});

test('statut completed stable malgré des positions plus basses', () => {
  const s = newStore();
  s.track(ev({ position: 2900, duration: 3000 }));
  assert.equal(s.getEntry('netflix:80057281').status, 'completed');
  s.track(ev({ position: 1500 })); // retour en arrière, au milieu
  assert.equal(s.getEntry('netflix:80057281').status, 'completed');
  s.track(ev({ status: 'in_progress', position: 1600 }));
  assert.equal(s.getEntry('netflix:80057281').status, 'completed');
  s.track(ev({ kind: 'close' }));
  assert.equal(s.getEntry('netflix:80057281').status, 'completed');
});

test('« ended » marque le titre terminé', () => {
  const s = newStore();
  s.track(ev({ kind: 'ended' }));
  assert.equal(s.getEntry('netflix:80057281').status, 'completed');
});

test('revisionnage : retour sous 5 % d\'un titre terminé', () => {
  const s = newStore();
  s.track(ev({ position: 2950, duration: 3000 }));
  s.track(ev({ position: 100 })); // 3,3 % de 3000 (durée connue)
  assert.equal(s.getEntry('netflix:80057281').status, 'in_progress');
  s.track(ev({ position: 2990 }));
  assert.equal(s.getEntry('netflix:80057281').status, 'completed');
});

test('plafond de 1 000 événements, les plus anciens retirés', () => {
  const s = newStore();
  for (let i = 0; i < MAX_EVENTS + 50; i++) s.track(ev({ position: i, duration: 100000 }));
  const events = s.events();
  assert.equal(events.length, MAX_EVENTS);
  // Les 50 premiers (positions 0 à 49) sont partis : le plus ancien gardé est le 51e
  assert.ok(events[0].at < events[events.length - 1].at);
  assert.deepEqual(Object.keys(events[0]).sort(), ['at', 'contentId', 'kind']);
});

test('suppression logique : masquée à la lecture, gardée pour la synchronisation', () => {
  const s = newStore();
  s.track(ev({ title: 'Film', mediaType: 'movie', position: 10, duration: 100 }));
  const id = s.rawEntry('netflix:80057281').id;
  assert.equal(s.deleteEntry('netflix:80057281'), true);
  assert.equal(s.getEntry('netflix:80057281'), null);
  assert.equal(s.history().length, 0);
  assert.equal(s.library().resume.length, 0);
  const raw = s.rawEntry('netflix:80057281');
  assert.ok(raw.deletedAt > 0);
  // Confidentialité : plus de titre ni de position dans le fichier, plus d'événements
  assert.equal(raw.title, undefined);
  assert.equal(raw.position, undefined);
  assert.equal(s.events().length, 0);
  assert.equal(s.deleteEntry('netflix:80057281'), false);
  // Revu plus tard : l'entrée revient, vierge, avec le même uuid
  s.track(ev({ kind: 'play' }));
  const back = s.getEntry('netflix:80057281');
  assert.equal(back.id, id);
  assert.equal(back.title, null);
});

test('effacer l\'historique garde la watchlist', () => {
  const s = newStore();
  s.track(ev({ title: 'A' }));
  s.track(ev({ contentId: 'netflix:2', title: 'B' }));
  s.addWatchlist({ type: 'tv', id: 66732, title: 'Stranger Things', year: '2016' });
  assert.equal(s.clearHistory(), 2);
  const lib = s.library();
  assert.equal(lib.resume.length, 0);
  assert.equal(s.history().length, 0);
  assert.equal(s.events().length, 0);
  assert.equal(lib.watchlist.length, 1);
  assert.equal(lib.watchlist[0].title, 'Stranger Things');
  assert.deepEqual(lib.watchlist[0].tmdb, { type: 'tv', id: 66732 });
});

test('watchlist : ajout, retrait logique, rajout', () => {
  const s = newStore();
  s.addWatchlist({ type: 'movie', id: 603, title: 'Matrix' });
  assert.equal(s.removeWatchlist('movie', 603), true);
  assert.equal(s.library().watchlist.length, 0);
  assert.equal(s.removeWatchlist('movie', 603), false);
  s.addWatchlist({ type: 'movie', id: 603, title: 'Matrix', year: '1999' });
  assert.equal(s.library().watchlist[0].year, '1999');
});

test('écriture atomique et relecture', () => {
  const dir = tmpDir();
  const s = newStore(dir);
  s.track(ev({ title: 'Épisode 1', seriesTitle: 'Dark', season: 1, episode: 1, position: 50, duration: 3000 }));
  s.addWatchlist({ type: 'movie', id: 603, title: 'Matrix' });
  assert.equal(fs.existsSync(s.file), false, 'écriture regroupée, pas immédiate');
  s.flush();
  assert.ok(fs.existsSync(s.file));
  assert.equal(fs.existsSync(`${s.file}.tmp`), false, 'pas de fichier temporaire restant');
  const disk = JSON.parse(fs.readFileSync(s.file, 'utf8'));
  assert.equal(disk.schemaVersion, SCHEMA_VERSION);
  assert.ok(disk.trackingSince > 0);
  assert.deepEqual(disk.deviceIds, ['mac-1']);

  const again = newStore(dir);
  assert.deepEqual(again.snapshot(), s.snapshot());
  assert.equal(again.getEntry('netflix:80057281').seriesTitle, 'Dark');
});

test('fichier abîmé : mis de côté, jamais écrasé', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'library.json'), '{ pas du json');
  const s = newStore(dir);
  assert.equal(s.history().length, 0);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('library.json.corrupt-')));
});

test('migration : champs manquants complétés, version future refusée', () => {
  const d = migrate({ schemaVersion: 1, entries: {} }, 123);
  assert.deepEqual(d.events, []);
  assert.equal(d.trackingSince, 123);
  assert.throws(() => migrate({ schemaVersion: SCHEMA_VERSION + 1 }));
});

test('validation : événements invalides refusés', () => {
  const ok = ev({ kind: 'play' });
  assert.ok(validateTrack(ok));
  const bad = [
    null,
    'texte',
    [],
    { ...ok, contentId: 'Netflix:1' }, // majuscule dans la plateforme
    { ...ok, contentId: 'netflix' }, // pas d'identifiant
    { ...ok, contentId: 'netflix:' + 'x'.repeat(81) },
    { ...ok, contentId: 'netflix:a/b' },
    { ...ok, platform: 'prime' }, // ne correspond pas au contentId
    { ...ok, kind: 'seek' },
    { ...ok, deviceId: undefined },
    { ...ok, deviceId: 'a b' },
    { ...ok, title: 'x'.repeat(201) },
    { ...ok, title: 42 },
    { ...ok, seriesTitle: '' },
    { ...ok, season: -1 },
    { ...ok, episode: 1.5 },
    { ...ok, position: NaN },
    { ...ok, position: '12' },
    { ...ok, duration: 0 },
    { ...ok, status: 'done' },
    { ...ok, link: 'javascript:alert(1)' },
    { ...ok, link: 'http://www.netflix.com/watch/1' },
    { ...ok, mediaType: 'tv' },
  ];
  for (const b of bad) assert.equal(validateTrack(b), null, JSON.stringify(b));
  const s = newStore();
  for (const b of bad) assert.equal(s.track(b), null);
  assert.equal(s.history().length, 0);
  assert.equal(s.events().length, 0);
  // Horodatage dans le futur : remplacé par l'heure du serveur
  assert.equal(validateTrack({ ...ok, at: 9e15 }, 1_750_000_000_000).at, 1_750_000_000_000);
  // Watchlist
  assert.ok(validateWatchlistItem({ type: 'tv', id: 1, title: 'A', year: 2016, poster: 'https://image.tmdb.org/t/p/w185/a.jpg' }));
  assert.equal(validateWatchlistItem({ type: 'show', id: 1, title: 'A' }), null);
  assert.equal(validateWatchlistItem({ type: 'tv', id: 1, title: 'A', poster: 'https://evil.example/a.jpg' }), null);
  assert.equal(validateWatchlistItem({ type: 'tv', id: -3, title: 'A' }), null);
});

test('agrégats : reprise une ligne par série, films vus, séries', () => {
  const s = newStore();
  const ep = (n, f) => ({ ...base, contentId: `netflix:${100 + n}`, kind: 'progress', seriesTitle: 'Dark', season: 1, episode: n, duration: 3000, ...f });
  s.track(ep(1, { position: 2950 }));
  s.track(ep(2, { position: 600 }));
  s.track({ ...base, contentId: 'netflix:900', kind: 'ended', title: 'Film', mediaType: 'movie' });
  const lib = s.library();
  assert.equal(lib.resume.length, 1);
  assert.equal(lib.resume[0].episode, 2);
  assert.equal(lib.moviesWatched.length, 1);
  assert.equal(lib.seriesInProgress.length, 1);
  assert.equal(lib.seriesInProgress[0].episodesWatched, 2);
  assert.equal(lib.seriesCompleted.length, 0);
  // Historique paginé par lastWatchedAt
  const page = s.history({ limit: 2 });
  assert.equal(page.length, 2);
  assert.equal(s.history({ before: page[1].lastWatchedAt }).length, 1);
});

test('enrichissement : une seule fois par série, série terminée au dernier épisode', async () => {
  const s = newStore();
  const calls = [];
  const fakeTmdb = {
    hasKey: () => true,
    search: async (q, type) => (calls.push(['search', q, type]), [{ id: 70523, type: 'tv', title: 'Dark', poster: 'https://image.tmdb.org/p.jpg' }]),
    title: async (type, id) => (calls.push(['title', id]), { seasons: 3, poster: null }),
    seasonEpisodeCount: async (id, n) => (calls.push(['season', n]), 8),
  };
  const enricher = createEnricher(s, fakeTmdb, { now: () => 1_750_000_000_000 });
  const ep = (season, episode, f = {}) => ({ ...base, contentId: `netflix:${season}0${episode}`, kind: 'progress', seriesTitle: 'Dark', season, episode, duration: 3000, ...f });

  enricher.maybeEnrich(s.track(ep(1, 1, { position: 10 })));
  enricher.maybeEnrich(s.track(ep(1, 2, { position: 10 })));
  await enricher.idle();
  enricher.maybeEnrich(s.track(ep(1, 3, { position: 10 })));
  await enricher.idle();
  assert.equal(calls.filter((c) => c[0] === 'search').length, 1, 'une seule recherche par série');
  assert.equal(s.getEntry('netflix:101').poster, 'https://image.tmdb.org/p.jpg');
  assert.equal(s.getEntry('netflix:102').tmdb.id, 70523);
  assert.equal(s.library().seriesInProgress.length, 1);

  // Dernier épisode de la dernière saison terminé : série complète
  s.track(ep(3, 8, { position: 2990 }));
  // Le nouvel épisode reprend l'enrichissement de sa série, sans nouvel appel
  assert.equal(s.getEntry('netflix:308').poster, 'https://image.tmdb.org/p.jpg');
  assert.equal(calls.length, 3);
  const lib = s.library();
  assert.equal(lib.seriesCompleted.length, 1);
  assert.equal(lib.seriesInProgress.length, 0);
});

test('enrichissement : sans clé TMDB ou en erreur, rien ne change', async () => {
  const s = newStore();
  const noKey = { hasKey: () => false, search: () => assert.fail('pas d\'appel sans clé') };
  createEnricher(s, noKey).maybeEnrich(s.track(ev({ title: 'X', mediaType: 'movie' })));
  const failing = { hasKey: () => true, search: async () => { throw Object.assign(new Error('quota'), { code: 'quota' }); } };
  const en = createEnricher(s, failing);
  en.maybeEnrich(s.rawEntry('netflix:80057281'));
  await en.idle();
  assert.equal(s.getEntry('netflix:80057281').tmdb, null);
  assert.equal(s.getEntry('netflix:80057281').poster, null);
});

test('enrichissement : image large pour l’Accueil, cherchée une seule fois', async () => {
  const s = newStore();
  const calls = [];
  const fakeTmdb = {
    hasKey: () => true,
    search: async () => (calls.push('search'), [{ id: 157336, type: 'movie', title: 'Interstellar', poster: 'https://image.tmdb.org/p.jpg', backdrop: 'https://image.tmdb.org/b.jpg' }]),
    title: async () => assert.fail('la recherche suffit'),
  };
  const en = createEnricher(s, fakeTmdb);
  en.maybeEnrich(s.track(ev({ title: 'Interstellar', mediaType: 'movie', position: 40 })));
  await en.idle();
  assert.equal(s.getEntry('netflix:80057281').backdrop, 'https://image.tmdb.org/b.jpg');
  en.maybeEnrich(s.track(ev({ position: 100 })));
  await en.idle();
  assert.equal(calls.length, 1);

  // Film déjà identifié sans image large (entrée d'avant) : la fiche la complète, '' si elle n'en a pas
  const s2 = newStore();
  const e = s2.track(ev({ title: 'Vieux film', mediaType: 'movie' }));
  s2.setEnrichment(e.contentId, { tmdb: { type: 'movie', id: 1 }, poster: 'https://image.tmdb.org/p.jpg' });
  const en2 = createEnricher(s2, { hasKey: () => true, search: async () => assert.fail('déjà identifié'), title: async () => ({ backdrop: null }) });
  en2.maybeEnrich(s2.rawEntry(e.contentId));
  await en2.idle();
  assert.equal(s2.getEntry(e.contentId).backdrop, '');
});

test('enrichissement : série déjà identifiée sans image large, la fiche la complète', async () => {
  const s = newStore();
  const e = s.track(ev({ seriesTitle: 'Dark', season: 1, episode: 1 }));
  s.setEnrichment(e.seriesKey, { tmdb: { type: 'tv', id: 70523, lastSeason: 3, lastEpisode: 8, checkedAt: Date.now() } });
  const fake = {
    hasKey: () => true,
    search: async () => assert.fail('déjà identifiée'),
    title: async () => ({ seasons: 3, backdrop: 'https://image.tmdb.org/dark.jpg' }),
    seasonEpisodeCount: async () => 8,
  };
  const en = createEnricher(s, fake);
  en.maybeEnrich(s.rawEntry(e.contentId));
  await en.idle();
  assert.equal(s.getEntry(e.contentId).backdrop, 'https://image.tmdb.org/dark.jpg');
});

test('export pour la migration : entrées vivantes et watchlist, sans les supprimées', () => {
  const s = newStore();
  s.track(ev({ title: 'A', mediaType: 'movie', position: 10, duration: 100 }));
  s.track(ev({ contentId: 'netflix:2', title: 'B' }));
  s.deleteEntry('netflix:2');
  s.addWatchlist({ type: 'movie', id: 603, title: 'Matrix' });
  const out = s.exportAll();
  assert.equal(out.entries.length, 1);
  assert.equal(out.entries[0].contentId, 'netflix:80057281');
  assert.equal(out.entries[0].deviceId, undefined);
  assert.equal(out.watchlist.length, 1);
  assert.ok(out.trackingSince > 0);
});
