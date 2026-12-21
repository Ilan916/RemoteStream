// Mise en forme de l'état de lecture (fonctions pures, testées dans tests/).
/** « Épisode — Série » ou « Titre · Détail » → [principal, secondaire] (comme la PWA). */
export function splitTitle(t?: string): [string, string] {
  if (!t) return ['', ''];
  if (t.includes(' — ')) {
    const [ep, ...series] = t.split(' — ');
    return [series.join(' — '), ep];
  }
  const [head, ...rest] = t.split(' · ');
  return [head, rest.join(' · ')];
}
export function fmtTime(sec = 0) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
