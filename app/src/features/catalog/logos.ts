// Logos SVG des plateformes, partagés avec la PWA (pwa/logos). Metro exige des require
// écrits en toutes lettres : une ligne par fichier cité dans pwa/services.json (champ « logo »).
export const LOGOS: Record<string, number> = {
  'logos/netflix-icon.svg': require('../../../../pwa/logos/netflix-icon.svg'),
  'logos/prime-video.svg': require('../../../../pwa/logos/prime-video.svg'),
  'logos/disneyplus.svg': require('../../../../pwa/logos/disneyplus.svg'),
  'logos/crunchyroll.svg': require('../../../../pwa/logos/crunchyroll.svg'),
  'logos/youtube.svg': require('../../../../pwa/logos/youtube.svg'),
  'logos/apple.svg': require('../../../../pwa/logos/apple.svg'),
  'logos/hulu.svg': require('../../../../pwa/logos/hulu.svg'),
  'logos/twitch.svg': require('../../../../pwa/logos/twitch.svg'),
};
