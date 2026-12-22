// Notes de la bibliothèque : stockées de 1 à 10 (demi-étoiles), affichées de ½ à 5 étoiles.
// Fonctions pures, testées par tests/library-titles.test.mjs.

export type Rating = number | null; // 1..10, ou null (pas de note)

/** Étoiles pleines et demi-étoile pour l'affichage (7 → 3 pleines + ½). */
export function toStars(rating: Rating) {
  const r = rating ?? 0;
  return { full: Math.floor(r / 2), half: r % 2 === 1 };
}

/**
 * Toucher l'étoile n (1..5) : met n étoiles ; toucher la même étoile la fait passer à n − ½,
 * puis un nouveau toucher efface la note (cycle n → n − ½ → aucune).
 */
export function tapStar(current: Rating, star: number): Rating {
  const full = star * 2;
  if (current === full) return full - 1;
  if (current === full - 1) return null;
  return full;
}

/** Réglage par VoiceOver (balayer vers le haut / le bas) : par demi-étoile, entre ½ et 5. */
export const stepRating = (current: Rating, delta: 1 | -1): Rating => {
  const next = (current ?? 0) + delta;
  return next < 1 ? null : Math.min(10, next);
};

/** « 3,5 » (fr) ou « 3.5 » (en) : la note en étoiles pour l'affichage et VoiceOver. */
export const starsText = (rating: Rating, locale: string) =>
  rating == null ? '' : (rating / 2).toLocaleString(locale, { maximumFractionDigits: 1 });
