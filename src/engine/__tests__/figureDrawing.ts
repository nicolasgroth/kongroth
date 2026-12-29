/**
 * @file src/engine/__tests__/figureDrawing.ts
 * @description Dibujos con figura conocida para probar Silueta y Cortador: formas vectoriales en puntos de imagen (Y hacia
 * abajo) y la imagen RGBA que deja cada una, con borde suavizado o duro, opacidad, difuminado y fondo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, ManifoldToplevel, SimplePolygon } from 'manifold-3d';

/** Capa del dibujo, de atrás hacia adelante. */
export interface Layer {
  cs: CrossSection;
  /** Opacidad de 0 a 1; por defecto 1. */
  alpha?: number;
  /** Difuminado gaussiano, en puntos (una sombra). */
  blur?: number;
  /** No es parte de la figura: sombra, mancha o relleno tenue. */
  notFigure?: boolean;
}

export type Background = 'transparent' | 'white' | 'black';

/** Formas en puntos de imagen. Los objetos de Manifold viven lo que dura la prueba. */
export function shapes(wasm: ManifoldToplevel) {
  const poly = (p: SimplePolygon | SimplePolygon[], rule: 'NonZero' | 'Positive' = 'NonZero') => wasm.CrossSection.ofPolygons(p, rule);
  const rect = (x: number, y: number, w: number, h: number) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  return {
    poly,
    rect,
    disc: (x: number, y: number, r: number) => wasm.CrossSection.circle(r, 96).translate([x, y]),
    union: (list: CrossSection[]) => wasm.CrossSection.union(list),
    /** Trazo recto de ancho `t` con las puntas cortadas a escuadra. */
    stroke: (x0: number, y0: number, x1: number, y1: number, t: number) => {
      const l = Math.hypot(x1 - x0, y1 - y0);
      const [nx, ny] = [(-(y1 - y0) / l) * (t / 2), ((x1 - x0) / l) * (t / 2)];
      return poly([[x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny]]);
    },
    rotate: (cs: CrossSection, degrees: number, cx = 70, cy = 70) => cs.translate([-cx, -cy]).rotate(degrees).translate([cx, cy]),
    /** Estrella de `tips` puntas. */
    star: (cx: number, cy: number, tips: number, outer: number, inner: number) =>
      poly(Array.from({ length: tips * 2 }, (_, i) => {
        const [r, a] = [i % 2 ? inner : outer, (i * Math.PI) / tips];
        return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as [number, number];
      })),
  };
}

const ROWS = 16;

/** Parte de cada punto que cubre la forma: exacta en X y con 16 filas por punto en Y. `hard`: todo o nada, por el centro. */
export function coverageOf(cs: CrossSection, w: number, h: number, hard = false): Float64Array {
  const out = new Float64Array(w * h);
  const perPoint = hard ? 1 : ROWS;
  const crossings: Array<Array<[x: number, turn: number]>> = Array.from({ length: h * perPoint }, () => []);
  for (const ring of cs.toPolygons()) {
    ring.forEach(([xb, yb], i) => {
      const [xa, ya] = ring[(i + ring.length - 1) % ring.length];
      if (ya === yb) return;
      const [x0, y0, x1, y1] = ya < yb ? [xa, ya, xb, yb] : [xb, yb, xa, ya];
      for (let k = Math.max(0, Math.ceil(y0 * perPoint - 0.5)); k < h * perPoint && (k + 0.5) / perPoint < y1; k++) {
        crossings[k].push([x0 + (((k + 0.5) / perPoint - y0) / (y1 - y0)) * (x1 - x0), ya < yb ? 1 : -1]);
      }
    });
  }
  crossings.forEach((row, k) => {
    row.sort((a, b) => a[0] - b[0]);
    const y = Math.floor(k / perPoint);
    let winding = 0;
    for (let i = 0; i + 1 < row.length; i++) {
      winding += row[i][1];
      if (winding === 0) continue;
      const [from, to] = [Math.max(0, row[i][0]), Math.min(w, row[i + 1][0])];
      if (hard) for (let x = Math.max(0, Math.ceil(from - 0.5)); x < w && x + 0.5 < to; x++) out[y * w + x] = 1;
      else for (let x = Math.floor(from); x < to; x++) out[y * w + x] += Math.max(0, Math.min(to, x + 1) - Math.max(from, x)) / ROWS;
    }
  });
  return out;
}

function gaussian(field: Float64Array, w: number, h: number, sigma: number): Float64Array {
  const reach = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((a, b) => a + b, 0);
  let from = field;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const to = new Float64Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let i = -reach; i <= reach; i++) {
      const [sx, sy] = [x + i * dx, y + i * dy];
      if (sx >= 0 && sy >= 0 && sx < w && sy < h) to[y * w + x] += (from[sy * w + sx] * kernel[i + reach]) / sum;
    }
    from = to;
  }
  return from;
}

export interface Canvas {
  w: number;
  h: number;
  background?: Background;
  /** Sin suavizado de borde. */
  hard?: boolean;
  /** Claridad de la tinta (0 a 255) sobre blanco. */
  tone?: number;
}

/** Imagen RGBA del dibujo. La media cobertura exacta queda en 127, como la guarda Chrome. */
export function drawLayers(layers: readonly Layer[], { w, h, background = 'transparent', hard = false, tone = 0 }: Canvas): Uint8ClampedArray {
  const opacity = new Float64Array(w * h);
  for (const layer of layers) {
    let cover = coverageOf(layer.cs, w, h, hard);
    if (layer.blur) cover = gaussian(cover, w, h, layer.blur);
    cover.forEach((c, i) => {
      const a = Math.min(1, c) * (layer.alpha ?? 1);
      opacity[i] = a + opacity[i] * (1 - a);
    });
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  opacity.forEach((o, i) => {
    const v = Math.ceil(o * 255 - 0.5000001);
    if (background !== 'transparent') rgba.fill(background === 'white' ? 255 - v * (1 - tone / 255) : v, i * 4, i * 4 + 3);
    rgba[i * 4 + 3] = background === 'transparent' ? v : 255;
  });
  return rgba;
}

/** Superficie con signo de un anillo. */
export const ringArea = (ring: SimplePolygon): number =>
  ring.reduce((sum, [x, y], i) => {
    const [px, py] = ring[(i + ring.length - 1) % ring.length];
    return sum + px * y - x * py;
  }, 0) / 2;

/** Partes y agujeros de más de `min` de superficie. */
export function countRings(cs: CrossSection, min: number): { parts: number; holes: number } {
  const areas = cs.toPolygons().map(ringArea);
  return { parts: areas.filter((a) => a > min).length, holes: areas.filter((a) => a < -min).length };
}

export const perimeterOf = (cs: CrossSection): number =>
  cs.toPolygons().reduce((sum, ring) => sum + ring.reduce((s, [x, y], i) => {
    const [px, py] = ring[(i + ring.length - 1) % ring.length];
    return s + Math.hypot(x - px, y - py);
  }, 0), 0);
