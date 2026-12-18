// Dictionnaires de la PWA (pwa/i18n) et de l'extension (_locales) : mêmes clés partout,
// mêmes variables, et toute clé utilisée dans le code ou le HTML existe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const index = JSON.parse(read('pwa/i18n/index.json'));
const dicts = Object.fromEntries(index.languages.map((l) => [l.code, JSON.parse(read(`pwa/i18n/${l.code}.json`))]));

function flatten(d, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(d)) {
    if (v && typeof v === 'object') flatten(v, `${prefix}${k}.`, out);
    else out[prefix + k] = v;
  }
  return out;
}
const flat = Object.fromEntries(Object.entries(dicts).map(([code, d]) => [code, flatten(d)]));
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const has = (key) => key in flat[index.default] || Object.keys(flat[index.default]).some((k) => k.startsWith(`${key}.`));

test('chaque langue déclarée a les mêmes clés que la langue par défaut', () => {
  const ref = Object.keys(flat[index.default]).sort();
  for (const code of Object.keys(dicts)) assert.deepEqual(Object.keys(flat[code]).sort(), ref, `clés de ${code}.json`);
});

test('les variables {param} sont les mêmes dans chaque langue', () => {
  for (const [key, text] of Object.entries(flat[index.default])) {
    for (const code of Object.keys(dicts)) assert.deepEqual(vars(flat[code][key]), vars(text), `${code}:${key}`);
  }
});

test('aucun texte vide', () => {
  for (const code of Object.keys(dicts)) {
    for (const [key, text] of Object.entries(flat[code])) assert.ok(String(text).trim(), `${code}:${key}`);
  }
});

test('les clés du HTML existent', () => {
  const html = read('pwa/index.html');
  const keys = [...html.matchAll(/data-i18n(?:-html|-aria|-placeholder)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 100);
  for (const k of keys) assert.ok(k in flat[index.default], `index.html : ${k}`);
});

test('les clés écrites en dur dans app.js existent', () => {
  const js = read('pwa/app.js');
  const keys = [...js.matchAll(/\b(?:I18n\.)?tn?\('([a-zA-Z_]+\.[a-zA-Z_.]+)'/g)].map((m) => m[1]);
  assert.ok(keys.length > 50);
  for (const k of keys) assert.ok(has(k), `app.js : ${k}`);
});

test('les codes envoyés par l’extension ont une traduction', () => {
  const src = read('extension/background.js') + read('extension/content.js');
  const codes = [...src.matchAll(/(?:code|error): '([a-z_]+)'/g)].map((m) => m[1]);
  assert.ok(codes.length > 5);
  for (const c of codes) assert.ok(`errors.ext.${c}` in flat[index.default], `errors.ext.${c}`);
});

test('plus de texte français en dur dans app.js (hors commentaires)', () => {
  const lines = read('pwa/app.js').split('\n')
    .map((l) => l.replace(/\/\/.*$/, ''))
    .filter((l) => /['`][^'`]*[À-ÿ’][^'`]*['`]/.test(l) && !/^\s*\*/.test(l));
  assert.deepEqual(lines, []);
});

test('popup de l’extension : mêmes clés en français et en anglais', () => {
  const fr = JSON.parse(read('extension/_locales/fr/messages.json'));
  const en = JSON.parse(read('extension/_locales/en/messages.json'));
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const used = [...read('extension/popup.html').matchAll(/data-i18n(?:-html|-alt)?="([^"]+)"/g)].map((m) => m[1]);
  for (const k of used) assert.ok(k in fr, `popup : ${k}`);
});
