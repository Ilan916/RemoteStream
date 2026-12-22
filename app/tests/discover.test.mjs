// « Ce soir » : poids des genres et plateforme de lancement (features/discover/weights.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { asMovieGenres, forType, genreWeights, launchProvider, topGenres } from '../src/features/discover/weights.ts';

test('genres des séries ramenés aux genres film, et inversement', () => {
  assert.deepEqual(asMovieGenres([10759, 18]), [28, 12, 18]);
  assert.deepEqual(forType([28, 12, 35, 53], 'tv'), [10759, 35, 9648]);
  assert.deepEqual(forType([28, 12], 'movie'), [28, 12]);
});

test('poids : profil, swipes et bonnes notes', () => {
  const w = genreWeights([35], [
    { decision: 'like', genres: [28, 878] },
    { decision: 'pass', genres: [27] },
    { decision: 'seen', genres: [18] },
  ], [[878]]);
  assert.equal(w.get(35), 3);
  assert.equal(w.get(878), 4);
  assert.equal(w.get(28), 2);
  assert.equal(w.get(27), -1);
  assert.equal(w.get(18), undefined);
  assert.deepEqual(topGenres(w), [878, 35, 28]);
});

test('aucun goût connu : pas de filtre de genre', () => {
  assert.deepEqual(topGenres(genreWeights([], [{ decision: 'pass', genres: [27] }])), []);
});

test('plateforme de lancement : une des miennes, prise en charge, incluse d\'abord', () => {
  const supported = (s) => s === 'netflix' || s === 'prime';
  const list = [
    { service: 'prime', kind: 'location' },
    { service: 'canal', kind: 'abonnement' },
    { service: 'netflix', kind: 'abonnement' },
  ];
  assert.equal(launchProvider(list, ['prime', 'netflix', 'canal'], supported).service, 'netflix');
  assert.equal(launchProvider(list, ['prime'], supported).service, 'prime');
  assert.equal(launchProvider(list, ['disney'], supported), null);
  assert.equal(launchProvider(undefined, ['netflix'], supported), null);
});
