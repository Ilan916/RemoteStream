// Adaptateurs de plateforme : boutons du lecteur identifiés avec certitude, par action.
// Une seule source pour les commandes manuelles (« Passer », « Épisode suivant ») et
// pour Smart Skip. Partagé par background.js (importScripts) et content.js (manifest).
// Une entrée est un sélecteur CSS, ou { sel, text } quand le même bouton sert à plusieurs
// actions et que seul son libellé permet de les distinguer (Prime, Disney+, Crunchyroll).
// « var » : le fichier peut être injecté deux fois dans la même page (réinjection).

var SKIP_ACTIONS = ['intro', 'recap', 'credits', 'next', 'continue', 'previews'];

var STREAM_ADAPTERS = {
  netflix: {
    intro: ['[data-uia="player-skip-intro"]'],
    recap: ['[data-uia="player-skip-recap"]', '[data-uia="player-skip-preplay"]'],
    credits: ['[data-uia="next-episode-seamless-button"]'],
    next: ['[data-uia="next-episode-seamless-button"]', '[data-uia="next-episode-seamless-button-draining"]', '[data-uia="control-next"]'],
    continue: ['[data-uia="interrupt-autoplay-continue"]'],
    fullscreen: ['[data-uia="control-fullscreen-enter"]', '[data-uia*="fullscreen"]'],
  },
  prime: {
    intro: [{ sel: '.atvwebplayersdk-skipelement-button', text: /intro|générique|opening/i }],
    recap: [{ sel: '.atvwebplayersdk-skipelement-button', text: /r[ée]cap/i }],
    credits: ['.atvwebplayersdk-nextupcard-button'],
    next: ['.atvwebplayersdk-nexttitle-button', '.atvwebplayersdk-nextupcard-button'],
    fullscreen: ['.atvwebplayersdk-fullscreen-button'],
  },
  disney: {
    intro: ['[data-testid="skip-intro-button"]', { sel: '.skip__button', text: /intro|générique/i }],
    recap: ['[data-testid="skip-recap-button"]', { sel: '.skip__button', text: /r[ée]cap/i }],
    credits: ['[data-testid="up-next-play-button"]', '[data-gv2elementkey="playNext"]'],
    next: ['[data-testid="up-next-play-button"]', '[data-gv2elementkey="playNext"]'],
    fullscreen: ['[data-testid="fullscreen-button"]', '.fullscreen-icon'],
  },
  crunchyroll: {
    intro: ['[data-testid="skipIntroText"]', { sel: '[data-testid="skipButton"]', text: /intro|opening|générique de début/i }],
    credits: [{ sel: '[data-testid="skipButton"]', text: /credits|ending|générique de fin/i }],
    next: ['[data-testid="vilos-next_episode_button"]', '[data-t="next-episode"] a', 'a[data-t="next-episode"]'],
    fullscreen: ['[data-testid="vilos-fullscreen_button"]'],
  },
};

// Réglages par défaut (maquette) : préférences générales + surcharges par plateforme
var SKIP_DEFAULTS = {
  enabled: true,
  general: { intro: true, recap: true, credits: false, next: false, continue: false, previews: false },
  platforms: {},
};

// Actions prises en charge par chaque plateforme (celles qui ont un adaptateur)
function skipSupport() {
  return Object.fromEntries(Object.entries(STREAM_ADAPTERS).map(([id, a]) =>
    [id, SKIP_ACTIONS.filter((k) => a[k] && a[k].length)]));
}

// Préférences nettoyées : clés connues et booléens uniquement (elles viennent du téléphone)
function sanitizeSkipPrefs(p) {
  const out = { enabled: SKIP_DEFAULTS.enabled, general: { ...SKIP_DEFAULTS.general }, platforms: {} };
  if (!p || typeof p !== 'object') return out;
  if (typeof p.enabled === 'boolean') out.enabled = p.enabled;
  for (const k of SKIP_ACTIONS) {
    if (typeof p.general?.[k] === 'boolean') out.general[k] = p.general[k];
  }
  for (const id of Object.keys(STREAM_ADAPTERS)) {
    const src = p.platforms?.[id];
    if (!src || typeof src !== 'object') continue;
    const over = {};
    for (const k of SKIP_ACTIONS) if (typeof src[k] === 'boolean') over[k] = src[k];
    if (Object.keys(over).length) out.platforms[id] = over;
  }
  return out;
}

// Valeur effective d'une action sur une plateforme : surcharge, sinon réglage général
function skipEnabled(prefs, site, action) {
  if (!prefs.enabled || !STREAM_ADAPTERS[site]?.[action]?.length) return false;
  return prefs.platforms[site]?.[action] ?? prefs.general[action];
}
