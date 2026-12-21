// Types de pwa/library-view.js (module partagé avec la PWA, écrit en JavaScript).
declare module '*/pwa/library-view.js' {
  const LibraryView: {
    fromRow: (row: unknown) => unknown;
    build: (entries: unknown[], trackingSince?: string | number | null) => {
      trackingSince: number; resume: never[]; moviesWatched: unknown[]; seriesInProgress: unknown[]; seriesCompleted: unknown[];
    };
  };
  export default LibraryView;
}
