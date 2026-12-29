/**
 * @file src/engine/__tests__/imageContour.test.ts
 * @description Contorno de la figura de una imagen contra la figura dibujada: las cuatro reglas (opacidad de la figura, corte a
 * la mitad, refuerzo de rayas finas y descarte de partes sueltas), el ancho de los trazos, las sombras y lo que avisa el panel.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { summarizeFigure, traceFigure } from '../imageContour';
import { initManifoldEngine } from '../manifoldKernel';
import { drawLayers, ringArea, shapes, type Canvas, type Layer } from './figureDrawing';

const N = 140;
let S: ReturnType<typeof shapes>;
beforeAll(async () => {
  S = shapes(await initManifoldEngine());
});

const image = (layers: Layer[], canvas: Partial<Canvas> = {}) => {
  const { w, h } = { w: N, h: N, ...canvas };
  return { rgba: drawLayers(layers, { w, h, ...canvas }), pixelWidth: w, pixelHeight: h };
};
/** Imagen con un tono y un alfa por punto. */
const pixels = (at: (x: number, y: number) => readonly [tone: number, alpha: number]) => {
  const rgba = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const [tone, alpha] = at(i % N, Math.floor(i / N));
    rgba.set([tone, tone, tone, alpha], i * 4);
  }
  return { rgba, pixelWidth: N, pixelHeight: N };
};
/** El contorno, en puntos y con Y hacia abajo, como el dibujo. */
function contour(img: ReturnType<typeof image>, threshold = 128): CrossSection {
  const { rings, rows } = traceFigure(img, threshold, 256);
  return S.poly(rings.map((ring) => ring.map(([x, y]): [number, number] => [x, rows - y]).reverse()));
}
const areas = (cs: CrossSection) => cs.toPolygons().map(ringArea).sort((a, b) => b - a);
const parts = (cs: CrossSection) => areas(cs).filter((a) => a > 0).length;
const holes = (cs: CrossSection) => areas(cs).filter((a) => a < 0).length;
/** Superficie del contorno sobre la dibujada, menos 1. */
const areaError = (cs: CrossSection, drawn: CrossSection) => cs.area() / drawn.area() - 1;

describe('regla 1: la opacidad de la figura es la que alcanza una décima parte de la tinta', () => {
  it.each([0.3, 0.4, 0.7])('una figura pareja con opacidad %s sale como la opaca', (alpha) => {
    const star = S.star(70, 70, 5, 50, 24);
    expect(areaError(contour(image([{ cs: star, alpha }])), contour(image([{ cs: star }])))).toBeCloseTo(0, 2);
  });

  it('unas motas opacas no hacen desaparecer una figura tenue', () => {
    const disc = S.disc(60, 80, 40);
    const specks = Array.from({ length: 30 }, (_, i) => ({ cs: S.rect(5 + ((i * 37) % 130), (i * 53) % 24, 2, 1) }));
    const cs = contour(image([{ cs: disc, alpha: 0.4 }, ...specks]));
    expect(parts(cs)).toBe(1);
    expect(Math.abs(areaError(cs, disc))).toBeLessThan(0.01);
  });

  it('una mota opaca en la punta no recorta una «L» tenue', () => {
    const letter = S.union([S.rect(20, 20, 3, 100), S.rect(20, 117, 80, 3)]);
    const cs = contour(image([{ cs: letter, alpha: 0.4 }, { cs: S.rect(98, 118, 2, 2) }]));
    expect(cs.bounds().max[0]).toBeCloseTo(100, 0);
    expect(Math.abs(areaError(cs, letter))).toBeLessThan(0.015);
  });

  it('un contorno opaco con el relleno al 45 % decide él: sale el anillo', () => {
    const ring = S.disc(70, 70, 50).subtract(S.disc(70, 70, 45));
    const cs = contour(image([{ cs: S.disc(70, 70, 50), alpha: 0.45 }, { cs: ring }]));
    expect([parts(cs), holes(cs)]).toEqual([1, 1]);
    // El relleno está casi a la mitad: el borde de adentro se corre cerca de medio punto.
    expect(Math.abs(areaError(cs, ring))).toBeLessThan(0.15);
  });
});

describe('regla 2: el contorno pasa por la mitad de la opacidad, o por el umbral del panel', () => {
  it.each(['transparent', 'white', 'black'] as const)('disco sobre %s: el tamaño dibujado, corrido en cualquier fracción de punto', (background) => {
    for (const shift of [0, 0.25, 0.5, 0.8]) {
      const disc = S.disc(70 + shift, 70 - shift, 40);
      const cs = contour(image([{ cs: disc }], { background }));
      expect(Math.abs(areaError(cs, disc))).toBeLessThan(0.005);
      const { min, max } = cs.bounds();
      [min[0] - 30, max[0] - 110].forEach((d) => expect(Math.abs(d - shift)).toBeLessThan(0.1));
    }
  });

  it.each([300, 512, 700])('una imagen de %i puntos se reduce sin cambiar la figura', (size) => {
    const ring = S.disc(size * 0.52, size * 0.47, size * 0.3).subtract(S.disc(size * 0.52, size * 0.47, size * 0.2));
    const { rings, cols, rows } = traceFigure(image([{ cs: ring }], { w: size, h: size, background: 'white' }), 128, 256);
    expect([cols, rows]).toEqual([256, 256]);
    const cs = S.poly(rings.map((r) => r.map(([x, y]): [number, number] => [(x * size) / cols, size - (y * size) / rows]).reverse()));
    expect(cs.subtract(ring).area() + ring.subtract(cs).area()).toBeLessThan(ring.area() * 0.01);
  });

  it.each([6, 20])('una sombra difusa de %i puntos cambia la superficie a lo más 3 %%', (size) => {
    const star = S.star(70, 70, 5, 42, 20);
    const cs = contour(image([{ cs: star.translate([2, 4]), alpha: 0.4, blur: size / 2 }, { cs: star }]));
    expect(parts(cs)).toBe(1);
    expect(Math.abs(areaError(cs, star))).toBeLessThan(0.03);
  });

  it('sobre fondo opaco decide el umbral: el gris del umbral es claro y el anterior, oscuro', () => {
    const gray = (tone: number, threshold: number) => traceFigure(image([{ cs: S.rect(40, 40, 60, 60) }], { background: 'white', tone, hard: true }), threshold, 256).rings.length;
    expect([gray(99, 100), gray(100, 100), gray(100, 101)]).toEqual([1, 0, 1]);
  });

  it('dos letras separadas 2 puntos salen separadas', () => {
    const bars = S.union([S.rect(30, 30, 10, 80), S.rect(42, 30, 10, 80), S.rect(54, 30, 10, 80)]);
    for (const background of ['transparent', 'white'] as const) expect(parts(contour(image([{ cs: bars }], { background })))).toBe(3);
  });
});

describe('regla 3: una raya de menos de 2 puntos se refuerza', () => {
  /** Dos placas unidas por una raya, giradas y corridas. */
  const joined = (width: number, degrees: number, shift: number) =>
    S.rotate(S.union([S.rect(20, 40, 25, 60), S.rect(95, 40, 25, 60), S.rect(44, 70 + shift - width / 2, 52, width)]), degrees);
  const POSITIONS = [0, 11, 27, 45].flatMap((degrees) => [0, 0.25, 0.5].map((shift) => [degrees, shift]));
  /** Ancho medio del trazo que sale, en los 40 puntos del centro; `null` si se cortó. */
  const strokeWidth = (width: number, background: 'transparent' | 'white', [degrees, shift]: number[]) => {
    const cs = contour(image([{ cs: joined(width, degrees, shift) }], { background }));
    return parts(cs) === 1 ? S.rotate(cs, -degrees).intersect(S.rect(50, 50, 40, 40)).area() / 40 : null;
  };

  it.each(['transparent', 'white'] as const)('de 1 punto sobre %s: no se corta en 12 posiciones y mide hasta 1,4 puntos', (background) => {
    const widths = POSITIONS.map((position) => strokeWidth(1, background, position));
    expect(widths).not.toContain(null);
    const mean = widths.reduce<number>((sum, w) => sum + w!, 0) / widths.length;
    expect(mean).toBeGreaterThan(0.95);
    expect(mean).toBeLessThan(1.4);
  });

  it.each([2, 3, 5])('de %i puntos: el ancho dibujado, a no más de una décima', (width) => {
    for (const background of ['transparent', 'white'] as const) {
      const widths = POSITIONS.map((position) => strokeWidth(width, background, position)!);
      expect(Math.abs(widths.reduce((sum, w) => sum + w, 0) / widths.length - width)).toBeLessThan(0.1);
    }
  });

  it.each([126, 127, 128])('una raya guardada con opacidad %i no se corta', (alpha) => {
    const img = image([{ cs: joined(1, 0, 0) }]);
    for (let i = 3; i < img.rgba.length; i += 4) if (img.rgba[i] > 100 && img.rgba[i] < 150) img.rgba[i] = alpha;
    expect(parts(contour(img))).toBe(1);
  });

  it('también una separación de menos de 1 punto que cae entre dos: las placas no se pegan', () => {
    const plates = S.union([S.rect(20, 40, 49.55, 60), S.rect(70.45, 40, 49.55, 60)]);
    expect(parts(contour(image([{ cs: plates }])))).toBe(2);
  });

  it('un borde recto o en ángulo no cambia', () => {
    for (const degrees of [0, 20, 45]) {
      const plate = S.rotate(S.rect(30, 40, 80, 60), degrees);
      expect(Math.abs(areaError(contour(image([{ cs: plate }])), plate))).toBeLessThan(0.002);
    }
  });
});

describe('regla 4: una parte suelta o un agujero muy chicos no entran', () => {
  const plate = () => S.rect(20, 50, 50, 50);
  const withPart = (w: number, h: number) => contour(image([{ cs: S.union([plate(), S.rect(90, 20, w, h)]) }]));

  it.each([[1, 5], [5, 1], [2, 2]])('una de %i × %i puntos queda fuera', (w, h) => expect(parts(withPart(w, h))).toBe(1));
  it.each([[1, 6], [6, 1], [2, 3], [3, 3]])('una de %i × %i puntos entra', (w, h) => expect(parts(withPart(w, h))).toBe(2));

  it('junto a una parte grande el mínimo es el 0,2 % de ella', () => {
    // Un disco de 5.027 puntos: el mínimo es 10.
    const withStroke = (length: number) => parts(contour(image([{ cs: S.union([S.disc(60, 70, 40), S.rect(130, 60, 1, length)]) }])));
    expect([4, 9, 11, 16].map(withStroke)).toEqual([1, 1, 2, 2]);
  });

  it('en una figura muy chica el mínimo baja con ella: el punto de la «i» queda', () => {
    const letter = S.union([S.rect(8, 6, 2, 9), S.rect(8, 2, 2, 2)]);
    expect(parts(contour(image([{ cs: letter }], { w: 18, h: 18 })))).toBe(2);
  });

  it('un agujero de menos de 6 puntos se rellena y uno mayor queda', () => {
    const withHole = (w: number, h: number) => holes(contour(image([{ cs: plate().subtract(S.rect(40, 70, w, h)) }])));
    expect([withHole(1, 5), withHole(2, 2), withHole(2, 3), withHole(3, 3)]).toEqual([0, 0, 1, 1]);
  });
});

describe('fondo', () => {
  it('un marco a sangre con el centro transparente sale con su agujero, claro u oscuro', () => {
    const frame = S.rect(0, 0, N, N).subtract(S.rect(20, 20, 100, 100));
    const cs = contour(image([{ cs: frame }]));
    expect(holes(cs)).toBe(1);
    expect(areaError(cs, frame)).toBeCloseTo(0, 3);
    expect(cs.bounds()).toMatchObject({ min: [0, 0], max: [N, N] });
  });

  it('dos esquinas que se tocan quedan unidas solo si el centro es figura', () => {
    // A cobertura completa el centro vale justo la mitad: unidas.
    const corners = S.union([S.rect(40, 40, 30, 30), S.rect(70, 70, 30, 30)]);
    expect(parts(contour(image([{ cs: corners }])))).toBe(1);
    // A una décima de punto cada una, el centro queda bajo la mitad: separadas.
    const apart = S.union([S.rect(40, 40, 29.9, 29.9), S.rect(70.1, 70.1, 29.9, 29.9)]);
    expect(parts(contour(image([{ cs: apart }])))).toBe(2);
  });

  it('lo transparente es el fondo desde el 1 % de la imagen', () => {
    // Blanco opaco con un cuadrado negro y un hueco transparente de `side` × `side`, lejos del borde.
    const background = (side: number) =>
      summarizeFigure(pixels((x, y) => (x >= 90 && x < 90 + side && y >= 90 && y < 90 + side ? [0, 0] : x > 30 && x < 60 && y > 30 && y < 60 ? [0, 255] : [255, 255])), 128).transparentBackground;
    // El 1 % son 196 puntos: 13 × 13 no llega y 15 × 15 sí.
    expect([background(13), background(15)]).toEqual([false, true]);
  });

  it('en una imagen opaca el fondo es el color de la mayoría de los cuatro bordes', () => {
    const layers = [{ cs: S.rect(0, 0, N, 4) }, { cs: S.disc(70, 80, 30) }];
    expect(parts(contour(image(layers, { background: 'white' })))).toBe(2);
  });

  it('un punto justo a media cobertura no junta dos vértices del contorno', () => {
    const { rings } = traceFigure(pixels((x, y) => [0, x >= 40 && x < 80 && y >= 40 && y < 80 ? 254 : (x === 80 && y >= 40 && y < 80) ? 127 : 0]), 128, 256);
    expect(rings).toHaveLength(1);
    expect(new Set(rings[0].map(String)).size).toBe(rings[0].length);
  });
});

describe('lo que avisa el panel', () => {
  const summary = (layers: Layer[], canvas: Partial<Canvas> = {}) => {
    const { faintPartLeftOut, loosePartLeftOut } = summarizeFigure(image(layers, canvas), 128);
    return { faintPartLeftOut, loosePartLeftOut };
  };
  const none = { faintPartLeftOut: false, loosePartLeftOut: false };

  it('nada, si entra todo', () => {
    expect(summary([{ cs: S.star(70, 70, 5, 50, 24) }])).toEqual(none);
    expect(summary([{ cs: S.star(70, 70, 5, 50, 24), alpha: 0.4 }])).toEqual(none);
    expect(summary([{ cs: S.star(70, 70, 5, 50, 24) }], { background: 'white' })).toEqual(none);
  });

  it('un relleno tenue que queda fuera', () => {
    expect(summary([{ cs: S.disc(70, 70, 50), alpha: 0.45 }, { cs: S.disc(70, 70, 50).subtract(S.disc(70, 70, 45)) }])).toEqual({ ...none, faintPartLeftOut: true });
  });

  it('algo tenue se avisa desde el 2 % de la figura', () => {
    // Un disco de 5.027 puntos: el 2 % son 101.
    const withFaint = (side: number) => summary([{ cs: S.disc(60, 70, 40) }, { cs: S.rect(115, 60, side, side), alpha: 0.4 }]).faintPartLeftOut;
    expect([withFaint(9), withFaint(12)]).toEqual([false, true]);
  });

  it('una parte suelta que queda fuera, sobre transparente y sobre blanco', () => {
    const layers = [{ cs: S.disc(60, 70, 40) }, { cs: S.rect(130, 60, 1, 4) }];
    for (const background of ['transparent', 'white'] as const) expect(summary(layers, { background })).toEqual({ ...none, loosePartLeftOut: true });
  });

  it('un agujero relleno no es una parte que falte', () => {
    expect(summary([{ cs: S.rect(20, 20, 60, 60).subtract(S.rect(40, 40, 2, 2)) }])).toEqual(none);
  });
});
