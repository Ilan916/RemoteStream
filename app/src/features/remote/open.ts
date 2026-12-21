// Lancer quelque chose sur l'ordinateur depuis un écran (Accueil, historique, plateformes),
// puis ouvrir la télécommande. Sans ordinateur associé : direction l'appairage ; hors ligne ou
// piloté par un autre téléphone : la télécommande l'explique avec son bandeau.
import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { mainTitle, type Entry } from '@/features/library/format';
import { useRemote } from '@/features/remote/remote';
import { t } from '@/i18n';

export function useOpenOnComputer() {
  const router = useRouter();
  const { send } = useRemote();
  const go = useCallback((cmd: string, extra: Record<string, unknown>) => {
    const res = send(cmd, extra);
    router.push(res === 'noTarget' ? '/pair' : '/player');
  }, [send, router]);

  /** Reprise : l'extension rouvre le lien enregistré à la bonne position. */
  const resume = useCallback((e: Entry) => go('resume', {
    contentId: e.contentId, platform: e.platform, link: e.link, position: e.position, duration: e.duration, title: mainTitle(e, t),
  }), [go]);
  const openService = useCallback((service: string) => go('open', { service }), [go]);
  /** Depuis la recherche universelle : l'extension cherche le titre sur la plateforme et l'ouvre. */
  const watchTitle = useCallback((service: string, title: { title: string; year: string; type: string }, kind: string) =>
    go('watch', { service, title: title.title, year: title.year, kind, mediaType: title.type }), [go]);
  return { resume, openService, watchTitle };
}
