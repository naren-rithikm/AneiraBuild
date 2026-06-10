/**
 * Design tokens — single source of truth for the brand palette + scale.
 *
 * Mirrored in `app/globals.css` as CSS custom properties so component CSS
 * uses `var(--foo)` while server components that must emit inline `style`
 * import from here. Whenever you add or change a token, update both ends.
 */

export const palette = {
  cream: '#FAF7F2',
  ivory: '#F2EDE4',
  gold: '#C9A961',
  goldSoft: '#E0CE9C',
  navy: '#334F65',
  navyDeep: '#243949',
  navyDarker: '#1B2C3A',
  ink: '#1A1A1A',
  line: '#E5DFD4',
  // Semantic tokens — use these in components instead of raw color names.
  surface1: '#FAF7F2',
  surface2: '#F2EDE4',
  surface3: '#334F65',
  surface4: '#243949',
  textPrimary: '#1A1A1A',
  textOnDark: '#FAF7F2',
  // Status tokens (replaces hard-coded #c0392b in admin.css).
  danger: '#B7434E', // warm coral — complements gold
  success: '#4A6B5C',
  warn: '#B0813A'
} as const;

export const radius = {
  none: 0,
  hair: 1,
  card: 12,
  pill: 999
} as const;

export const space = {
  containerMax: 1280,
  containerNarrow: 880,
  gutterMin: 24,
  gutterMax: 96,
  sectionPadMin: 72,
  sectionPadMax: 140
} as const;

export const breakpoint = {
  sm: 560,
  md: 760,
  lg: 980,
  xl: 1100,
  xxl: 1280
} as const;
