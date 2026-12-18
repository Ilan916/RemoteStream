// Règles du suivi de visionnage (extension/lib/tracker-rules.js), chargées comme dans la page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { validateTrack } from '../library/store.js';

const src = readFileSync(new URL('../../extension/lib/tracker-rules.js', import.meta.url), 'utf8');
const ctx = { URL }; // comme dans la page
vm.runInNewContext(`${src}\nthis.R = TrackerRules;`, ctx);
const R = ctx.R;
const plain = (o) => JSON.parse(JSON.stringify(o)); // objets d'un autre contexte vm

test('saison et épisode lus dans les libellés des lecteurs', () => {
  const cases = {
    'S3, ép. 1 Payback': [3, 1, 'Payback'],
    'S1:É1 Chapitre un': [1, 1, 'Chapitre un'],
    'S1 : E4': [1, 4, ''],
    'Saison 2 Épisode 3 · Le retour': [2, 3, 'Le retour'],
    'Season 10, Episode 12': [10, 12, ''],
    'E12 - To You, in 2000 Years': [null, 12, 'To You, in 2000 Years'],
  };
  for (const [text, [season, episode, rest]] of Object.entries(cases)) {
    assert.deepEqual(plain(R.parseEpisode(text)), { season, episode, rest }, text);
  }
  assert.equal(R.parseEpisode('Interstellar'), null);
  assert.equal(R.parseEpisode('Blade Runner 2049'), null);
  assert.equal(R.parseEpisode('Shrek 2'), null);
});

test('métadonnées : série reconnue, rien de deviné sinon', () => {
  assert.deepEqual(plain(R.fromParts('The Boys', 'S3, ép. 1 Payback')),
    { seriesTitle: 'The Boys', episode: 1, mediaType: 'episode', season: 3, title: 'Payback' });
  assert.deepEqual(plain(R.fromParts('One Piece', 'E1 - Romance Dawn')),
    { seriesTitle: 'One Piece', episode: 1, mediaType: 'episode', title: 'Romance Dawn' });
  // Sans marqueur d'épisode : ni film ni série affirmés
  assert.deepEqual(plain(R.fromParts('Interstellar', '')), { title: 'Interstellar' });
  assert.deepEqual(plain(R.fromParts('', '')), {});
});

test('identifiants et liens normalisés par plateforme', () => {
  assert.equal(R.pageId('netflix', 'https://www.netflix.com/watch/80057281?trackId=1'), '80057281');
  assert.equal(R.linkFor('netflix', 'https://www.netflix.com/watch/80057281?trackId=1'), 'https://www.netflix.com/watch/80057281');
  assert.equal(R.pageId('netflix', 'https://www.netflix.com/browse'), null);
  assert.equal(R.linkFor('crunchyroll', 'https://www.crunchyroll.com/fr/watch/GRDV0019R/to-you'), 'https://www.crunchyroll.com/watch/GRDV0019R');
  assert.equal(R.linkFor('disney', 'https://www.disneyplus.com/fr-fr/play/abc-123?x=1'), 'https://www.disneyplus.com/fr-fr/play/abc-123');
  assert.equal(R.linkFor('prime', 'https://www.primevideo.com/detail/0ABC123/ref=atv'), 'https://www.primevideo.com/detail/0ABC123');
  assert.equal(R.linkFor('netflix', 'http://www.netflix.com/watch/1'), undefined);
  assert.equal(R.contentId('netflix', '80057281'), 'netflix:80057281');
  // Prime : même adresse pour toute la saison, l'épisode distingue les entrées
  assert.equal(R.contentId('prime', '0ABC123', { season: 3, episode: 1 }), 'prime:0ABC123-s3e1');
  assert.equal(R.contentId('prime', '0ABC123', {}), 'prime:0ABC123');
});

test('les événements produits sont acceptés par le serveur', () => {
  const ids = [R.contentId('netflix', '80057281'), R.contentId('prime', '0ABC123', { season: 3, episode: 1 }),
    R.contentId('crunchyroll', 'GRDV0019R'), R.contentId('disney', 'abc-123')];
  for (const contentId of ids) {
    const platform = contentId.split(':')[0];
    const ev = validateTrack({ contentId, platform, kind: 'play', deviceId: 'b7c1e3a2-0000-4000-8000-000000000000', position: 31, duration: 2700 });
    assert.ok(ev, contentId);
  }
});

// Simulation : une vidéo de 45 min, échantillons toutes les 5 s
function run(steps) {
  const st = R.initial();
  const out = [];
  let now = 0;
  for (const s of steps) {
    now += 5000;
    if (!s.paused && !s.ended) st.watched += 5;
    const kind = R.decide(st, { duration: 2700, ...s, now });
    if (kind) {
      R.sent(st, kind, { ...s, now });
      out.push(kind);
    }
  }
  return out;
}
const playing = (from, n) => Array.from({ length: n }, (_, i) => ({ position: from + i * 5, paused: false }));

test('rien avant 30 s regardées (bande-annonce, clic par erreur)', () => {
  assert.deepEqual(run(playing(0, 5)), []);
  assert.deepEqual(run(playing(0, 6)), ['play']);
});

test('peu d’écritures : un point par minute de lecture', () => {
  const kinds = run(playing(0, 6 + 12 * 10)); // ~10 min
  assert.equal(kinds[0], 'play');
  const progress = kinds.filter((k) => k === 'progress').length;
  assert.ok(progress >= 8 && progress <= 11, `${progress} points de progression`);
});

test('pause, reprise et fin, sans doublons', () => {
  const steps = [...playing(0, 7), { position: 35, paused: true }, { position: 35, paused: true }, ...playing(35, 2),
    { position: 2700, ended: true, paused: true }, { position: 2700, ended: true, paused: true }];
  assert.deepEqual(run(steps), ['play', 'pause', 'play', 'ended']);
});

test('dernier point seulement si la position a bougé', () => {
  const st = R.initial();
  assert.equal(R.needsFinal(st, { position: 100 }), false); // jamais commencé
  R.sent(st, 'progress', { position: 100, now: 0 });
  assert.equal(R.needsFinal(st, { position: 100.4 }), false);
  assert.equal(R.needsFinal(st, { position: 140 }), true);
  R.sent(st, 'ended', { position: 2700, now: 0 });
  assert.equal(R.needsFinal(st, { position: 2690 }), false);
});

test('reprise : seuls les liens https vers la plateforme sont rouverts', () => {
  assert.equal(R.linkAllowed('netflix', 'https://www.netflix.com/watch/81947717'), true);
  assert.equal(R.linkAllowed('prime', 'https://www.amazon.fr/gp/video/detail/0ABC123'), true);
  assert.equal(R.linkAllowed('crunchyroll', 'https://www.crunchyroll.com/watch/GRDV0019R'), true);
  assert.equal(R.linkAllowed('netflix', 'http://www.netflix.com/watch/1'), false);
  assert.equal(R.linkAllowed('netflix', 'https://netflix.com.evil.example/watch/1'), false);
  assert.equal(R.linkAllowed('netflix', 'https://evilnetflix.com/watch/1'), false);
  assert.equal(R.linkAllowed('netflix', 'https://user@www.netflix.com/watch/1'), false);
  assert.equal(R.linkAllowed('netflix', 'https://www.disneyplus.com/play/1'), false);
  assert.equal(R.linkAllowed('netflix', 'javascript:alert(1)'), false);
  assert.equal(R.linkAllowed('inconnu', 'https://www.netflix.com/watch/1'), false);
});
