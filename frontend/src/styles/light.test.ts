/*
 * The four skies of light.css: text and controls on every surface they can stand on. The shared
 * test next to this one only knows the values in theme.css, those of the evening.
 */
import { describe, expect, it } from 'vitest';
import theme from './theme.css?raw';
import light from './light.css?raw';

type Colour = [number, number, number];
const roles = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1], d[2].trim()]));
const fixed = roles(theme.match(/:root\s*\{([^}]*)\}/)![1]);
const lit = light.match(/--muted-lit: (#\w{6});/)![1];
const skies = Object.fromEntries([...light.matchAll(/:root\[data-sky="(\w+)"\]\s*\{([^}]*)\}/g)].map((m) => [m[1], roles(m[2])]));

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

describe('the four skies', () => {
  it('has all four', () => {
    expect(Object.keys(skies).sort()).toEqual(['day', 'evening', 'morning', 'night']);
  });

  it('starts from the colours the shared theme test has checked', () => {
    expect(fixed.bg).toBe(skies.evening.bg);
  });

  for (const [name, sky] of Object.entries(skies)) {
    it(`can be read: ${name}`, () => {
      const [bg, glass, glass2, a1, a2] = [sky.bg, sky.glass, sky.glass2, sky.a1, sky.a2].map(rgb);
      const sun = sky.sun.split(' ').map(Number) as Colour;
      const dark = rgb('#17110b');
      const surfaces: Record<string, Colour> = {
        bg,
        glow: mix(sun, bg, 0.13),
        glass,
        glass2,
        // The brightest corner of a tile, where its glow stands, and a list in a sheet
        lit: mix(sun, glass, 0.17),
        sheet: mix([255, 255, 255], glass, 0.06),
        head: mix(sun, glass, 0.3),
        // The row of days on the sky, the chosen one brighter
        sky: mix([255, 255, 255], rgb(sky.s2), 0.17),
      };
      const failed: string[] = [];
      const check = (label: string, colour: Colour, on: Colour, least: number) => {
        const ratio = contrast(colour, on);
        if (ratio < least) failed.push(`${label}: ${ratio.toFixed(2)} < ${least}`);
      };
      for (const [surface, colour] of Object.entries(surfaces)) {
        check(`text on ${surface}`, rgb(fixed.text), colour, 4.5);
        if (surface === 'sky') continue;
        check(`muted on ${surface}`, rgb(surface === 'head' ? lit : fixed.muted), colour, 4.5);
        check(`accent on ${surface}`, a1, colour, 4.5);
        if (surface !== 'head') check(`danger on ${surface}`, rgb(fixed['danger-text']), colour, 4.5);
        check(`focus on ${surface}`, rgb(fixed.focus), colour, 3);
        check(`mark on ${surface}`, a2, colour, 3);
        if (surface !== 'head') check(`empty tick on ${surface}`, mix([255, 255, 255], colour, 0.5), colour, 3);
      }
      // Dark words and signs on the light of a button, at both of its ends
      check('dark on a1', dark, a1, 4.5);
      check('dark on a2', dark, a2, 4.5);
      expect(failed).toEqual([]);
    });
  }
});
