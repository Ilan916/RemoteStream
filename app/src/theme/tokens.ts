// Système de design playremo : sombre uniquement, violet électrique du logo.
// Contrastes vérifiés (WCAG) : texte #F5F3FF 17,9:1 et secondaire #A7A3BC 8,1:1 sur le fond ;
// blanc sur le bouton principal #8837FB 5,3:1 ; teinte active #9C51FB 4,7:1 sur le fond.
// Toujours passer par ces tokens, jamais de couleur en dur dans les écrans.

export const colors = {
  background: '#0B0A12',
  surface: '#15131F',
  surface2: '#1E1B2B',
  surface3: '#2A2640',
  line: 'rgba(255, 255, 255, 0.07)',
  text: '#F5F3FF',
  textSecondary: '#A7A3BC',
  textTertiary: '#8B87A0',
  // Marque (pack « Violet électrique »)
  brandStrong: '#6202FD',
  brand: '#8837FB', // remplissage des boutons principaux (texte blanc lisible)
  tint: '#9C51FB', // icônes, textes et éléments actifs sur fond sombre
  brandLight: '#CBA6FC', // badges, textes clairs de marque
  brandShadow: '#38007B',
  brandSoft: 'rgba(156, 81, 251, 0.16)', // fond des éléments sélectionnés
  onBrand: '#FFFFFF',
  // Signaux
  success: '#34C759',
  warning: '#FF9F0A',
  warningSoft: 'rgba(255, 159, 10, 0.14)',
  danger: '#FF453A',
  scrim: 'rgba(0, 0, 0, 0.55)',
  cardScrim: 'rgba(11, 10, 18, 0.82)', // bandeau de texte posé sur une affiche (« Ce soir »)
} as const;

// Dégradé du logo : réservé aux moments clés (lancement, bouton de lecture, carte Reprendre)
export const brandGradient = ['#6202FD', '#9C51FB', '#CBA6FC'] as const;

// Multiples de 4 / 8
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const radius = { sm: 12, md: 16, lg: 22, pill: 999 } as const;

// Échelle typographique (police système : SF Pro / Roboto), suit la taille de texte du téléphone
export const type = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
} as const;

export type TypeVariant = keyof typeof type;

// Zones de toucher minimales (iOS 44 pt, Android 48 dp)
export const touch = { min: 44 } as const;

// Durées d'animation (150-300 ms), désactivées si « Réduire les animations »
export const motion = { fast: 150, base: 220, slow: 300 } as const;
