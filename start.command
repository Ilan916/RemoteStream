#!/bin/bash
# macOS : double-clic pour lancer le serveur de la télécommande.
cd "$(dirname "$0")/server" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé : https://nodejs.org (version LTS), puis relance ce fichier."
  read -r -p "Appuie sur Entrée pour fermer…"
  exit 1
fi

[ -d node_modules ] || npm install --omit=dev
npm start
