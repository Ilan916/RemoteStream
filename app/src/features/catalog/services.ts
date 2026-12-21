// Catalogue des plateformes, partagé avec la PWA (pwa/services.json, chargé grâce à metro.config.js).
import catalog from '../../../../pwa/services.json';

export type Service = {
  name: string; url: string; color: string; featured?: boolean;
  logo?: string; kind?: 'mark' | 'word'; white?: boolean; bg?: string; // logo et fond de la vignette
};
export const SERVICES = catalog as Record<string, Service>;
export const serviceName = (id?: string) => (id && SERVICES[id]?.name) || '';
