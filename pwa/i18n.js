// Internationalisation de la télécommande.
// Dictionnaires : pwa/i18n/<code>.json ; langues disponibles : pwa/i18n/index.json.
// Ajouter une langue = ajouter son fichier JSON et son entrée dans index.json, sans toucher au code.
// Dans le HTML :
//   data-i18n="clé"              → textContent
//   data-i18n-html="clé"         → innerHTML (dictionnaires de confiance, servis par l'appli)
//   data-i18n-aria="clé"         → aria-label
//   data-i18n-placeholder="clé"  → placeholder
// Dans le code : I18n.t('clé', { param }) — les variables s'écrivent {param} dans les textes.
window.I18n = (() => {
  let index = { default: 'fr', languages: [{ code: 'fr', name: 'Français', locale: 'fr-FR' }] };
  let fallback = {};
  let dict = {};
  let lang = 'fr';
  const listeners = [];

  const lookup = (d, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), d);

  function t(key, params = {}) {
    const s = lookup(dict, key) ?? lookup(fallback, key);
    if (typeof s !== 'string') return key; // clé manquante : visible, pour la corriger
    return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
  }

  // Pluriel simple : clé.one / clé.other selon count
  const tn = (key, count, params = {}) => t(`${key}.${count === 1 ? 'one' : 'other'}`, { count, ...params });

  async function load(code) {
    const res = await fetch(`i18n/${code}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`i18n ${code}`);
    return res.json();
  }

  const pref = () => localStorage.getItem('lang') || 'system';
  const known = (code) => index.languages.some((l) => l.code === code);

  // Réglage manuel, sinon langue du système (navigator.languages), sinon langue par défaut
  function resolve(p) {
    if (p !== 'system' && known(p)) return p;
    for (const l of navigator.languages || [navigator.language || '']) {
      const code = String(l).slice(0, 2).toLowerCase();
      if (known(code)) return code;
    }
    return index.default;
  }

  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
    root.querySelectorAll('[data-i18n-html]').forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
    root.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder)));
  }

  async function activate(code) {
    dict = code === index.default ? fallback : await load(code).catch(() => fallback);
    lang = code;
    document.documentElement.lang = code;
    apply();
  }

  async function init() {
    try {
      index = await (await fetch('i18n/index.json', { cache: 'no-cache' })).json();
      fallback = await load(index.default);
    } catch {
      /* hors ligne sans cache : les textes du HTML (français) restent affichés */
    }
    await activate(resolve(pref()));
  }

  // Changement depuis les Réglages : appliqué tout de suite, sans recharger la page
  async function setLanguage(p) {
    localStorage.setItem('lang', p);
    await activate(resolve(p));
    listeners.forEach((fn) => fn(lang));
  }

  return {
    init,
    t,
    tn,
    apply,
    setLanguage,
    onChange: (fn) => listeners.push(fn),
    get lang() { return lang; },
    get preference() { return pref(); },
    get languages() { return index.languages; },
    // Langue pour les API (TMDB) et le formatage des dates
    get locale() { return (index.languages.find((l) => l.code === lang) || {}).locale || 'fr-FR'; },
  };
})();
