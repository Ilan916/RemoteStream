# 📺 Stream Remote

Télécommande sur téléphone (PWA) pour piloter **Netflix, Prime Video, Disney+, Crunchyroll** et une vingtaine d'autres plateformes (YouTube, HBO Max, Apple TV, Hulu, Paramount+, Canal+, france.tv, ARTE, ADN…) ouvertes dans Chrome sur l'ordinateur.

## Architecture

```
 Téléphone (PWA)  ──WebSocket──►  Serveur relais (Node, ton ordi)  ◄──WebSocket──  Extension Chrome
   4 onglets           Wi-Fi         sert la PWA + relaie             localhost        scripts de page
                                     code PIN                                          sur les sites
```

| Dossier      | Rôle |
|--------------|------|
| `server/`    | Serveur Node : sert la PWA en HTTP et relaie les messages entre le téléphone et l'extension. |
| `pwa/`       | Télécommande, en 4 onglets : **Télécommande** (pavé, OK, retour, accueil, muet, plein écran, recherche, volume, ±10 s), **Lecture** (image, titre, progression, passer l'intro, épisode suivant, volume), **Apps** (services, liste complète), **Réglages** (appareil, PIN, aide, installation). |
| `extension/` | Extension Chrome MV3. `background.js` garde la connexion et choisit l'onglet piloté ; `content.js` fait la navigation (cadre aux couleurs du service), la recherche et pilote la vidéo ; `netflix-main.js` passe par l'API du lecteur Netflix. |
| `pwa/services.json` | **Catalogue unique** des services (nom, adresse, domaines, couleur, logo, recherche). |

### Comment ça marche
- **Navigation** : l'extension liste les éléments cliquables visibles et choisit le plus proche dans la direction demandée, comme une télécommande de TV. Les rangées animées (Netflix, Disney+) défilent toutes seules.
- **Lecture** : dès qu'une vidéo démarre, le téléphone passe sur l'onglet Lecture ; les flèches font alors ±10 s (◂ ▸) et le volume (▴ ▾), OK met en pause.
- **Recherche** : la loupe envoie la recherche au service ouvert ; les résultats (image + titre) s'affichent sur le téléphone, un tap ouvre le titre.
- **Plein écran** : le plein écran HTML5 exige un vrai clic, on passe donc la fenêtre Chrome en plein écran.

### Smart Skip
Réglages → **Smart Skip** : automatisations de lecture exécutées par l'extension, même téléphone verrouillé ou déconnecté.
- Passer les introductions, les récapitulatifs, les génériques de fin ; enchaîner les épisodes (à la fin réelle de la vidéo) ; confirmer « Vous regardez encore ? ».
- Préférences générales, et surcharges par plateforme (Netflix, Prime Video, Disney+, Crunchyroll). Enregistrées dans l'extension.
- Une action ne part que sur un bouton du lecteur identifié dans `extension/adapters.js`, puis son effet est vérifié (une seule nouvelle tentative). Les actions qu'une plateforme ne propose pas sont grisées.
- `extension/adapters.js` sert aussi aux boutons manuels « Passer » et « Épisode suivant » : pour corriger un bouton d'une plateforme, c'est le seul endroit à modifier.

### Sécurité
- Le téléphone doit fournir le **code PIN à 6 chiffres** (inclus dans le QR code). Après 5 erreurs, l'adresse est bloquée 30 s, puis de plus en plus longtemps.
- Seule l'**extension** (origine `chrome-extension://`) peut se connecter en tant qu'ordinateur : une page web ouverte dans Chrome ne peut pas lire le PIN.
- Seules les commandes connues passent du téléphone vers l'extension.
- Le QR code n'est servi qu'à l'ordinateur lui-même.

## Installation (sur chaque ordinateur)

Prérequis : **Google Chrome** et **Node.js** ([nodejs.org](https://nodejs.org), version LTS).

1. **Récupérer le projet**
   ```bash
   git clone https://github.com/Ilan916/RemoteStream.git
   ```
   (ou *Code → Download ZIP* sur GitHub, puis dézipper)

2. **Lancer le serveur** : double-clic sur `start.command` (macOS) ou `start.bat` (Windows).
   Il installe ce qu'il faut au premier lancement, puis affiche le code PIN, l'URL et un QR code.
   En ligne de commande : `cd server && npm install && npm start`.
   Sur macOS, accepter si le pare-feu demande d'autoriser Node.

3. **Installer l'extension** : `chrome://extensions` → activer *Mode développeur* → *Charger l'extension non empaquetée* → choisir le dossier `extension/`.

4. **Appairer le téléphone** (même Wi-Fi) : clic sur l'icône de l'extension → scanner le **QR code** → *Ajouter à l'écran d'accueil* (le guide est aussi dans l'onglet Réglages de l'appli).
   Le PIN est gardé d'un lancement à l'autre (fichier `server/.pin`) : le téléphone reste appairé. Supprimer ce fichier pour changer de PIN.

Chaque ordinateur a son propre serveur et son propre PIN : pour passer d'un ordi à l'autre, rescanner le QR code de l'ordi voulu.

**Mettre à jour** : `git pull` (ou retélécharger le ZIP), relancer le serveur, puis ↻ sur l'extension dans `chrome://extensions`.

Variables : `PORT=9000 PIN=123456 npm start` pour fixer le port ou le PIN.

## Ajouter un service
1. Ajouter une entrée dans `pwa/services.json` (et son logo dans `pwa/logos/` si disponible).
2. Générer le catalogue de l'extension et ses domaines :
   ```bash
   cd server && npm run sync-catalog
   ```
3. Recharger l'extension dans `chrome://extensions`.

## Outils de développement

`server/send.js` envoie une commande comme le ferait le téléphone (PIN lu dans `server/.pin`) et affiche ce que l'extension renvoie :

```bash
cd server
node send.js nav down             # up | down | left | right
node send.js ok
node send.js seek 10              # playpause | volume -0.1 | mute | skip | next | back
node send.js open netflix
WAIT=15000 node send.js search "One Piece"
```

Le diagnostic (`node send.js debug`) est désactivé par défaut, car il décrit la page à la télécommande. Pour l'activer, dans la console du service worker de l'extension :

```js
chrome.storage.local.set({ debug: true })
```

## Limites connues
- **Plein écran** : Chrome n'accepte le plein écran d'un site qu'après un vrai clic. L'extension clique donc le bouton plein écran du lecteur par le débogueur de Chrome (autorisation « débogueur ») : une barre « Stream Remote a commencé à déboguer ce navigateur » apparaît brièvement. Impossible si les outils de développement sont ouverts sur l'onglet.
- Servie en HTTP sur le réseau local, la PWA s'installe sur l'écran d'accueil mais sans mode hors ligne (il demande HTTPS).
- Les sites changent régulièrement leur HTML : les sélecteurs de `content.js` (boutons « Passer », titres) peuvent devoir être mis à jour.
- Disney+ ne donne pas la durée totale de ses vidéos : seule la position s'affiche.
- Les services autres que Netflix, Prime Video, Disney+ et Crunchyroll utilisent la navigation et la recherche génériques, sans réglages propres.

## Pistes d'évolution
- Mode « trackpad » (déplacer un curseur) pour les pages difficiles à naviguer.
- Relais cloud (WebRTC) pour se passer du serveur local.
