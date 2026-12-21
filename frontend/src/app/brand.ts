/**
 * The product name comes from brand.json at the top of the repository (the server reads the
 * same file). Used by the UI and, via vite.config.ts, for index.html and the web app manifest.
 * See docs/renaming.md.
 */
import brand from '../../../brand.json' with { type: 'json' };

export const APP_NAME: string = brand.name;
export const APP_SHORT_NAME: string = brand.shortName;
// Colour of the browser and system bars: the page itself (--bg in styles/theme.css), which is always dark
export const THEME_COLOR = '#0d0908';
export const THEME_COLOR_DARK = '#0d0908';
// Window colour before the styles have loaded (--bg in styles/theme.css)
export const BACKGROUND_COLOR = '#0d0908';
