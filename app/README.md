# playremo — appli mobile (React Native, Expo)

Télécommande de streaming : pilote Netflix, Prime Video, Disney+… ouverts dans Chrome sur
l'ordinateur, avec un compte playremo (Supabase). Voir le README à la racine du dépôt.

```bash
cp .env.example .env        # adresse du projet Supabase et clé publique
npm install
npx expo start              # puis i (simulateur iOS) ou a (Android)
npx tsc --noEmit && npx expo lint
```

- `src/app/` : écrans (expo-router). `(auth)` sans compte, `(tabs)` avec compte.
- `src/theme/tokens.ts` : système de design (couleurs, typo, espacements) — jamais de couleur en dur.
- `src/components/` : composants de base (`ui.tsx`, `Icon.tsx`, `Screen.tsx`, `MiniPlayer.tsx`).
- `src/i18n/` : traductions (français, anglais).
- `src/lib/supabase.ts` : client, session dans le trousseau sécurisé.
- `assets/branding/` : logo et icônes (pack « Violet électrique »).
