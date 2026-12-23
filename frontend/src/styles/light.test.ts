/*
 * The eight skies of light.css, four in the light and four in the dark scheme: text and controls on
 * every surface they can stand on. The shared tests next to this one only know the values in
 * theme.css, those of the evening.
 */
import { describe, expect, it } from 'vitest';
import theme from './theme.css?raw';
import light from './light.css?raw';

type Colour = [number, number, number];
type Roles = Record<string, string>;
const roles = (block: string): Roles => Object.fromEntries([...block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1], d[2].trim()]));
const [themeLight, themeDark] = [...theme.matchAll(/:root\s*\{([^}]*)\}/g)].map((block) => roles(block[1]));
const [cssLight, cssDark] = light.split('@media (prefers-color-scheme: dark)');
const schemes = [
  { scheme: 'light', css: cssLight, fixed: themeLight, glow: 0.26, white: 0.7 },
  { scheme: 'dark', css: cssDark.slice(0, cssDark.indexOf('/* What scrolls')), fixed: { ...themeLight, ...themeDark }, glow: 0.17, white: 0.17 },
];

const rgb = (hex: string): Colour => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Colour;
/** `over` at this opacity on top of `under` */
const mix = (over: Colour, under: Colour, alpha: number) => over.map((c, i) => c * alpha + under[i] * (1 - alpha)) as Colour;
const luminance = (colour: Colour) => {
  const [r, g, b] = colour.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Colour, b: Colour) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const WHITE: Colour = [255, 255, 255];

for (const { scheme, css, fixed, glow, white } of schemes) {
  const skies = Object.fromEntries([...css.matchAll(/:root\[data-sky="(\w+)"\]\s*\{([^}]*)\}/g)].map((m) => [m[1], roles(m[2])]));
  const lit = rgb(css.match(/--muted-lit: (#\w{6});/)![1]);

  describe(`the four skies in the ${scheme} scheme`, () => {
    it('has all four', () => {
      expect(Object.keys(skies).sort()).toEqual(['day', 'evening', 'morning', 'night']);
    });

    it('starts from the colours the shared theme test has checked', () => {
      for (const role of ['bg', 'glass-1', 'glass-2', 'lit-1', 'lit-2', 'mark-1', 'mark-2', 'sun']) expect(fixed[role], role).toBe(skies.evening[role]);
    });

    for (const [name, sky] of Object.entries(skies)) {
      it(`can be read: ${name}`, () => {
        const c = (role: string) => rgb(sky[role]);
        const text = rgb(fixed.text);
        const onLit = rgb(fixed['on-lit']);
        const failed: string[] = [];
        const check = (label: string, colour: Colour, on: Colour, least: number) => {
          const ratio = contrast(colour, on);
          if (ratio < least) failed.push(`${label}: ${ratio.toFixed(2)} < ${least}`);
        };
        const surfaces: Record<string, Colour> = {
          bg: c('bg'),
          glow: mix(c('sun'), c('bg'), 0.13),
          glass: c('glass-1'),
          glass2: c('glass-2'),
          // The corner of a tile where its glow stands, and a list in a sheet
          lit: mix(c('sun'), c('glass-2'), glow),
          sheet: mix(text, c('glass-1'), 0.05),
        };
        for (const [surface, colour] of Object.entries(surfaces)) {
          check(`text on ${surface}`, text, colour, 4.5);
          check(`muted on ${surface}`, rgb(fixed.muted), colour, 4.5);
          check(`accent on ${surface}`, c('mark-1'), colour, 4.5);
          check(`danger on ${surface}`, rgb(fixed['danger-text']), colour, 4.5);
          check(`focus on ${surface}`, rgb(fixed.focus), colour, 3);
          check(`mark on ${surface}`, c('mark-2'), colour, 3);
          check(`empty tick on ${surface}`, rgb(fixed['border-strong']), colour, 3);
        }
        const head = mix(c('sun'), c('glass-1'), 0.3);
        for (const [label, colour] of [['text', text], ['quiet text', lit]] as const) check(`${label} on the head of a sheet`, colour, head, 4.5);
        // The top bar and the row of days stand on the sky, the chosen day on a lighter patch of it
        for (const part of ['s1', 's2']) {
          check(`text on ${part}`, text, c(part), 4.5);
          check(`text on the chosen day over ${part}`, text, mix(WHITE, c(part), white), 4.5);
          check(`focus on ${part}`, rgb(fixed['chrome-focus']), c(part), 3);
        }
        // The words of Today stand on the nearer tones of the picture (lib/scenes.test.ts), on the water,
        // and in the picture that is only sky on its lower half
        const far = scheme === 'light' ? c('s3') : mix(c('s3'), c('r2'), 0.3);
        const grounds = { r2: c('r2'), 'r2 in the haze': mix(far, c('r2'), 0.4), r3: c('r3'), water: mix(c('s2'), c('bg'), scheme === 'light' ? 0.46 : 0.62), sky: c('s2') };
        for (const [ground, colour] of Object.entries(grounds)) {
          check(`text on ${ground}`, text, colour, 4.5);
          check(`quiet text on ${ground}`, lit, colour, 4.5);
        }
        // The clock of an installed app is white, on 78 % of the deep end of the sky at least
        check('the clock', WHITE, mix(c('zenith'), c('s1'), 0.78), 3);
        // Words and signs on the light of a button, at both of its ends
        check('words on a button, one end', onLit, c('lit-1'), 4.5);
        check('words on a button, the other', onLit, c('lit-2'), 4.5);
        expect(failed).toEqual([]);
      });
    }
  });
}
