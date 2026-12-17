# 📺 Stream Remote

Télécommande sur téléphone (PWA) pour **Netflix, Prime Video, Disney+ et Crunchyroll** dans Chrome.

## Architecture

```
 Téléphone (PWA)  ──WebSocket──►  Serveur relais (Node, ton ordi)  ◄──WebSocket──  Extension Chrome
   boutons / swipe      Wi-Fi         sert la PWA + relaie             localhost        content scripts
                                      code PIN                                          sur les sites
```

| Dossier      | Rôle |
|--------------|------|
| `server/`    | Serveur Node : sert la PWA en HTTP et relaie les messages. Code PIN à 4 chiffres pour les téléphones, seule une extension locale (localhost) peut se connecter en « host ». |
| `pwa/`       | Télécommande : D-pad (boutons + swipe), OK, retour, lecture/pause, ±10 s, volume, muet, passer l'intro / épisode suivant, plein écran, recherche, raccourcis vers chaque service, affichage du titre et de la progression. |
| `extension/` | Extension Chrome MV3. `background.js` garde la connexion et choisit l'onglet cible ; `content.js` fait la navigation spatiale (cadre rouge sur l'élément sélectionné) et pilote la `<video>` ; `netflix-main.js` utilise l'API interne du lecteur Netflix (le seek direct y est interdit). |

### Comment ça marche
- **Navigation** : l'extension liste les éléments cliquables visibles et choisit le plus proche dans la direction demandée (comme une télécommande de TV). `OK` = clic. Sans sélection pendant une vidéo plein cadre, `OK` = pause.
- **Lecture** : on agit directement sur l'élément `<video>` (shadow DOM et iframes compris, pour Disney+ et Crunchyroll).
- **Plein écran** : le plein écran HTML5 exige un vrai clic, donc on passe la fenêtre Chrome en plein écran.
- **Passer** : sélecteurs propres à chaque plateforme + recherche de boutons « Passer / Skip / Épisode suivant ».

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

4. **Appairer le téléphone** (même Wi-Fi) : clic sur l'icône de l'extension → scanner le **QR code** → *Ajouter à l'écran d'accueil*.
   Le PIN est gardé d'un lancement à l'autre (fichier `server/.pin`) : le téléphone reste appairé. Supprimer ce fichier pour changer de PIN.

Chaque ordinateur a son propre serveur et son propre PIN : pour passer d'un ordi à l'autre, rescanner le QR code de l'ordi voulu.

**Mettre à jour** : `git pull` (ou retélécharger le ZIP), relancer le serveur, puis ↻ sur l'extension dans `chrome://extensions`.

Variables : `PORT=9000 PIN=1234 npm start` pour fixer le port ou le PIN.

### Tester sans téléphone
`server/send.js` envoie une commande comme le ferait la PWA et affiche ce que l'extension renvoie (titre, élément sélectionné, position de lecture…) :

```bash
cd server
PIN=4242 node send.js nav down        # up | down | left | right
PIN=4242 node send.js ok
PIN=4242 node send.js seek 10         # playpause | volume -0.1 | mute | skip | back
PIN=4242 node send.js search "One Piece"
PIN=4242 WAIT=6000 node send.js debug # éléments sélectionnables vus par l'extension
```

## Limites connues
- Servie en HTTP sur le réseau local, la PWA s'installe sur l'écran d'accueil mais sans service worker (il demande HTTPS). Pour un mode hors ligne complet, mettre le serveur derrière HTTPS (ex. `mkcert` + reverse proxy, ou Tailscale).
- Les sites changent régulièrement leur HTML : les sélecteurs de `content.js` (boutons « Passer », titres) peuvent devoir être mis à jour.
- Le macOS pare-feu peut demander d'autoriser Node à accepter les connexions entrantes.

## Pistes d'évolution
- Appairage par QR code depuis le popup de l'extension.
- Mode « trackpad » (déplacer un curseur) pour les pages difficiles à naviguer.
- Relais cloud (WebRTC) pour se passer du serveur local.
