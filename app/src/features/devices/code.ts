// Code d'appairage (fonctions pures, testées dans tests/).
export const normCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** « ABCD1234 » → « ABCD-1234 » pendant la saisie. */
export const formatCode = (v: string) => {
  const c = normCode(v).slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
};
/** Code lu dans un QR : adresse de la PWA (…#pair=CODE), lien playremo://pair?code=CODE, ou code seul. */
export function codeFromScan(data: string): string | null {
  const m = /[#?&](?:pair|code)=([A-Za-z0-9-]{8,9})\b/.exec(data) ?? /^\s*([A-Za-z0-9]{4}-?[A-Za-z0-9]{4})\s*$/.exec(data);
  const code = m ? normCode(m[1]) : '';
  return code.length === 8 ? code : null;
}

