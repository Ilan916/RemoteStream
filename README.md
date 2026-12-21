# 📺 Stream Remote

Télécommande sur téléphone (PWA) pour piloter **Netflix, Prime Video, Disney+, Crunchyroll** et une vingtaine d'autres plateformes (YouTube, HBO Max, Apple TV, Hulu, Paramount+, Canal+, france.tv, ARTE, ADN…) ouvertes dans Chrome sur l'ordinateur.

## Architecture

```
 Téléphone (PWA)  ──WebSocket──►  Serveur relais (Node, ton ordi)  ◄──WebSocket──  Extension Chrome
   6 onglets           Wi-Fi         sert la PWA + relaie             localhost        scripts de page
                                     code PIN                                          sur les sites
```

| Dossier      | Rôle |
|--------------|------|
| `server/`    | Serveur Node : sert la PWA en HTTP et relaie les messages entre le téléphone et l'extension. |
| `pwa/`       | Télécommande, en 6 onglets : **Accueil** (reprendre, Ma liste, séries en cours, films vus, historique), **Télécommande** (pavé, OK, retour, accueil, muet, plein écran, recherche, volume, ±10 s), **Lecture** (image, titre, progression, passer l'intro, épisode suivant, audio et sous-titres), **Recherche** (où regarder un film ou une série), **Apps** (services, liste complète), **Réglages** (appareil, PIN, Smart Skip, bibliothèque, langue, aide, installation). Textes dans `pwa/i18n/`. |
| `extension/` | Extension Chrome MV3. `background.js` garde la connexion et choisit l'onglet piloté ; `content.js` fait la navigation (cadre aux couleurs du service), la recherche et pilote la vidéo ; `tracker.js` suit ce qui est regardé ; `netflix-main.js` passe par l'API du lecteur Netflix. |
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

### Langue
Français et anglais : langue du téléphone par défaut, ou Réglages → **Langue**. Les textes sont dans `pwa/i18n/<code>.json` ; pour ajouter une langue, il suffit d'ajouter son fichier et une ligne dans `pwa/i18n/index.json`. L'extension envoie des codes d'erreur, traduits par le téléphone ; son popup suit la langue de Chrome (`extension/_locales/`).

### Bibliothèque : suivi, reprise, Ma liste
- **Suivi** : l'extension note ce qui est regardé sur Netflix, Prime Video, Disney+ et Crunchyroll (titre, série, saison, épisode, position, lien), même sans téléphone connecté. Rien avant 30 s de lecture ; ensuite un point par minute au plus, plus pause, fin, changement d'épisode et fermeture. Serveur arrêté : les événements attendent dans l'extension (500 au plus).
- **Stockage** : uniquement sur l'ordinateur, dans `server/data/library.json` (jamais sur GitHub). Seuls les titres partent vers TMDB, pour trouver l'affiche. Une suppression retire aussi titre et position du fichier.
- **Accueil** : « Reprendre » rouvre le contenu là où il en était (reprise de la plateforme, sinon repositionnement). Le téléphone n'envoie que l'identifiant : le lien vient de la bibliothèque et l'extension vérifie qu'il mène au site de la plateforme.
- Réglages → **Bibliothèque** : désactiver l'enregistrement, voir ou effacer l'historique. L'historique commence à l'installation : rien d'antérieur n'est connu.

### Comptes et appareils (V0.3)
Deux façons d'utiliser la télécommande :
- **Sans compte** (« Essayer sans compte ») : comme avant, code PIN et même Wi-Fi ; l'historique reste sur l'ordinateur.
- **Avec un compte** (e-mail ou Google ; Apple prêt, à activer) : le téléphone pilote l'ordinateur **par Internet**, sans PIN ; historique, progression et réglages suivent le compte sur tous les appareils.

Fonctionnement :
- **Comptes et données** : [Supabase](https://supabase.com) (Auth, Postgres avec isolation stricte par compte, Realtime, Edge Functions). Schéma et règles d'accès dans `supabase/migrations/`, fonctions serveur dans `supabase/functions/`.
- **Appareils** : l'extension a sa propre identité (jamais le compte de l'utilisateur). Son popup affiche un code de 10 minutes et un QR code ; le téléphone l'associe dans Réglages → Mes appareils, où l'on peut aussi la renommer ou la supprimer (identité supprimée, sessions coupées).
- **Contrôle exclusif** : une seule télécommande pilote un ordinateur. Prendre le contrôle depuis un autre téléphone renouvelle le jeton : l'ancien est prévenu (« Contrôlé par … ») et ses commandes sont refusées par l'extension elle-même. Une télécommande qui se reconnecte ne reprend jamais la main sans qu'on le demande.
- **Synchronisation** : l'extension associée envoie le suivi au compte (fusion sans doublon, la progression ne recule pas), avec une file d'attente hors ligne. À la première connexion, l'historique de l'ordinateur peut être importé, avec accord.
- **Profil et confidentialité** : photo, nom, genres préférés ; activité privée ; historique désactivable ; suppression du compte (sessions, appareils, données).
- **Droits d'accès** : séparés de l'authentification (formule « bêta » gratuite, téléphone principal, nombre d'écrans). Aucun paiement pour l'instant.

Mise en place d'un projet Supabase (une fois) :
1. Migrations de `supabase/migrations/` appliquées dans l'ordre.
2. *Authentication* : e-mail avec confirmation, connexions anonymes (identité des extensions), Google ; adresses de retour `http://<ip-du-mac>:8787/**` et `http://localhost:8787/**`.
3. *Edge Functions* : `revoke-device`, `delete-account`, `enrich` déployées ; secret `TMDB_API_KEY` (affiches des contenus du compte).
4. `server/.env` : `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (clé publique), `AUTH_PROVIDERS=google,email`. Aucune clé secrète côté client ni dans le dépôt.
5. Avant d'ouvrir la bêta : envoi des e-mails par un service externe (Resend, avec un nom de domaine).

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

### Tests

```bash
cd server
npm test                      # tests unitaires (sans réseau ni Chrome)
npm run smoke                 # non-régression, serveur lancé et Chrome ouvert : lecture seule
npm run smoke -- --actions    # + pause puis lecture si une vidéo est ouverte
npm run smoke -- --open       # + ouvre Interstellar sur Netflix et reprend le premier contenu
```

Comptes (projet Supabase de développement) :
- `supabase/tests/v03_scenario.sql` : à exécuter dans l'éditeur SQL ; tout est annulé à la fin. Appairage, isolation entre deux comptes, contrôle exclusif, suivi, révocation, droits d'accès (25 vérifications).
- `supabase/tests/control-concurrency.mjs` : deux télécommandes réelles en concurrence et un intrus d'un autre compte, par Realtime. Nécessite deux comptes de test (voir l'en-tête du fichier).

## Limites connues
- **Plein écran** : Chrome n'accepte le plein écran d'un site qu'après un vrai clic. L'extension clique donc le bouton plein écran du lecteur par le débogueur de Chrome (autorisation « débogueur ») : une barre « Stream Remote a commencé à déboguer ce navigateur » apparaît brièvement. Impossible si les outils de développement sont ouverts sur l'onglet.
- Servie en HTTP sur le réseau local, la PWA s'installe sur l'écran d'accueil mais sans mode hors ligne (il demande HTTPS).
- Les sites changent régulièrement leur HTML : les sélecteurs de `content.js` (boutons « Passer », titres) peuvent devoir être mis à jour.
- Disney+ ne donne pas la durée totale de ses vidéos : seule la position s'affiche, et un épisode n'y est « terminé » qu'à sa vraie fin.
- Suivi : vérifié en vrai sur Netflix ; sur Prime Video, position et lien vérifiés, lecture du titre à reconfirmer ; Disney+ et Crunchyroll restent à confirmer. Prime ne donne pas de lien direct vers l'épisode : la reprise passe par la fiche.
- Les services autres que Netflix, Prime Video, Disney+ et Crunchyroll utilisent la navigation et la recherche génériques, sans réglages propres.

## Pistes d'évolution
- Mode « trackpad » (déplacer un curseur) pour les pages difficiles à naviguer.
- Relais cloud (WebRTC) pour se passer du serveur local.
