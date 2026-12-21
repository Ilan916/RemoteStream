// Tests des fonctions pures de l'appli (sans React ni Supabase) : `npm test`.
// Node lit directement les fichiers .ts (types retirés à la volée).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { codeFromScan, formatCode, normCode } from '../src/features/devices/code.ts';
import { fmtTime, splitTitle } from '../src/features/remote/format.ts';
import { ago } from '../src/lib/time.ts';

test("code d'appairage : saisie mise en forme", () => {
  assert.equal(normCode(' ab-cd 12 34 '), 'ABCD1234');
  assert.equal(formatCode('abcd'), 'ABCD');
  assert.equal(formatCode('abcd1'), 'ABCD-1');
  assert.equal(formatCode('abcd12345678'), 'ABCD-1234');
});

test('code lu dans un QR : PWA, lien de l’appli ou code seul', () => {
  assert.equal(codeFromScan('http://192.168.1.10:8787/#pair=ABCD-1234'), 'ABCD1234');
  assert.equal(codeFromScan('playremo://pair?code=9SJ5284C'), '9SJ5284C');
  assert.equal(codeFromScan('exp://127.0.0.1:8081/--/pair?code=abcd2345'), 'ABCD2345');
  assert.equal(codeFromScan('  wxyz-2345 '), 'WXYZ2345');
  assert.equal(codeFromScan('https://example.com'), null);
  assert.equal(codeFromScan('ABC'), null);
});

test('titre : « Épisode — Série » et « Titre · Détail »', () => {
  assert.deepEqual(splitTitle('Chapitre 3 — Stranger Things'), ['Stranger Things', 'Chapitre 3']);
  assert.deepEqual(splitTitle('Dune · 2021'), ['Dune', '2021']);
  assert.deepEqual(splitTitle('Inception'), ['Inception', '']);
  assert.deepEqual(splitTitle(undefined), ['', '']);
});

test('durée affichée', () => {
  assert.equal(fmtTime(0), '0:00');
  assert.equal(fmtTime(65.9), '1:05');
  assert.equal(fmtTime(3125), '52:05');
  assert.equal(fmtTime(3725), '1:02:05');
  assert.equal(fmtTime(-4), '0:00');
});

test('temps relatif', () => {
  const t = (k, p = {}) => `${k}${p.n ?? p.date ?? ''}`;
  const now = Date.parse('2026-12-21T12:00:00Z');
  const at = (min) => new Date(now - min * 60000).toISOString();
  assert.equal(ago(at(0.5), 'fr-FR', t, now), 'time.justNow');
  assert.equal(ago(at(5), 'fr-FR', t, now), 'time.minutes5');
  assert.equal(ago(at(180), 'fr-FR', t, now), 'time.hours3');
  assert.equal(ago(at(2 * 1440), 'fr-FR', t, now), 'time.days2');
  assert.match(ago(at(30 * 1440), 'fr-FR', t, now), /^time\.date/);
});
