# playremo — appli mobile (React Native, Expo)

Télécommande de streaming : pilote Netflix, Prime Video, Disney+… ouverts dans Chrome sur
l'ordinateur, avec un compte playremo (Supabase). Voir le README à la racine du dépôt.

```bash
cp .env.example .env        # adresse du projet Supabase et clé publique
npm install
npx expo start              # puis i (simulateur iOS) ou a (Android)
npx tsc --noEmit && npx expo lint
```

Écrans : `(auth)` sans compte, `(tabs)` avec compte, `pair/` et `player/` en fenêtres.
Logo et icônes : `assets/branding/` (pack « Violet électrique »).

## Organisation du code

```
src/
  app/          écrans et navigation (expo-router) : affichage seulement
  features/     un dossier par fonctionnalité : logique, accès aux données, composants propres
    auth/       connexion, session, liens de retour
    devices/    appareils du compte, appairage (code.ts : fonctions pures)
    remote/     pilotage de l'ordinateur (remote.tsx), mise en forme (format.ts), composants du lecteur
    catalog/    catalogue des plateformes (partagé avec la PWA)
  components/   composants d'interface communs (boutons, listes, champs, écrans)
  lib/          outils techniques : client Supabase, temps relatif
  i18n/         traductions FR/EN
  theme/        couleurs, typographie, espacements
```

Règles :
- Un écran n'appelle jamais Supabase : il passe par `features/`.
- Les fonctions sans React ni Supabase vont dans des fichiers à part et sont testées (`tests/`).
- Couleurs, tailles et espacements uniquement depuis `theme/tokens.ts` ; textes uniquement via `i18n/`.

Vérifications : `npm test`, `npm run check:i18n`, `npx tsc --noEmit`, `npx expo lint`.
