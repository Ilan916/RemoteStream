// Accès rapide de l'Accueil : règles (fonctions pures, testées par tests/catalog.test.mjs).
export const QUICK_MAX = 4;

/** Les plateformes affichées : celles épinglées (connues du catalogue), sinon les miennes, sinon les principales. */
export function quickList(pinned: string[] | undefined, mine: string[], featured: string[], known: (id: string) => boolean) {
  const ok = (l: string[]) => l.filter(known).slice(0, QUICK_MAX);
  if (pinned) return ok(pinned);
  return ok(mine).length ? ok([...mine, ...featured.filter((f) => !mine.includes(f))]) : ok(featured);
}

/** Épingler / désépingler (null : déjà 4 épinglées). */
export function togglePin(list: string[], id: string) {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return list.length >= QUICK_MAX ? null : [...list, id];
}
