/**
 * @file src/engine/__tests__/imageFigureSize.test.ts
 * @description Silueta y cortador desde una imagen: la pieza tiene la forma y el tamaño de la figura dibujada. Trazos y
 * texto con borde suavizado miden lo mismo sobre transparente que sobre blanco, un trazo fino no se corta, una sombra
 * difusa queda fuera, un marco a sangre sale con su agujero y una figura semitransparente pareja sale completa. Las
 * medidas se toman en la malla entregada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { ImageTo3DOptions, MeshData } from '../../types/kura';
import { generateSilhouetteOrCutterFromImage } from '../generators';
import { computeMeshStats } from '../primitives';
import { diagnoseMesh } from '../repair/meshDiagnose';
import { shellCount } from './geometryTestUtils';

/** Distancia con signo a la figura, en píxeles: negativa adentro. */
type Figure = (x: number, y: number) => number;
interface DrawOptions { width?: number; height?: number; ink?: number; opacity?: number; shadowPx?: number }

const MODES = ['silhouette', 'cutter'] as const;
const BACKGROUNDS = [['transparente', null], ['blanco', 255]] as const;
const WALL_MM = 1.4;
/** Pared más pestaña a cada lado del cortador. */
const CUTTER_MARGIN_MM = WALL_MM + 3;
const SHADOW_ALPHA = 0.4;

const box = (x0: number, y0: number, x1: number, y1: number, r = 0): Figure => (x, y) => {
  const qx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
  const qy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const segment = (ax: number, ay: number, bx: number, by: number, width: number): Figure => (x, y) => {
  const [ex, ey] = [bx - ax, by - ay];
  const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(x - ax - ex * u, y - ay - ey * u) - width / 2;
};
const union = (...parts: Figure[]): Figure => (x, y) => Math.min(...parts.map((part) => part(x, y)));
const inverse = (figure: Figure): Figure => (x, y) => -figure(x, y);

/** Dibuja la figura con borde suavizado de 1 px sobre transparente (`null`) o sobre un gris opaco. */
function draw(figure: Figure, background: number | null, o: DrawOptions = {}): Pick<ImageTo3DOptions, 'rgba' | 'pixelWidth' | 'pixelHeight'> {
  const { width = 140, height = 140, ink = 0, opacity = 1, shadowPx = 0 } = o;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = figure(x + 0.5, y + 0.5);
      const shape = Math.max(0, Math.min(1, 0.5 - d)) * opacity;
      const shadow = shadowPx ? SHADOW_ALPHA * Math.max(0, 1 - Math.max(0, d) / shadowPx) : 0;
      const alpha = shape + shadow * (1 - shape);
      const color = alpha > 0 ? (ink * shape) / alpha : 0;
      const gray = background === null ? color : background + (color - background) * alpha;
      rgba.set([gray, gray, gray, background === null ? Math.round(alpha * 255) : 255], (y * width + x) * 4);
    }
  }
  return { rgba, pixelWidth: width, pixelHeight: height };
}

/** Números al azar repetibles entre 0 y 1. */
function randomFrom(seed: number): () => number {
  let state = seed * 2654435761;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return (state >>> 0) / 4294967296;
  };
}

const make = (image: ReturnType<typeof draw>, shapeMode: (typeof MODES)[number], patch: Partial<ImageTo3DOptions> = {}): Promise<MeshData> =>
  generateSilhouetteOrCutterFromImage({
    name: 'figura', ...image, widthMm: 70, depthMm: (70 * image.pixelHeight) / image.pixelWidth, baseThicknessMm: 2, reliefHeightMm: 12,
    invert: false, smoothing: 0, threshold: 128, cutterWallMm: WALL_MM, shapeMode, ...patch,
  });

function expectPrintable(mesh: MeshData): void {
  const { closed, boundaryEdges, nonManifoldEdges } = diagnoseMesh(mesh);
  expect({ closed, boundaryEdges, nonManifoldEdges }).toEqual({ closed: true, boundaryEdges: 0, nonManifoldEdges: 0 });
}

/** Posiciones X donde la recta z = `z`, y = 1 mm cruza la superficie de la malla. */
function crossings(mesh: MeshData, z: number): number[] {
  const { positions: p, indices } = mesh;
  const out: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => { const i = indices[t + k] * 3; return [p[i], p[i + 1] - 1, p[i + 2] - z]; });
    const w = [0, 1, 2].map((k) => { const [a, b] = [v[(k + 1) % 3], v[(k + 2) % 3]]; return a[1] * b[2] - a[2] * b[1]; });
    const sum = w[0] + w[1] + w[2];
    if (sum !== 0 && w.every((c) => c / sum > 0)) out.push((w[0] * v[0][0] + w[1] * v[1][0] + w[2] * v[2][0]) / sum);
  }
  return out.sort((a, b) => a - b);
}

/** Ancho en píxeles del trazo vertical central: en la silueta es material; en el cortador, el hueco entre sus paredes. */
async function strokeWidthPx(image: ReturnType<typeof draw>, shapeMode: (typeof MODES)[number], figureWidthPx: number): Promise<number> {
  const mesh = await make(image, shapeMode);
  expectPrintable(mesh);
  const x = crossings(mesh, 0.013);
  expect(x).toHaveLength(shapeMode === 'silhouette' ? 2 : 4);
  const mmPerPx = (70 - (shapeMode === 'cutter' ? 2 * CUTTER_MARGIN_MM : 0)) / figureWidthPx;
  return (x[x.length / 2] - x[x.length / 2 - 1]) / mmPerPx;
}

describe('trazo con borde suavizado: el ancho es el dibujado, sobre transparente y sobre blanco', () => {
  /** Una «I» con remates de 100 px de ancho, que fijan la escala, y un trazo vertical del ancho pedido. */
  const letterI = (width: number, offset: number) =>
    union(box(20, 20, 120, 30), box(20, 110, 120, 120), box(70 + offset - width / 2, 20, 70 + offset + width / 2, 120));

  for (const shapeMode of MODES) {
    for (const width of [3, 5, 9]) {
      it.each([0.2, 0.5, 0.7])(`${shapeMode}, trazo de ${width} px corrido %s px`, async (offset) => {
        const measured: number[] = [];
        for (const [, background] of BACKGROUNDS) measured.push(await strokeWidthPx(draw(letterI(width, offset), background), shapeMode, 100));
        // Menos de medio píxel a cada lado.
        for (const w of measured) expect(Math.abs(w - width)).toBeLessThan(1);
        expect(Math.abs(measured[0] - measured[1])).toBeLessThan(0.1);
      });
    }
  }
});

describe('trazo en coordenada entera: el navegador guarda la media cobertura como 127', () => {
  /** Rectángulos de alfa fijo [x, y, ancho, alto, alfa], sobre transparente o sobre blanco. */
  const paint = (rects: number[][], background: number | null) => {
    const { rgba, ...size } = draw(() => 1, null);
    for (const [x0, y0, w, h, alpha] of rects) {
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = (y * size.pixelWidth + x) * 4;
          rgba[i + 3] = Math.max(rgba[i + 3], alpha);
        }
      }
    }
    if (background !== null) {
      for (let i = 0; i < rgba.length; i += 4) rgba.set([...Array(3).fill(background - rgba[i + 3]), 255], i);
    }
    return { rgba, ...size };
  };
  const plates = [[15, 40, 35, 60, 255], [90, 40, 35, 60, 255]];
  /** Una «L» de 3 px de ancho: 2 px llenos y medio a cada lado. */
  const elbow = [[18, 20, 4, 102, 127], [18, 118, 102, 4, 127], [19, 20, 2, 101, 255], [19, 119, 101, 2, 255]];

  for (const [name, background] of BACKGROUNDS) {
    it.each(MODES)(`${name}, %s: una raya de 1 px que une dos placas no desaparece`, async (shapeMode) => {
      const mesh = await make(paint([...plates, [45, 69, 50, 2, 127]], background), shapeMode);
      expect(await shellCount(mesh)).toBe(1);
      expectPrintable(mesh);
    });
  }

  it.each(MODES)('%s: una mancha suave más opaca que la figura no corta la raya que une dos placas', async (shapeMode) => {
    // Todo al 47 %; la raya, a media cobertura; la mancha, de 2 px, al 65 %.
    const faint = [...plates.map(([x, y, w, h]) => [x, y, w, h, 120]), [45, 69, 50, 2, 60]];
    const mesh = await make(paint([...faint, [70, 20, 1, 2, 166]], null), shapeMode);
    expect(await shellCount(mesh)).toBe(1);
  });

  it.each(MODES)('%s: una línea tenue sale igual con una mota opaca suelta que sin ella', async (shapeMode) => {
    const line = [20, 69, 90, 2, 102];
    const clean = computeMeshStats(await make(paint([line], null), shapeMode)).volumeMm3;
    for (const speck of [[60, 90, 1, 4, 255], [30, 120, 2, 2, 255]]) {
      expect(computeMeshStats(await make(paint([line, speck], null), shapeMode)).volumeMm3).toBeCloseTo(clean, 1);
    }
    // Una mancha de 3 × 3 px ya es parte de la figura.
    const long = [20, 69, 100, 3, 102];
    expect(await shellCount(await make(paint([long, [60, 20, 3, 3, 255]], null), shapeMode))).toBe(2);
  });

  it.each(MODES)('%s: un trazo de 3 px mide lo mismo sobre transparente que sobre blanco', async (shapeMode) => {
    const [clear, white] = [await make(paint(elbow, null), shapeMode), await make(paint(elbow, 255), shapeMode)];
    expect(computeMeshStats(clear).volumeMm3).toBeCloseTo(computeMeshStats(white).volumeMm3, 0);
  });
});

describe('texto', () => {
  /** «KA» con trazos del ancho pedido. */
  const text = (width: number) => union(
    segment(20, 20, 20, 60, width), segment(20, 40, 44, 20, width), segment(20, 40, 44, 60, width),
    segment(60, 60, 78, 20, width), segment(78, 20, 96, 60, width), segment(67, 45, 89, 45, width),
  );
  const letters = (background: number | null, width: number) => draw(text(width), background, { width: 116, height: 80 });

  it.each(MODES)('%s: la misma pieza sobre transparente que sobre blanco', async (shapeMode) => {
    const [onClear, onWhite] = await Promise.all(BACKGROUNDS.map(async ([, bg]) => make(letters(bg, 4), shapeMode)));
    expectPrintable(onClear);
    const [a, b] = [computeMeshStats(onClear), computeMeshStats(onWhite)];
    a.dimensionsMm.forEach((d, k) => expect(Math.abs(d - b.dimensionsMm[k])).toBeLessThan(0.3));
    expect(Math.abs(a.volumeMm3 / b.volumeMm3 - 1)).toBeLessThan(0.02);
  });

  it.each(BACKGROUNDS)('trazos de 1,1 px sobre %s: las letras no se cortan', async (_label, background) => {
    const mesh = await make(letters(background, 1.1), 'silhouette');
    expectPrintable(mesh);
    expect(await shellCount(mesh)).toBe(2);
  });

  it('un trazo de 1 px junto a una parte gruesa no desaparece', async () => {
    const mesh = await make(draw(union(box(15, 30, 55, 110, 5), box(50, 70, 130, 71)), null), 'silhouette');
    expectPrintable(mesh);
    // 115 px de ancho por 80 de alto; sin el trazo la pieza sería más alta que ancha.
    const [w, , d] = computeMeshStats(mesh).dimensionsMm;
    expect(d / w).toBeCloseTo(80 / 115, 1);
  });

  it('una rejilla de 256 px con trazos de 1 px sale entera, en un solo cuerpo', async () => {
    const lattice: Figure = (x, y) => (Math.floor(x) % 9 === 4 || Math.floor(y) % 9 === 4 ? -1 : 1);
    const mesh = await make(draw(lattice, null, { width: 256, height: 256 }), 'silhouette');
    expectPrintable(mesh);
    expect(await shellCount(mesh)).toBe(1);
  });

  it('un trazo fino no deja áspero el contorno de lo demás', async () => {
    const disc: Figure = (x, y) => Math.hypot(x - 70, y - 60) - 45;
    /** Largo del contorno de la mitad de arriba del disco, en radios. */
    const upperArc = async (figure: Figure) => {
      const { positions: p, indices } = await make(draw(figure, null), 'silhouette');
      const { dimensionsMm } = computeMeshStats({ positions: p, indices });
      const radius = dimensionsMm[0] / 2;
      let length = 0;
      for (let t = 0; t < indices.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const [a, b, c] = [0, 1, 2].map((q) => indices[t + ((k + q) % 3)] * 3);
          // Arista de la base de una cara lateral.
          if (Math.abs(p[a + 1]) > 1e-4 || Math.abs(p[b + 1]) > 1e-4 || p[c + 1] < 1) continue;
          if ((p[a + 2] + p[b + 2]) / 2 < radius - dimensionsMm[2] / 2) length += Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2]);
        }
      }
      return length / radius;
    };
    const withStroke = await upperArc(union(disc, box(25, 125, 115, 126), box(70, 100, 71, 126)));
    expect(Math.abs(withStroke / (await upperArc(disc)) - 1)).toBeLessThan(0.02);
  });

  it('un trazo que une dos partes no se corta, aunque en la misma imagen desaparezca un punto suelto', async () => {
    const joined = union(box(10, 10, 40, 130), box(47, 10, 130, 60), box(40, 30, 47, 31));
    expect(await shellCount(await make(draw(joined, null), 'silhouette'))).toBe(1);
    expect(await shellCount(await make(draw(union(joined, box(80, 90, 81, 91)), null), 'silhouette'))).toBe(1);
  });

  it.each([6, 8, 20])('un rayo de 1 px de ancho y %i px de largo pegado a una placa conserva su largo', async (length) => {
    // La placa mide 80 px de ancho en 70 mm y 40 px de alto.
    const { dimensionsMm } = computeMeshStats(await make(draw(union(box(30, 60, 110, 100), box(70, 60 - length, 71, 61)), null), 'silhouette'));
    expect(Math.abs((dimensionsMm[2] * 80) / 70 - (40 + length))).toBeLessThan(1);
  });

  it('un trazo devuelto se funde con la placa que toca: mide 1 px y no deja un borde picado', async () => {
    const plate = box(20, 60, 120, 100);
    const ray = await make(draw(union(plate, box(70, 20, 71, 61)), null), 'silhouette');
    // 100 px son 70 mm y la pieza mide 80 px de alto: 4 px sobre la placa.
    const x = crossings(ray, (36 - 40) * 0.7);
    expect(Math.abs((x[1] - x[0]) / 0.7 - 1)).toBeLessThan(0.04);
    const diagonal: Figure = (px, py) => (Math.floor(px) + Math.floor(py) === 130 && py > 20 && py < 61 ? -1 : 1);
    // Sin margen alrededor de lo devuelto son unos 900 triángulos.
    expect((await make(draw(union(plate, diagonal), null), 'silhouette')).indices.length / 3).toBeLessThan(300);
  });

  it.each(BACKGROUNDS)('una cara con un bigote de 1,15 px sobre %s es una sola pieza', async (_label, background) => {
    const face = union(segment(70.66, 81.35, 70.67, 81.35, 80), segment(10.66, 96.35, 45.66, 93.35, 1.15));
    expect(await shellCount(await make(draw(face, background), 'silhouette'))).toBe(1);
  });

  it('una diagonal de píxeles que se tocan en las esquinas conserva su grosor en cada unión', async () => {
    const diagonal: Figure = (x, y) => (Math.floor(x) === Math.floor(y) && x > 20 && x < 120 ? -1 : 1);
    // 100 px son 70 mm: z = 0 es la esquina entre dos píxeles.
    const x = crossings(await make(draw(union(diagonal, box(90, 25, 115, 45)), null), 'silhouette'), 0.007);
    expect(x).toHaveLength(2);
    expect(x[1] - x[0]).toBeGreaterThan(0.5 * 0.7);
  });

  it.each(BACKGROUNDS)('60 rayas de 1 px en cualquier ángulo sobre %s, entre dos manchas: ninguna se corta', async (_label, background) => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = randomFrom(seed);
      const [angle, cx, cy] = [random() * Math.PI, 69 + random() * 2, 69 + random() * 2];
      const [ux, uy] = [45 * Math.cos(angle), 45 * Math.sin(angle)];
      const [a, b] = [[cx - ux, cy - uy], [cx + ux, cy + uy]];
      const image = draw(union(segment(a[0], a[1], b[0], b[1], 1), ...[a, b].map(([x, y]) => segment(x, y, x + 0.01, y, 16))), background);
      expect(await shellCount(await make(image, 'silhouette')), `semilla ${seed}`).toBe(1);
    }
  }, 60_000);
});

describe('figura semitransparente y sombra', () => {
  const badge = box(35, 45, 105, 95, 12);

  it.each(MODES)('%s: una figura pareja al 40 % sale completa, como la opaca', async (shapeMode) => {
    const [faint, solid] = await Promise.all([0.4, 1].map(async (opacity) => computeMeshStats(await make(draw(badge, null, { opacity }), shapeMode))));
    faint.dimensionsMm.forEach((d, k) => expect(d).toBeCloseTo(solid.dimensionsMm[k], 1));
    expect(Math.abs(faint.volumeMm3 / solid.volumeMm3 - 1)).toBeLessThan(0.01);
  });

  describe.each(MODES)('%s: un cuadrado de 60 px al 40 % con algo opaco sale entero', (shapeMode) => {
    const square = draw(box(40, 40, 100, 100), null, { opacity: 0.4 });
    it.each([['un píxel', 1, 1], ['una mancha de 2 × 2 px', 2, 2], ['una raya de 1 × 4 px', 1, 4], ['una raya de 4 × 1 px', 4, 1]])('%s', async (_label, w, h) => {
      const plain = computeMeshStats(await make(square, shapeMode));
      // Suelto y adentro no cambia nada; pegado por fuera es parte del dibujo y sobresale lo que mide.
      for (const [x, y, sticksOut] of [[120, 20, 0], [70, 70, 0], [70, 40 - h, h]]) {
        const rgba = square.rgba.slice();
        for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) rgba[(py * 140 + px) * 4 + 3] = 255;
        const mesh = await make({ ...square, rgba }, shapeMode);
        expectPrintable(mesh);
        const [width, , depth] = computeMeshStats(mesh).dimensionsMm;
        const margin = shapeMode === 'cutter' ? 2 * CUTTER_MARGIN_MM : 0;
        const depthPx = ((depth - margin) / (width - margin)) * 60;
        const label = `en ${x}, ${y}`;
        if (!sticksOut) expect(computeMeshStats(mesh).volumeMm3 / plain.volumeMm3, label).toBeCloseTo(1, 2);
        else expect(Math.abs(depthPx - 60 - sticksOut), label).toBeLessThan(0.6);
      }
    });
  });

  it('una figura casi invisible se rechaza con el motivo', async () => {
    await expect(make(draw(badge, null, { opacity: 0.08 }), 'silhouette')).rejects.toMatchObject({ code: 'IMAGE_NO_FOREGROUND' });
  });

  for (const [label, background] of BACKGROUNDS) {
    for (const shapeMode of MODES) {
      it.each([10, 20, 30])(`${shapeMode} sobre ${label}: la sombra de %i px queda fuera`, async (shadowPx) => {
        const [plain, shaded] = await Promise.all([0, shadowPx].map(async (px) => {
          const mesh = await make(draw(badge, background, { shadowPx: px }), shapeMode);
          expectPrintable(mesh);
          return computeMeshStats(mesh);
        }));
        // La figura mide 70 px de ancho en 70 mm: medio píxel son 0,5 mm.
        shaded.dimensionsMm.forEach((d, k) => expect(Math.abs(d - plain.dimensionsMm[k])).toBeLessThan(0.5));
        expect(Math.abs(shaded.volumeMm3 / plain.volumeMm3 - 1)).toBeLessThan(0.02);
      });
    }
  }
});

describe('marco a sangre con el centro transparente', () => {
  const frame = inverse(box(25, 25, 115, 115));

  for (const ink of [20, 250]) {
    it(`silueta, marco ${ink < 128 ? 'oscuro' : 'claro'}: sale el marco con su agujero`, async () => {
      const mesh = await make(draw(frame, null, { ink }), 'silhouette');
      expectPrintable(mesh);
      const stats = computeMeshStats(mesh);
      expect(stats.dimensionsMm[0]).toBeCloseTo(70, 1);
      expect(stats.volumeMm3 / stats.dimensionsMm[1]).toBeCloseTo(70 ** 2 - 45 ** 2, -1);
      expect(crossings(mesh, 0.013)).toHaveLength(4);
    });
    it(`cortador, marco ${ink < 128 ? 'oscuro' : 'claro'}: una pared por cada contorno`, async () => {
      const mesh = await make(draw(frame, null, { ink }), 'cutter');
      expectPrintable(mesh);
      expect(await shellCount(mesh)).toBe(2);
    });
  }

  it('un marco de dos tonos sale entero, no solo el filete', async () => {
    const image = draw(frame, null, { ink: 40 });
    const gold = box(10, 10, 130, 130);
    for (let y = 0; y < 140; y++) for (let x = 0; x < 140; x++) if (Math.abs(gold(x + 0.5, y + 0.5)) < 2) image.rgba.set([230, 200, 90, 255], (y * 140 + x) * 4);
    const stats = computeMeshStats(await make(image, 'silhouette'));
    expect(stats.volumeMm3 / stats.dimensionsMm[1]).toBeCloseTo(70 ** 2 - 45 ** 2, -1);
  });

  it('una placa de un tono con un agujero bajo el 1 % de la imagen conserva el agujero', async () => {
    const mesh = await make(draw(inverse((x, y) => Math.hypot(x - 70, y - 20) - 5), null, { ink: 40 }), 'silhouette');
    expectPrintable(mesh);
    const stats = computeMeshStats(mesh);
    expect(stats.volumeMm3 / stats.dimensionsMm[1]).toBeCloseTo(70 ** 2 - Math.PI * 2.5 ** 2, -1);
    expect(crossings(mesh, -25.013)).toHaveLength(4);
  });

  it('una imagen opaca de un solo tono sigue sin figura', async () => {
    await expect(make(draw(() => -5, null, { ink: 90 }), 'silhouette')).rejects.toMatchObject({ code: 'IMAGE_NO_FOREGROUND' });
  });
});

describe('ícono de esquinas redondeadas: la pieza sale cerrada', () => {
  for (const [label, background] of BACKGROUNDS) {
    for (const size of [64, 140, 512]) {
      it.each([0.1, 0.22, 0.4])(`sobre ${label}, ${size} px, radio %s del lado`, async (radius) => {
        for (const margin of [0, size * 0.1]) {
          const icon = box(margin, margin, size - margin, size - margin, radius * size);
          for (const shapeMode of MODES) expectPrintable(await make(draw(icon, background, { width: size, height: size, ink: 20 }), shapeMode));
        }
      });
    }
  }
});
