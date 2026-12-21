// Pays du catalogue (mêmes que la PWA). Noms dans les traductions (countries.<code>) :
// Hermes n'a pas Intl.DisplayNames.
import { t } from '@/i18n';

export const COUNTRIES = ['FR', 'BE', 'CH', 'LU', 'CA', 'US', 'GB', 'IE', 'DE', 'AT', 'ES', 'IT', 'PT', 'NL', 'AU', 'JP', 'BR', 'MX'];

export function countryName(code: string) {
  const name = t(`countries.${code}`);
  return name === `countries.${code}` ? code : name;
}
