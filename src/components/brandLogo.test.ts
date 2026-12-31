/**
 * @file src/components/brandLogo.test.ts
 * @description Comprueba los archivos de marca: existen todos los que cita `brandAssets.ts` e `index.html`, no cargan nada
 * externo, no queda la marca anterior y cada logo claro u oscuro usa letras que se leen sobre su fondo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';
import {
  BRAND_ICON,
  BRAND_ICON_SMALL,
  BRAND_LOGOS,
  SPLASH_BACKDROP,
  SPLASH_GORILLA,
  SPLASH_LETTERING,
  SPLASH_WIREFRAME,
  type BrandLogoVariant,
} from '../brandAssets';
import { brandLogoSrc } from './BrandLogo';

const FILES = import.meta.glob('../../public/branding/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const svg = (url: string) => FILES[`../../public${url}`];
const VARIANTS = Object.keys(BRAND_LOGOS) as BrandLogoVariant[];
const THEMED = [...Object.values(BRAND_LOGOS), SPLASH_BACKDROP, SPLASH_LETTERING];

describe('archivos de marca', () => {
  it('elige la variante según el esquema', () => {
    for (const v of VARIANTS) {
      expect(brandLogoSrc(v, true)).toBe(BRAND_LOGOS[v].dark);
      expect(brandLogoSrc(v, false)).toBe(BRAND_LOGOS[v].light);
    }
  });

  it('public/branding tiene exactamente los archivos que usan la app y la página', () => {
    const cited = new Set([
      BRAND_ICON,
      BRAND_ICON_SMALL,
      SPLASH_GORILLA,
      SPLASH_WIREFRAME,
      ...THEMED.flatMap((a) => [a.light, a.dark]),
      ...[...html.matchAll(/href="(\/branding\/[^"]+)"/g)].map((m) => m[1]),
    ]);
    expect(Object.keys(FILES).map((p) => p.replace('../../public', '')).sort()).toEqual([...cited].sort());
  });

  it('los SVG no cargan nada externo ni nombran la marca anterior', () => {
    for (const [path, text] of Object.entries(FILES)) {
      expect(text, path).not.toMatch(/href=|url\((?!#)|<image|<script|@import|<style/i);
      expect(text, path).not.toMatch(/kurr?a/i);
    }
  });

  it('las letras son oscuras en el logo claro y claras en el oscuro, y el tamaño declarado es el del dibujo', () => {
    for (const v of VARIANTS) {
      expect(svg(BRAND_LOGOS[v].light), v).toContain('fill="#15191e"');
      expect(svg(BRAND_LOGOS[v].dark), v).not.toContain('#15191e');
    }
    for (const a of THEMED) {
      for (const url of [a.light, a.dark]) expect(svg(url), url).toContain(`width="${a.width}" height="${a.height}"`);
    }
  });
});
