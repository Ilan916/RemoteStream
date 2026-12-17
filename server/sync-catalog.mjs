// Génère le catalogue de l'extension à partir du catalogue unique pwa/services.json.
// À lancer après toute modification de services.json :  cd server && npm run sync-catalog
// Met à jour extension/services.js et les domaines de extension/manifest.json.
import fs from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const write = (p, data) => fs.writeFileSync(new URL(p, root), data);

const catalog = JSON.parse(read('pwa/services.json'));

// Ce dont l'extension a besoin : adresse d'accueil, domaines, couleur du cadre, recherche
const services = Object.fromEntries(Object.entries(catalog).map(([id, s]) => [id, {
  url: s.url,
  hosts: s.hosts,
  brand: s.color,
  ...(s.search ? { search: s.search } : {}),
}]));

write('extension/services.js', `// FICHIER GÉNÉRÉ par server/sync-catalog.mjs à partir de pwa/services.json : ne pas modifier.
// Partagé par background.js et content.js.
// « var » : le fichier peut être injecté deux fois dans la même page (réinjection).
var STREAM_SERVICES = ${JSON.stringify(services, null, 2)};

// Service correspondant à un nom de domaine (www.netflix.com → netflix)
function serviceForHost(hostname) {
  for (const [id, s] of Object.entries(STREAM_SERVICES)) {
    if (s.hosts.some((h) => hostname === h || hostname.endsWith('.' + h))) return id;
  }
  return 'other';
}

// Motifs d'URL pour chrome.tabs.query (Amazon : seulement les pages vidéo)
var STREAM_URL_PATTERNS = Object.values(STREAM_SERVICES).flatMap((s) =>
  s.hosts.map((h) => (h.startsWith('amazon.') ? \`*://*.\${h}/*video*\` : \`*://*.\${h}/*\`)));
`);

// Domaines du manifest : autorisations et injection du script de page
const matches = Object.values(catalog).flatMap((s) => s.hosts.map((h) => `*://*.${h}/*`));
const manifest = JSON.parse(read('extension/manifest.json'));
manifest.host_permissions = matches;
manifest.content_scripts[0].matches = matches;
write('extension/manifest.json', JSON.stringify(manifest, null, 2) + '\n');

console.log(`Catalogue synchronisé : ${Object.keys(catalog).length} services, ${matches.length} domaines.`);
