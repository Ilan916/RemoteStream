// Règles d'affichage des plateformes (features/catalog/providers.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { badgeProviders, groupByKind, onMine } from '../src/features/catalog/providers.ts';
import { QUICK_MAX, quickList, togglePin } from '../src/features/catalog/quick-rules.ts';

const supported = (s) => ['netflix', 'prime', 'disney', 'canal'].includes(s);
const p = (service, kind = 'abonnement', name = service) => ({ service, name, kind, logo: null });

test('pastilles : 3 plateformes prises en charge, les miennes en premier, le reste compté', () => {
  const list = [p('netflix'), p('prime'), p('canal'), p('disney'), p(null, 'abonnement', 'Molotov'), p('netflix', 'location')];
  const r = badgeProviders(list, ['disney'], supported);
  assert.deepEqual(r.shown, ['disney', 'netflix', 'prime']);
  assert.equal(r.more, 2); // canal + Molotov
  assert.equal(r.none, false);
  assert.equal(badgeProviders([], [], supported).none, true);
});

test('regarder sur : groupé par offre, dans l’ordre, sans doublon', () => {
  const list = [p('prime', 'location'), p('netflix'), p('netflix'), p(null, 'abonnement', 'Molotov'), p('canal', 'achat'), p('x', 'bizarre', 'X')];
  const groups = groupByKind(list, ['canal'], supported);
  assert.deepEqual(groups.map((g) => g.kind), ['abonnement', 'location', 'achat', 'autre']);
  assert.deepEqual(groups[0].items.map((x) => x.name), ['netflix', 'Molotov']);
});

test('sur mes plateformes', () => {
  assert.equal(onMine(undefined, ['netflix']), undefined);
  assert.equal(onMine(null, ['netflix']), false);
  assert.equal(onMine([p('netflix')], ['netflix']), true);
  assert.equal(onMine([p('prime')], ['netflix']), false);
});

test('accès rapide : épinglées, sinon les miennes complétées, sinon les principales', () => {
  const known = (id) => id !== 'inconnue';
  const featured = ['netflix', 'prime', 'disney', 'crunchyroll'];
  assert.deepEqual(quickList(['canal', 'inconnue', 'arte'], ['netflix'], featured, known), ['canal', 'arte']);
  assert.deepEqual(quickList([], ['netflix'], featured, known), []);
  assert.deepEqual(quickList(undefined, ['arte', 'netflix'], featured, known), ['arte', 'netflix', 'prime', 'disney']);
  assert.deepEqual(quickList(undefined, [], featured, known), featured);
});

test('épingler : 4 au plus, retirer toujours possible', () => {
  assert.deepEqual(togglePin(['a', 'b'], 'c'), ['a', 'b', 'c']);
  assert.deepEqual(togglePin(['a', 'b'], 'a'), ['b']);
  assert.equal(togglePin(['a', 'b', 'c', 'd'], 'e'), null);
  assert.equal(QUICK_MAX, 4);
});
