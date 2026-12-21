// Notes et rappels de la bibliothèque (features/library/rating.ts, reminders.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { starsText, stepRating, tapStar, toStars } from '../src/features/library/rating.ts';
import { availableReminders, pickReminders, seasonReminders } from '../src/features/library/reminders.ts';

test('étoiles affichées : pleines et demi-étoile', () => {
  assert.deepEqual(toStars(7), { full: 3, half: true });
  assert.deepEqual(toStars(10), { full: 5, half: false });
  assert.deepEqual(toStars(1), { full: 0, half: true });
  assert.deepEqual(toStars(null), { full: 0, half: false });
});

test('toucher une étoile : n, puis n − ½, puis aucune note', () => {
  assert.equal(tapStar(null, 4), 8);
  assert.equal(tapStar(8, 4), 7);
  assert.equal(tapStar(7, 4), null);
  assert.equal(tapStar(7, 2), 4); // autre étoile : remplace
  assert.equal(tapStar(2, 1), 1);
  assert.equal(tapStar(1, 1), null);
});

test('VoiceOver : par demi-étoile, entre ½ et 5', () => {
  assert.equal(stepRating(null, 1), 1);
  assert.equal(stepRating(10, 1), 10);
  assert.equal(stepRating(1, -1), null);
  assert.equal(stepRating(null, -1), null);
  assert.equal(stepRating(6, -1), 5);
});

test('note en texte selon la langue', () => {
  assert.equal(starsText(7, 'fr-FR'), '3,5');
  assert.equal(starsText(7, 'en-US'), '3.5');
  assert.equal(starsText(8, 'fr-FR'), '4');
  assert.equal(starsText(null, 'fr-FR'), '');
});

// Rappels de l'Accueil (features/library/reminders.ts)

const film = { tmdb_type: 'movie', tmdb_id: 1, title: 'Dune', poster: null };
test('rappel « À voir » : inclus dans une de mes plateformes, pas en location', () => {
  const providers = { 'movie:1': [{ service: 'prime', name: 'Prime', kind: 'location', logo: null }, { service: 'netflix', name: 'Netflix', kind: 'abonnement', logo: null }] };
  assert.deepEqual(availableReminders([film], providers, ['netflix']).map((r) => r.key), ['avail:movie:1:netflix']);
  assert.equal(availableReminders([film], providers, ['prime']).length, 0); // seulement en location
  assert.equal(availableReminders([film], providers, []).length, 0);
  assert.equal(availableReminders([film], undefined, ['netflix']).length, 0);
});

test('rappel « nouvelle saison » : plus de saisons que la dernière vue', () => {
  const dark = { tmdb_type: 'tv', tmdb_id: 7, title: 'Dark', poster: null, seen_season: 2 };
  assert.deepEqual(seasonReminders([dark], { 'tv:7': 3 }).map((r) => [r.key, r.season]), [['season:tv:7:3', 3]]);
  assert.equal(seasonReminders([dark], { 'tv:7': 2 }).length, 0);
  assert.equal(seasonReminders([{ ...dark, seen_season: null }], { 'tv:7': 3 }).length, 0);
});

test('rappels montrés : sans les masqués, trois au plus', () => {
  const r = (k) => ({ key: k });
  assert.deepEqual(pickReminders([r('a'), r('b'), r('c'), r('d')], ['b']).map((x) => x.key), ['a', 'c', 'd']);
});
