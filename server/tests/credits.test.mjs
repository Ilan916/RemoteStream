// Casting des fiches (catalog/tmdb.js) : mis en forme depuis la réponse TMDB, sans réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCredits } from '../catalog/tmdb.js';

const person = (i, extra = {}) => ({ name: `Acteur ${i}`, character: `Rôle ${i}`, order: i, profile_path: `/p${i}.jpg`, ...extra });

test('film : 8 premiers rôles dans l’ordre, photo w185, réalisateur', () => {
  const cast = Array.from({ length: 12 }, (_, i) => person(11 - i)); // désordonné
  const out = formatCredits('movie', { credits: { cast, crew: [{ name: 'Christopher Nolan', job: 'Director' }, { name: 'X', job: 'Writer' }] } });
  assert.equal(out.cast.length, 8);
  assert.deepEqual(out.cast[0], { name: 'Acteur 0', role: 'Rôle 0', photo: 'https://image.tmdb.org/t/p/w185/p0.jpg' });
  assert.deepEqual(out.directors, ['Christopher Nolan']);
});

test('série : créateurs ; photo absente → null ; sans crédits → listes vides', () => {
  const out = formatCredits('tv', { created_by: [{ name: 'A' }, { name: 'B' }], credits: { cast: [person(0, { profile_path: null })] } });
  assert.deepEqual(out.directors, ['A', 'B']);
  assert.equal(out.cast[0].photo, null);
  assert.deepEqual(formatCredits('movie', {}), { cast: [], directors: [] });
});
