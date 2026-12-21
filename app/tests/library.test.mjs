// Libellés de la bibliothèque (features/library/format.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { episodeLong, episodeShort, mainTitle, progressOf, remaining } from '../src/features/library/format.ts';

const t = (k, p = {}) => `${k}${Object.values(p).join('|')}`;
const base = { title: null, seriesTitle: null, season: null, episode: null, position: null, duration: null, type: null };

test('titre principal : série, sinon titre, sinon « sans titre »', () => {
  assert.equal(mainTitle({ ...base, seriesTitle: 'Dark', title: 'Épisode 1' }, t), 'Dark');
  assert.equal(mainTitle({ ...base, title: 'Dune' }, t), 'Dune');
  assert.equal(mainTitle(base, t), 'common.untitled');
});

test('épisode court et long', () => {
  assert.equal(episodeShort({ ...base, season: 2, episode: 4 }, t), 'home.seasonEpisode2|4');
  assert.equal(episodeShort({ ...base, episode: 7 }, t), 'home.episodeOnly7');
  assert.equal(episodeShort({ ...base, type: 'movie' }, t), '');
  assert.equal(episodeLong({ ...base, type: 'movie' }, t), 'common.movie');
  assert.equal(episodeLong({ ...base, season: 1, episode: 3 }, t), 'home.seasonEpisodeLong1|3');
});

test('avancement et temps restant', () => {
  assert.equal(progressOf({ ...base, position: 30, duration: 120 }), 0.25);
  assert.equal(progressOf({ ...base, position: 300, duration: 120 }), 1);
  assert.equal(progressOf({ ...base, position: 30 }), 0);
  assert.equal(remaining({ ...base, position: 0, duration: 3000 }, t), 'home.remainingMin50');
  assert.equal(remaining({ ...base, position: 3000, duration: 3030 }, t), 'home.remainingMinOne1');
  assert.equal(remaining({ ...base, position: 0, duration: 5400 }, t), 'home.remainingHours1|30');
  assert.equal(remaining({ ...base, position: 10 }, t), null);
});
