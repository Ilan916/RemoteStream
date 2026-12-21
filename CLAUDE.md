# Stream Remote — consignes pour Claude

Télécommande de streaming : PWA (`pwa/`), extension Chrome MV3 (`extension/`), serveur Node (`server/`).
Projet en français (code commenté en français, interface FR/EN via `pwa/i18n/`). Cible future : appli
React Native (Expo) + back Node avec comptes (Supabase envisagé). Voir le README pour l'architecture.

## Quel skill, quand

| Situation | Skill |
|---|---|
| Concevoir ou revoir un écran, un parcours, l'ergonomie (PWA ou future appli React Native) | `apple-design` (règles Apple HIG, React Native couvert), avec `ui-ux-pro-max` / `frontend-design` pour la direction visuelle |
| Avant une grosse fonctionnalité ou une décision produit (bibliothèque, comptes, social…) | `/grill-me` : interrogatoire du plan avant de coder |
| Écrire ou modifier du code | `ponytail` : la plus petite modification complète, sans abstraction inutile |
| Revue d'un changement avant commit, ou audit du dépôt | `ponytail-review`, `ponytail-audit` (en plus de `/code-review`) |
| Textes de l'appli (wording, messages, onboarding) et posts | Humanizer (plugin) pour retirer le ton « IA » ; `copywriting` / `copy-editing` pour la structure |
| Contexte marketing (cible, positionnement, ton de marque) | `product-marketing` en premier : il crée `.agents/product-marketing.md`, lu par les autres skills marketing |
| Offre, abonnement, prix | `offers`, `pricing`, `paywalls` |
| Publicité | `ads` (stratégie, budgets), `ad-creative` (accroches, visuels) |
| Inscription, conversion d'une page ou d'un écran | `signup`, `cro` |
| Comptes, base de données, temps réel, stockage | `supabase` ; `supabase-postgres-best-practices` avant toute table, migration, RLS ou requête |

## Comptes (V0.3, Supabase)
- Projet Supabase de développement : « stream-remote » (région Paris, plan gratuit).
- Schéma : uniquement par migrations dans `supabase/migrations/` (appliquées via le MCP Supabase), avec RLS sur chaque table ;
  fonctions privilégiées en `SECURITY DEFINER` + `search_path` vide + vérification de `auth.uid()` ; lancer les advisors après.
- Fonctions serveur : `supabase/functions/` (déployées via le MCP). Secrets (TMDB, clés de service) uniquement côté Supabase.
- Identités : l'utilisateur (session Supabase) et chaque appareil (utilisateur anonyme propre, relié par `devices`).
- Données de test : comptes `@example.test`, toujours supprimés après les essais ; ne jamais toucher aux vrais comptes.
- Tests des règles d'accès : `supabase/tests/v03_scenario.sql`, `supabase/tests/control-concurrency.mjs`.

## Règles du projet
- Textes visibles : toujours via les dictionnaires `pwa/i18n/fr.json` et `en.json` (mêmes clés), jamais en dur ; `server/tests/i18n.test.mjs` le vérifie.
- Tests : `cd server && npm test` après chaque changement ; `npm run smoke` (serveur lancé, Chrome ouvert) pour la non-régression.
- Données de visionnage : privées, sur l'ordinateur (`server/data/`, jamais commité) ; enregistrements prêts pour la synchronisation (uuid, deviceId, updatedAt, deletedAt).
- Ne jamais afficher la clé TMDB (`server/.env`) ni le PIN (`server/.pin`).
- Commits en français, un commit par étape cohérente.

Les skills tiers sont installés à la main dans `~/.claude/skills` ; sources et versions : `~/.claude/skills/SOURCES.md`.
