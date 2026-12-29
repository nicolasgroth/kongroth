/**
 * @file src/engine/imageInput.ts
 * @description Entrada de imágenes RGBA para relieves, litofanías y cortadores: validación del
 * buffer (dimensiones enteras y `rgba.length` coherente) y lectura de la figura de siluetas y
 * cortadores: qué es fondo (lo transparente, o el color del borde) y cuánto de cada celda es figura.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { ImageTo3DOptions } from '../types/kura';
import { EngineError } from './engineErrors';

/** Lado máximo admitido de la imagen de entrada (px). */
export const MAX_IMAGE_SIDE_PX = 8192;

/** Imagen RGBA con sus dimensiones. */
export type ImageBuffer = Pick<ImageTo3DOptions, 'rgba' | 'pixelWidth' | 'pixelHeight'>;

/** Valida `pixelWidth`, `pixelHeight` y `rgba.length`; devuelve las dimensiones enteras. */
export function validateImageBuffer(options: ImageBuffer): { w: number; h: number } {
  const w = options.pixelWidth;
  const h = options.pixelHeight;
  const valid =
    Number.isInteger(w) &&
    Number.isInteger(h) &&
    w >= 2 &&
    h >= 2 &&
    w <= MAX_IMAGE_SIDE_PX &&
    h <= MAX_IMAGE_SIDE_PX &&
    options.rgba != null &&
    options.rgba.length === w * h * 4;
  if (!valid) {
    throw new EngineError('IMAGE_BUFFER_INVALID', {
      width: String(w),
      height: String(h),
      expected: Number.isFinite(w * h * 4) ? w * h * 4 : 'NaN',
      actual: options.rgba?.length ?? 0,
    });
  }
  return { w, h };
}

/** Alfa que ya se ve. Una figura que en ninguna parte llega a este alfa no se puede leer. */
const VISIBLE_ALPHA = 32;
/** Parte de la tinta que tiene que alcanzar una opacidad para ser la de la figura: así unas motas opacas no la deciden. */
const FIGURE_INK_FRACTION = 0.1;
/** Parte de la imagen que debe ser transparente, en el borde o adentro, para que eso sea el fondo. */
const MIN_TRANSPARENT_FRACTION = 0.01;
/** Cobertura por la que pasa el contorno: la mitad de la opacidad de la figura, o el umbral del panel sobre fondo opaco. */
export const CONTOUR_LEVEL = 0.5;

/** Cuánto de cada celda es figura, de 0 a 1. Las celdas van por filas desde arriba. */
export interface CoverageField {
  values: Float64Array;
  cols: number;
  rows: number;
}

/** La figura de una imagen, en la grilla pedida. */
export interface FigureReading {
  coverage: CoverageField;
  /** El fondo es lo transparente, o el color de la mayoría del borde. */
  background: 'transparent' | 'light' | 'dark';
  /** Se ve (alfa) pero no llega a la mitad de la opacidad de la figura. Solo con fondo transparente. */
  faint: (cell: number) => boolean;
}

/** Reparte `size` píxeles en `cells` celdas: en qué celda cae cada uno, qué parte de ella ocupa y qué parte de la siguiente. */
function shareOut(size: number, cells: number): { cell: Uint32Array; share: Float64Array; nextShare: Float64Array } {
  const scale = size / cells;
  const cell = new Uint32Array(size);
  const share = new Float64Array(size);
  const nextShare = new Float64Array(size);
  for (let k = 0; k < size; k++) {
    cell[k] = Math.min(cells - 1, Math.floor(k / scale));
    // El último píxel puede pasarse de la última celda por redondeo.
    const inside = cell[k] === cells - 1 ? 1 : Math.min(1, (cell[k] + 1) * scale - k);
    share[k] = inside / scale;
    nextShare[k] = (1 - inside) / scale;
  }
  return { cell, share, nextShare };
}

/** Reduce un valor por píxel a `cols` × `rows` celdas, con el promedio de lo que cubre cada una. */
function averageCells(value: (pixel: number) => number, w: number, h: number, cols: number, rows: number): Float64Array {
  const out = new Float64Array(cols * rows);
  const [across, down] = [shareOut(w, cols), shareOut(h, rows)];
  const line = new Float64Array(cols + 1);
  for (let y = 0; y < h; y++) {
    line.fill(0);
    for (let x = 0; x < w; x++) {
      const v = value(y * w + x);
      line[across.cell[x]] += v * across.share[x];
      line[across.cell[x] + 1] += v * across.nextShare[x];
    }
    const start = down.cell[y] * cols;
    for (let c = 0; c < cols; c++) out[start + c] += line[c] * down.share[y];
    if (down.nextShare[y] > 0) for (let c = 0; c < cols; c++) out[start + cols + c] += line[c] * down.nextShare[y];
  }
  return out;
}

/** La mayor opacidad que alcanza al menos una décima parte de la tinta (la suma de los alfas). */
function figureAlpha(alpha: Float64Array): number {
  const inkAt = new Float64Array(256);
  let total = 0;
  for (const a of alpha) {
    inkAt[Math.round(a)] += a;
    total += a;
  }
  let level = 255;
  for (let ink = inkAt[level]; level > 0 && ink < total * FIGURE_INK_FRACTION; ink += inkAt[level]) level--;
  return Math.max(level, 2 * VISIBLE_ALPHA);
}

/** Celdas del borde de la grilla, una vez cada una. */
function* borderCells(cols: number, rows: number): Generator<number> {
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols;
    if (x === 0 || x === cols - 1 || i < cols || i >= cols * (rows - 1)) yield i;
  }
}

/**
 * Lee la figura de la imagen: decide el fondo y cuánto de cada celda es figura.
 *
 * El fondo es lo transparente, y la figura todo lo opaco, si lo transparente llega al 1 % de la imagen, toque el borde o no
 * (un ícono de esquinas redondeadas, un marco con el centro transparente). «Opaco» se mide contra la opacidad de la
 * figura, así una figura pareja al 40 % sale completa y una sombra queda fuera. Si casi no hay transparencia, decide la
 * mayoría del borde: si es clara, la figura es lo oscuro; si es oscura, lo claro, y `invert` invierte esa decisión. Un
 * píxel transparente nunca es figura, con o sin `invert`.
 */
export function readFigure(
  image: ImageBuffer & Partial<Pick<ImageTo3DOptions, 'invert'>>,
  threshold: number,
  maxGrid = MAX_IMAGE_SIDE_PX
): FigureReading {
  const { w, h } = validateImageBuffer(image);
  const { rgba } = image;
  const [cols, rows] = [Math.min(w, maxGrid), Math.min(h, maxGrid)];
  const average = (value: (pixel: number) => number) => averageCells(value, w, h, cols, rows);

  const alpha = average((i) => rgba[i * 4 + 3]);
  const opacity = figureAlpha(alpha);
  const opaque = alpha.map((a) => Math.min(1, a / opacity));
  const onTransparent = (): FigureReading => ({
    coverage: { values: opaque, cols, rows },
    background: 'transparent',
    faint: (cell) => alpha[cell] >= VISIBLE_ALPHA && opaque[cell] < CONTOUR_LEVEL,
  });
  const transparentCells = opaque.reduce((count, o) => (o < CONTOUR_LEVEL ? count + 1 : count), 0);
  if (transparentCells >= cols * rows * MIN_TRANSPARENT_FRACTION) return onTransparent();

  // Entre el gris del umbral y el anterior: el umbral mismo cuenta como claro.
  const limit = threshold - 0.5;
  /** Luz de cada celda, multiplicada por lo opaca que es. */
  const light = average((i) => {
    const p = i * 4;
    return Math.min(1, rgba[p + 3] / opacity) * (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
  });
  let borderVotes = 0;
  for (const i of borderCells(cols, rows)) if (opaque[i] >= CONTOUR_LEVEL) borderVotes += light[i] / opaque[i] >= limit ? 1 : -1;
  const background = borderVotes >= 0 ? 'light' : 'dark';
  const figureIsDark = (background === 'light') !== Boolean(image.invert);
  const values = light.map((l, i) => {
    // Lo poco transparente que haya cuenta como fondo.
    const v = l + (1 - opaque[i]) * (figureIsDark ? 255 : 0);
    const lightness = v < limit ? CONTOUR_LEVEL * (v / limit) : 1 - CONTOUR_LEVEL * ((255 - v) / (255 - limit));
    return figureIsDark ? 1 - lightness : lightness;
  });
  // Una placa de un solo color con un agujero chico: por color no hay figura, así que es lo opaco.
  if (transparentCells > 0 && !values.some((v) => v >= CONTOUR_LEVEL)) return onTransparent();
  return { coverage: { values, cols, rows }, background, faint: () => false };
}
