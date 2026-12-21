// Notes de la bibliothèque (features/library/rating.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { starsText, stepRating, tapStar, toStars } from '../src/features/library/rating.ts';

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
