// Recherche universelle : quel résultat de la plateforme correspond au titre demandé (TMDB) ?
// Règles sans accès à la page, testées seules (server/tests/match.test.mjs).
// « var » : le fichier peut être injecté deux fois dans la même page (réinjection).

var MatchRules = (() => {
  // Comparable : sans accents, casse, ponctuation ni espaces multiples
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  // Préfixes ajoutés par les plateformes : « Disney+ Original Loki », « Marvel Studios Loki »…
  const PREFIX = /^(?:(?:disney|amazon|prime video|netflix|apple tv|hbo|max)\s+)?originals?\s+|^marvel studios(?:\s+s)?\s+/;
  const clean = (label) => norm(label).replace(PREFIX, '');

  // Note d'un libellé : 3 = identique, 2 = commence par le titre (badge « NOUVELLE SAISON »,
  // « Saison 1 »…), 1 = contient le titre en mots entiers (titres d'au moins 2 mots ou 4 lettres)
  function score(label, title) {
    const l = clean(label);
    if (!title || !l) return 0;
    if (l === title) return 3;
    if (l.startsWith(`${title} `)) return 2;
    const long = title.includes(' ') || title.length >= 4;
    return long && ` ${l} `.includes(` ${title} `) ? 1 : 0;
  }

  /** Index du meilleur libellé pour { title, year }, ou -1. À égalité : l'année, puis l'ordre de la page. */
  function best(labels, pick) {
    const title = norm(pick && pick.title);
    if (!title) return -1;
    const year = pick.year ? String(pick.year) : '';
    let top = 0;
    let found = -1;
    labels.forEach((label, i) => {
      const s = score(label, title);
      if (!s) return;
      const better = s > top || (s === top && year && String(label).includes(year) && !String(labels[found]).includes(year));
      if (better) {
        top = s;
        found = i;
      }
    });
    return found;
  }

  return { norm, score, best };
})();
