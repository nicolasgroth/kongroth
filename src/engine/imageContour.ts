/**
 * @file src/engine/imageContour.ts
 * @description Contorno de la figura de una imagen, para siluetas y cortadores. Pasa entre los puntos, donde la cobertura
 * llega a la mitad (marching squares), así el borde suavizado de la imagen da el borde de la pieza sin alisarla después.
 * Refuerza las rayas finas para que no se corten y descarta las partes sueltas muy chicas.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { ImageTo3DOptions } from '../types/kura';
import { CONTOUR_LEVEL, readFigure, type CoverageField, type FigureReading, type ImageBuffer } from './imageInput';

type Point = [x: number, y: number];
export type Ring = Point[];

/** Una raya de menos de este ancho (celdas) no llega a cobertura completa: se compara con lo que tiene a esa distancia. */
const THIN_STROKE = 2;
/** Cuánto de esa diferencia se le suma. */
const STROKE_GAIN = 0.5;
/** Una parte suelta o un agujero de menos celdas no entra. Si toda la figura es chica, el mínimo es esta fracción de ella. */
const MIN_AREA = 6;
const MIN_AREA_SMALL_FIGURE = 0.1;
/** Una parte suelta tampoco entra si mide menos que esta fracción de la más grande. */
const MIN_PART_FRACTION = 0.002;
/** El contorno corta un octavo de celda en cada esquina: a toda parte de celdas enteras, tenga la forma que tenga, le faltan cuatro. */
const CUT_CORNERS_AREA = 0.5;

/**
 * Refuerza las rayas finas, de figura o de fondo: una raya de 1 punto que cae entre dos filas deja las dos a media cobertura,
 * y sin esto se corta o desaparece. Un punto que supera a los que tiene a dos por lado, en fila o en columna, sube; uno que
 * queda bajo ellos, baja. En el borde de una forma ancha uno de los dos lados es igual a él y nada cambia.
 */
function strengthenThinStrokes({ values, cols, rows }: CoverageField): CoverageField {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= cols || y >= rows ? 0 : values[y * cols + x]);
  const strengthened = values.map((v, i) => {
    const [x, y] = [i % cols, Math.floor(i / cols)];
    const [left, right, above, below] = [at(x - THIN_STROKE, y), at(x + THIN_STROKE, y), at(x, y - THIN_STROKE), at(x, y + THIN_STROKE)];
    const ridge = Math.max(0, v - Math.max(left, right), v - Math.max(above, below));
    const valley = Math.max(0, Math.min(left, right) - v, Math.min(above, below) - v);
    return Math.min(1, Math.max(0, v + STROKE_GAIN * (ridge - valley)));
  });
  return { values: strengthened, cols, rows };
}

const [TOP, RIGHT, BOTTOM, LEFT] = [0, 1, 2, 3];
/**
 * Tramos del contorno en el cuadro entre cuatro centros de celda, según cuáles son figura (bits: arriba izquierda 8, arriba
 * derecha 4, abajo derecha 2, abajo izquierda 1). Cada tramo va de un lado del cuadro a otro con la figura a la izquierda.
 */
const SEGMENTS: ReadonlyArray<ReadonlyArray<readonly [from: number, to: number]>> = [
  [], [[BOTTOM, LEFT]], [[RIGHT, BOTTOM]], [[RIGHT, LEFT]],
  [[TOP, RIGHT]], [[TOP, RIGHT], [BOTTOM, LEFT]], [[TOP, BOTTOM]], [[TOP, LEFT]],
  [[LEFT, TOP]], [[BOTTOM, TOP]], [[LEFT, TOP], [RIGHT, BOTTOM]], [[RIGHT, TOP]],
  [[LEFT, RIGHT]], [[BOTTOM, RIGHT]], [[LEFT, BOTTOM]], [],
];
/** Los dos cuadros con figura en esquinas opuestas, cuando el centro también lo es: las esquinas quedan unidas. */
const JOINED_SEGMENTS: Readonly<Record<number, (typeof SEGMENTS)[number]>> = {
  5: [[TOP, LEFT], [BOTTOM, RIGHT]],
  10: [[RIGHT, TOP], [LEFT, BOTTOM]],
};
/** Un cruce no cae justo en el centro de una celda: ahí dos anillos se tocarían en un punto. */
const MIN_CROSSING = 0.001;

/** Contornos a media cobertura, en celdas y con Y hacia arriba: superficie positiva por fuera y negativa en los agujeros. */
function traceRings({ values, cols, rows }: CoverageField): Ring[] {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows;
  const at = (x: number, y: number) => (inside(x, y) ? values[y * cols + x] : 0);
  /** Dónde cruza el contorno entre dos centros vecinos. Fuera de la imagen no hay valor: cruza en su borde. */
  const crossing = (x: number, y: number, dx: number, dy: number): Point => {
    const [from, to] = [at(x, y), at(x + dx, y + dy)];
    const exact = inside(x, y) && inside(x + dx, y + dy) ? (CONTOUR_LEVEL - from) / (to - from) : 0.5;
    const t = Math.min(1 - MIN_CROSSING, Math.max(MIN_CROSSING, exact));
    return [x + 0.5 + dx * t, rows - (y + 0.5 + dy * t)];
  };
  const stride = cols + 2;
  /** Un lado entre dos centros tiene el mismo número en los dos cuadros que lo comparten. */
  const sideId = (x: number, y: number, side: number) => {
    const [cx, cy] = [x + 1 + (side === RIGHT ? 1 : 0), y + 1 + (side === BOTTOM ? 1 : 0)];
    return 2 * (cy * stride + cx) + (side === LEFT || side === RIGHT ? 1 : 0);
  };
  const sidePoint = (x: number, y: number, side: number) =>
    side === TOP ? crossing(x, y, 1, 0) : side === BOTTOM ? crossing(x, y + 1, 1, 0) : side === LEFT ? crossing(x, y, 0, 1) : crossing(x + 1, y, 0, 1);

  const steps = new Map<number, { point: Point; next: number }>();
  for (let y = -1; y < rows; y++) {
    for (let x = -1; x < cols; x++) {
      const corners = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)];
      const shape = corners.reduce((bits, v) => bits * 2 + (v >= CONTOUR_LEVEL ? 1 : 0), 0);
      const joined = corners[0] + corners[1] + corners[2] + corners[3] >= 4 * CONTOUR_LEVEL;
      for (const [from, to] of (joined && JOINED_SEGMENTS[shape]) || SEGMENTS[shape]) {
        steps.set(sideId(x, y, from), { point: sidePoint(x, y, from), next: sideId(x, y, to) });
      }
    }
  }
  const rings: Ring[] = [];
  // Termina: cada paso se saca al recorrerlo.
  for (const start of steps.keys()) {
    const ring: Ring = [];
    for (let id = start, step = steps.get(id); step; step = steps.get(id)) {
      ring.push(step.point);
      steps.delete(id);
      id = step.next;
    }
    rings.push(ring);
  }
  return rings;
}

function ringArea(ring: Ring): number {
  let twice = 0;
  ring.forEach(([x, y], i) => {
    const [px, py] = ring[(i || ring.length) - 1];
    twice += px * y - x * py;
  });
  return twice / 2;
}

/** Saca las partes sueltas muy chicas y rellena los agujeros muy chicos. */
function dropSpecks(rings: Ring[]): { kept: Ring[]; loosePartLeftOut: boolean } {
  const areas = rings.map(ringArea).map((area) => area + Math.sign(area) * CUT_CORNERS_AREA);
  const largest = areas.reduce((a, b) => Math.max(a, b), 0);
  const minHole = Math.min(MIN_AREA, largest * MIN_AREA_SMALL_FIGURE);
  const minPart = Math.max(minHole, largest * MIN_PART_FRACTION);
  return {
    kept: rings.filter((_, i) => areas[i] >= minPart || areas[i] <= -minHole),
    loosePartLeftOut: areas.some((a) => a > 0 && a < minPart),
  };
}

const contourOf = ({ coverage }: FigureReading) => dropSpecks(traceRings(strengthenThinStrokes(coverage)));

/** Contorno de la figura y la grilla en que está medido. Sin figura, `rings` queda vacío. */
export function traceFigure(
  image: ImageBuffer & Partial<Pick<ImageTo3DOptions, 'invert'>>,
  threshold: number,
  maxGrid: number
): { rings: Ring[]; cols: number; rows: number } {
  const figure = readFigure(image, threshold, maxGrid);
  return { rings: contourOf(figure).kept, cols: figure.coverage.cols, rows: figure.coverage.rows };
}

/** Lo que el panel dice de una imagen antes de crear la pieza. */
export interface FigureSummary {
  /** El fondo es transparente, y entonces `invert` no cambia nada. */
  transparentBackground: boolean;
  /** Una parte tenue que se ve a simple vista no entra en la pieza. */
  faintPartLeftOut: boolean;
  /** Una parte suelta no entra en la pieza por chica. */
  loosePartLeftOut: boolean;
}

/** Parte de la figura que tiene que medir lo tenue para avisar que no entró. */
const NOTICEABLE_FRACTION = 0.02;

/** Resume qué figura se saca de la imagen. Con una imagen que no se puede leer, todo `false`. */
export function summarizeFigure(image: ImageBuffer & Partial<Pick<ImageTo3DOptions, 'invert'>>, threshold: number): FigureSummary {
  let figure: FigureReading;
  try {
    figure = readFigure(image, threshold);
  } catch {
    return { transparentBackground: false, faintPartLeftOut: false, loosePartLeftOut: false };
  }
  return {
    transparentBackground: figure.background === 'transparent',
    faintPartLeftOut: leavesFaintPartOut(figure),
    loosePartLeftOut: contourOf(figure).loosePartLeftOut,
  };
}

/** Lo tenue, sin el borde suavizado de la figura (las celdas que la tocan), llega a un tamaño que se nota. */
function leavesFaintPartOut({ coverage: { values, cols, rows }, faint }: FigureReading): boolean {
  const isFigure = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && values[y * cols + x] >= CONTOUR_LEVEL;
  const around = [-1, 0, 1];
  let [figureCells, faintCells] = [0, 0];
  values.forEach((_, i) => {
    const [x, y] = [i % cols, Math.floor(i / cols)];
    if (isFigure(x, y)) figureCells++;
    else if (faint(i) && !around.some((dy) => around.some((dx) => isFigure(x + dx, y + dy)))) faintCells++;
  });
  return faintCells > figureCells * NOTICEABLE_FRACTION;
}
