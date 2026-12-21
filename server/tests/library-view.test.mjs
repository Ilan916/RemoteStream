// La vue de la PWA en mode compte (pwa/library-view.js) donne le même Accueil que le serveur local
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createStore } from '../library/store.js';

const ctx = {};
vm.runInNewContext(`${fs.readFileSync(new URL('../../pwa/library-view.js', import.meta.url), 'utf8')}\nthis.V = LibraryView;`, ctx);
const V = ctx.V;
const plain = (o) => JSON.parse(JSON.stringify(o));

// Entrée du serveur local → ligne de la base (comme après synchronisation)
const toRow = (e) => ({
  id: e.id, content_id: e.contentId, platform: e.platform, type: e.type, title: e.title, series_title: e.seriesTitle,
  series_key: e.seriesKey, season: e.season, episode: e.episode, position: e.position === null ? null : String(e.position),
  duration: e.duration === null ? null : String(e.duration), status: e.status, link: e.link, tmdb: e.tmdb, poster: e.poster,
  backdrop: e.backdrop, last_watched_at: new Date(e.lastWatchedAt).toISOString(),
});

test('même Accueil en local et en mode compte', () => {
  let t = 1_750_000_000_000;
  const s = createStore({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'lv-')), now: () => (t += 1000), saveDelay: 60_000 });
  const ev = (f) => s.track({ platform: 'netflix', deviceId: 'mac', kind: 'progress', ...f });
  ev({ contentId: 'netflix:1', seriesTitle: 'Dark', season: 1, episode: 1, position: 2900, duration: 3000 });
  ev({ contentId: 'netflix:2', seriesTitle: 'Dark', season: 1, episode: 2, position: 600, duration: 3000 });
  ev({ contentId: 'netflix:3', title: 'Interstellar', mediaType: 'movie', position: 9000, duration: 9500 });
  ev({ contentId: 'netflix:4', title: 'Dune', mediaType: 'movie', position: 100, duration: 9000 });
  ev({ contentId: 'netflix:5', seriesTitle: 'Arcane', season: 2, episode: 9, position: 2400, duration: 2500 });
  s.setEnrichment('netflix:series:arcane', { tmdb: { type: 'tv', id: 94605, lastSeason: 2, lastEpisode: 9 } });

  const local = s.library();
  const rows = s.history({ limit: 100 }).map((e) => ({ ...e, seriesKey: s.rawEntry(e.contentId).seriesKey }));
  const cloud = V.build(rows.map(toRow).map(V.fromRow), local.trackingSince);

  const ids = (l) => l.map((e) => e.contentId);
  assert.deepEqual(plain(ids(cloud.resume)), ids(local.resume));
  assert.deepEqual(plain(cloud.seriesInProgress.map((x) => x.seriesKey)), local.seriesInProgress.map((x) => x.seriesKey));
  assert.deepEqual(plain(cloud.seriesCompleted.map((x) => x.seriesKey)), local.seriesCompleted.map((x) => x.seriesKey));
  assert.deepEqual(plain(ids(cloud.moviesWatched)), ids(local.moviesWatched));
  assert.equal(typeof cloud.resume[0].position, 'number'); // numeric de la base → nombre
});
