// Temps relatif (« il y a 5 min ») sans Intl.RelativeTimeFormat, absent de Hermes.
// Fonction pure : le traducteur est passé en paramètre (testée dans tests/).
type T = (key: string, params?: Record<string, string | number>) => string;

export function ago(iso: string, locale: string, t: T, now = Date.now()) {
  const min = Math.floor((now - Date.parse(iso)) / 60000);
  if (min < 1) return t('time.justNow');
  if (min < 60) return t('time.minutes', { n: min });
  if (min < 1440) return t('time.hours', { n: Math.floor(min / 60) });
  if (min < 10080) return t('time.days', { n: Math.floor(min / 1440) });
  return t('time.date', { date: new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) });
}
