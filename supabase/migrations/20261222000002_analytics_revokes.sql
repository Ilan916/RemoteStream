-- analytics_events : écriture seule, explicitement. Supabase accorde par défaut tous les droits aux rôles
-- anon et authenticated sur les nouvelles tables ; sans règle d'accès la lecture ne renvoyait déjà rien,
-- mais on retire les droits pour que l'intention soit claire et vérifiable (refus franc).
revoke select, update, delete, truncate, references, trigger on public.analytics_events from anon, authenticated;
revoke all on public.analytics_events from anon;
revoke all on public.swipes from anon;
