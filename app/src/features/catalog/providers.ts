// Plateformes d'un titre (fonctions pures, testées dans tests/) : mêmes règles que la PWA.
// « mine » : plateformes de l'utilisateur ; « supported » : service pris en charge par playremo.
export type Provider = { service: string | null; name: string; kind: string; logo: string | null };

export const KINDS = ['abonnement', 'gratuit', 'abonnement_supplementaire', 'location', 'achat'];

const rank = (p: Provider, mine: string[], supported: (s: string | null) => boolean) =>
  (p.service && mine.includes(p.service) ? 0 : supported(p.service) ? 1 : 2);

/** Pastilles d'un résultat : jusqu'à 3 plateformes prises en charge (les miennes d'abord) et le reste. */
export function badgeProviders(list: Provider[], mine: string[], supported: (s: string | null) => boolean) {
  const seen = new Set<string>();
  const all = list.filter((p) => {
    const k = p.service || p.name;
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const shown = all.filter((p) => supported(p.service)).sort((a, b) => rank(a, mine, supported) - rank(b, mine, supported)).slice(0, 3);
  return { shown: shown.map((p) => p.service as string), more: all.length - shown.length, none: all.length === 0 };
}

/** « Regarder sur » : groupes par type d'offre (inclus, gratuit, option, location, achat, autres). */
export function groupByKind(list: Provider[], mine: string[], supported: (s: string | null) => boolean) {
  const seen = new Set<string>();
  const uniq = list.filter((p) => {
    const k = `${p.kind}|${p.service || p.name}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return [...KINDS, 'autre']
    .map((kind) => ({
      kind,
      items: uniq.filter((p) => (kind === 'autre' ? !KINDS.includes(p.kind) : p.kind === kind)).sort((a, b) => rank(a, mine, supported) - rank(b, mine, supported)),
    }))
    .filter((g) => g.items.length > 0);
}

/** Un résultat est-il sur une de mes plateformes ? (undefined = encore inconnu). */
export function onMine(list: Provider[] | null | undefined, mine: string[]) {
  if (list === undefined) return undefined;
  return !!list && list.some((p) => !!p.service && mine.includes(p.service));
}
