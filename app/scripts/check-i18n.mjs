// Vérifie que chaque clé t('…') utilisée dans app/src existe en français et en anglais,
// et que les deux dictionnaires ont les mêmes clés. Usage : npm run check:i18n
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../src/', import.meta.url).pathname;
const dict = (l) => JSON.parse(readFileSync(join(root, 'i18n', `${l}.json`), 'utf8'));
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const has = (o, key) => key.split('.').reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o) !== undefined;
const fr = dict('fr');
const en = dict('en');
const files = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});

const problems = [];
for (const f of files(root)) {
  for (const [, key] of readFileSync(f, 'utf8').matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
    for (const [l, d] of [['fr', fr], ['en', en]]) if (!has(d, key)) problems.push(`${l} : ${key} (${f.replace(root, '')})`);
  }
}
const a = new Set(flat(fr));
const b = new Set(flat(en));
for (const k of a) if (!b.has(k)) problems.push(`manque en anglais : ${k}`);
for (const k of b) if (!a.has(k)) problems.push(`manque en français : ${k}`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('i18n OK');
