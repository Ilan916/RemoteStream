// Recherche universelle : choix du bon résultat (extension/lib/match-rules.js), chargé comme dans la page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../../extension/lib/match-rules.js', import.meta.url), 'utf8');
const ctx = {};
vm.runInNewContext(`${src}\nthis.M = MatchRules;`, ctx);
const M = ctx.M;

test('Disney+ : le titre exact gagne sur le making-of et les autres films', () => {
  const labels = [
    'Rassemblement : le making-of de Deadpool & Wolverine Disney+ Original',
    'Deadpool',
    'Deadpool & Wolverine',
    'Deadpool 2',
  ];
  assert.equal(M.best(labels, { title: 'Deadpool & Wolverine', year: 2024 }), 2);
});

test('Prime Video : badges ajoutés au titre (« NOUVELLE SAISON », « TOP DRAME »)', () => {
  const labels = [
    'Le seigneur des anneaux : la communauté de l\'anneau TOP DRAME',
    'Le Seigneur des Anneaux: Les Anneaux de Pouvoir NOUVELLE SAISON',
  ];
  assert.equal(M.best(labels, { title: 'Le Seigneur des anneaux : Les Anneaux de pouvoir' }), 1);
});

test('préfixes de plateforme ignorés (« Disney+ Original Loki », « Marvel Studios’ Loki »)', () => {
  assert.equal(M.best(['Le Grinch', 'Disney+ Original Loki'], { title: 'Loki' }), 1);
  assert.equal(M.best(['Bluey', 'Marvel Studios’ Loki'], { title: 'Loki' }), 1);
});

test('l\'année départage deux titres identiques', () => {
  assert.equal(M.best(['Dune 1984', 'Dune 2021'], { title: 'Dune', year: 2021 }), 1);
  assert.equal(M.best(['Le Roi Lion', 'Le Roi Lion'], { title: 'Le Roi Lion' }), 0);
});

test('rien de ressemblant : aucun choix automatique (le téléphone propose la liste)', () => {
  const home = ['Le Grinch', 'Star Wars: La menace fantôme', 'X-Men 2', 'Cars 3'];
  assert.equal(M.best(home, { title: 'Deadpool & Wolverine' }), -1);
  // Titre court : pas de correspondance « au milieu » (« Up » ne doit pas prendre « Wake Up »)
  assert.equal(M.best(['Wake Up Dead Man'], { title: 'Up' }), -1);
  assert.equal(M.best(['Là-haut'], { title: '' }), -1);
});
