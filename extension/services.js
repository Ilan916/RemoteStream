// FICHIER GÉNÉRÉ par server/sync-catalog.mjs à partir de pwa/services.json : ne pas modifier.
// Partagé par background.js et content.js.
// « var » : le fichier peut être injecté deux fois dans la même page (réinjection).
var STREAM_SERVICES = {
  "netflix": {
    "url": "https://www.netflix.com/browse",
    "hosts": [
      "netflix.com"
    ],
    "brand": "#E50914",
    "search": "https://www.netflix.com/search?q="
  },
  "prime": {
    "url": "https://www.primevideo.com/",
    "hosts": [
      "primevideo.com",
      "amazon.fr",
      "amazon.com"
    ],
    "brand": "#1A98FF",
    "search": "https://www.primevideo.com/search/?phrase="
  },
  "disney": {
    "url": "https://www.disneyplus.com/home",
    "hosts": [
      "disneyplus.com"
    ],
    "brand": "#0BA5FF"
  },
  "crunchyroll": {
    "url": "https://www.crunchyroll.com/",
    "hosts": [
      "crunchyroll.com"
    ],
    "brand": "#F47521",
    "search": "https://www.crunchyroll.com/search?q="
  },
  "youtube": {
    "url": "https://www.youtube.com/",
    "hosts": [
      "youtube.com"
    ],
    "brand": "#FF0000",
    "search": "https://www.youtube.com/results?search_query="
  },
  "max": {
    "url": "https://play.hbomax.com/",
    "hosts": [
      "hbomax.com",
      "max.com"
    ],
    "brand": "#6A2CF5"
  },
  "appletv": {
    "url": "https://tv.apple.com/",
    "hosts": [
      "tv.apple.com"
    ],
    "brand": "#F5F5F7"
  },
  "hulu": {
    "url": "https://www.hulu.com/",
    "hosts": [
      "hulu.com"
    ],
    "brand": "#1CE783"
  },
  "paramount": {
    "url": "https://www.paramountplus.com/",
    "hosts": [
      "paramountplus.com"
    ],
    "brand": "#0064FF"
  },
  "canal": {
    "url": "https://www.canalplus.com/",
    "hosts": [
      "canalplus.com"
    ],
    "brand": "#FFFFFF"
  },
  "francetv": {
    "url": "https://www.france.tv/",
    "hosts": [
      "france.tv"
    ],
    "brand": "#2F5BFF"
  },
  "arte": {
    "url": "https://www.arte.tv/fr/",
    "hosts": [
      "arte.tv"
    ],
    "brand": "#FA481C"
  },
  "tf1": {
    "url": "https://www.tf1.fr/",
    "hosts": [
      "tf1.fr"
    ],
    "brand": "#0B5BFF"
  },
  "m6": {
    "url": "https://www.m6.fr/",
    "hosts": [
      "m6.fr",
      "6play.fr"
    ],
    "brand": "#7B2FF7"
  },
  "adn": {
    "url": "https://animationdigitalnetwork.com/",
    "hosts": [
      "animationdigitalnetwork.com",
      "animationdigitalnetwork.fr"
    ],
    "brand": "#1FA2FF"
  },
  "pluto": {
    "url": "https://pluto.tv/",
    "hosts": [
      "pluto.tv"
    ],
    "brand": "#FFF200"
  },
  "rakuten": {
    "url": "https://www.rakuten.tv/",
    "hosts": [
      "rakuten.tv"
    ],
    "brand": "#BF0000"
  },
  "mubi": {
    "url": "https://mubi.com/",
    "hosts": [
      "mubi.com"
    ],
    "brand": "#FFFFFF"
  },
  "twitch": {
    "url": "https://www.twitch.tv/",
    "hosts": [
      "twitch.tv"
    ],
    "brand": "#9146FF",
    "search": "https://www.twitch.tv/search?term="
  },
  "dazn": {
    "url": "https://www.dazn.com/",
    "hosts": [
      "dazn.com"
    ],
    "brand": "#F7FF1A"
  },
  "peacock": {
    "url": "https://www.peacocktv.com/",
    "hosts": [
      "peacocktv.com"
    ],
    "brand": "#FFFFFF"
  },
  "molotov": {
    "url": "https://www.molotov.tv/",
    "hosts": [
      "molotov.tv"
    ],
    "brand": "#FF2E63"
  }
};

// Service correspondant à un nom de domaine (www.netflix.com → netflix)
function serviceForHost(hostname) {
  for (const [id, s] of Object.entries(STREAM_SERVICES)) {
    if (s.hosts.some((h) => hostname === h || hostname.endsWith('.' + h))) return id;
  }
  return 'other';
}

// Motifs d'URL pour chrome.tabs.query (Amazon : seulement les pages vidéo)
var STREAM_URL_PATTERNS = Object.values(STREAM_SERVICES).flatMap((s) =>
  s.hosts.map((h) => (h.startsWith('amazon.') ? `*://*.${h}/*video*` : `*://*.${h}/*`)));
