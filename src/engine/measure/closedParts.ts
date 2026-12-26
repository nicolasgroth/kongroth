/**
 * @file src/engine/measure/closedParts.ts
 * @description Filtro del volumen real (`realVolume.ts`): separa una malla en sus partes cerradas, sin Manifold,
 * y dice si alguna podría cruzarse con otra. Una malla sin bordes puede traer varias partes soldadas entre sí: al
 * importar un STL, dos partes que comparten una cara, una arista o un punto quedan con los mismos vértices, y cada
 * arista común tiene cuatro caras o más. Esa malla no es «cerrada» para las estadísticas (`isMeshClosed`), pero encierra
 * volumen: cada arista dirigida aparece tantas veces como su opuesta (`closedOriented`). Las partes se separan por
 * aristas (`partsByEdges.ts`); si dos se superponen de modo que no se pueden separar, o si comprobar una malla soldada
 * costaría más que `WELDED_CHECK_LIMIT`, queda `unchecked`. Una malla con bordes o con caras incoherentes es `open`.
 * Un modelo entero al revés (volumen total negativo) se mira como si estuviera al derecho. Un hueco que se sale de lo que
 * lo encierra, o una parte al revés suelta, es `uncovered`: resta volumen donde no hay material.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshData } from '../../types/kura';
import { closedOriented } from '../io/meshBodies';
import { WELDED_CHECK_LIMIT } from '../operationLimits';
import { SPLIT_OVERLAP_EPS_MM3 } from '../split/splitOverlaps';
import { CLOSURE_WELD_MM, weldGrid } from '../repair/meshTopology';
import { coincidentFaceMm } from '../repair/repairScale';
import { computeMeshStats } from '../meshStats';
import { NOISE_VOLUME_FRACTION, partsByEdges } from './partsByEdges';
import { MAX_WINDING_CHECKS, ShellWinding, type WindingChecks } from './shellWinding';

type MeshLike = Pick<MeshData, 'positions' | 'indices'>;

/** Volumen bajo el que una parte es ruido (como `MIN_BODY_MM3` de Dividir). */
const MIN_PART_MM3 = 1e-6;

/**
 * Diferencia mínima suma − unión (mm³) para que el cruce cuente en esta medición y en `PARTS_OVERLAP`: el umbral de
 * Dividir o 1e-5 de la suma, lo mayor. Bajo eso son partes que solo se tocan (caras enfrentadas con ruido numérico,
 * como en modelos importados) y sale la suma de siempre. No cambia Dividir, que sigue con `SPLIT_OVERLAP_EPS_MM3`.
 */
export function crossingThresholdMm3(sumMm3: number): number {
  return Math.max(SPLIT_OVERLAP_EPS_MM3, NOISE_VOLUME_FRACTION * Math.abs(sumMm3));
}

/**
 * `open`: con bordes; `apart`: ninguna parte puede cruzarse con otra; `check`: hay partes cuyas cajas comparten volumen
 * (hace falta Manifold); `unchecked`: podrían cruzarse y no se comprueba (no se pueden separar o costaría demasiado);
 * `uncovered`: nada más se cruza, pero hay un hueco que se sale de su parte o una parte al revés suelta.
 */
export type PartsVerdict = 'open' | 'apart' | 'check' | 'unchecked' | 'uncovered';

export interface ClosedParts {
  /** Suma con signo de la malla: la misma fórmula que `computeMeshStats`. */
  sumMm3: number;
  verdict: PartsVerdict;
  /** Solo con `check`: la malla con cada parte en sus propios vértices y al derecho, como la necesita Manifold. */
  separated?: MeshLike;
  /** Solo con `check`: si además hay un hueco o una parte al revés como los de `uncovered`; null, si no se pudo comprobar. */
  hasUncovered?: () => boolean | null;
  /** Solo con `unchecked`: no se pudo decidir a qué parte va cada cara (si no, es por el costo). */
  undecided?: true;
}

/** Suma con signo de los tetraedros al origen, en valor absoluto. */
function signedSum(P: ArrayLike<number>, idx: ArrayLike<number>, tris: number): number {
  let total6 = 0;
  for (let t = 0; t < tris; t++) {
    const a = 3 * idx[3 * t], b = 3 * idx[3 * t + 1], c = 3 * idx[3 * t + 2];
    total6 += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2])
      + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return Math.abs(total6 / 6);
}

/**
 * Los triángulos por índice si así la malla no tiene bordes; si no, uniendo vértices en la misma posición (STL sin
 * índices compartidos). Null si tiene bordes o caras incoherentes.
 */
function closedTriangles({ positions, indices }: MeshLike): ArrayLike<number> | null {
  if (indices.length < 12 || indices.length % 3 !== 0) return null;
  if (closedOriented(indices)) return indices;
  const { canon, first } = weldGrid(positions, CLOSURE_WELD_MM);
  const welded = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) welded[i] = first[canon[indices[i]]];
  return closedOriented(welded) ? welded : null;
}

/**
 * Costo estimado (ms, `WELDED_CHECK_LIMIT`) de los pares de partes cuyas cajas comparten volumen (barrido por X, más laxo
 * que `boxesOverlap`: nunca deja fuera un par). Deja de buscar apenas pasa de `stopAt`.
 */
function boxPairsMs(parts: number[], lo: Float64Array, hi: Float64Array, size: Uint32Array, stopAt: number): number {
  let total = 0;
  parts.sort((p, q) => lo[3 * p] - lo[3 * q]);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    for (let j = i + 1; j < parts.length && lo[3 * parts[j]] < hi[3 * p]; j++) {
      const q = parts[j];
      if (lo[3 * q + 1] < hi[3 * p + 1] && lo[3 * p + 1] < hi[3 * q + 1] && lo[3 * q + 2] < hi[3 * p + 2] && lo[3 * p + 2] < hi[3 * q + 2]) {
        total += WELDED_CHECK_LIMIT.msPerPairRoot * Math.sqrt(size[p] + size[q]);
        if (total > stopAt) return total;
      }
    }
  }
  return total;
}

/** Cada parte con su tamaño, su volumen con signo y su caja. */
interface MeasuredParts {
  size: Uint32Array;
  volumes: Float64Array;
  lo: Float64Array;
  hi: Float64Array;
}

/** Mide las partes: el volumen, respecto de su primer vértice (precisión lejos del origen). */
function measureParts(P: ArrayLike<number>, T: ArrayLike<number>, partOfTri: Int32Array, count: number): MeasuredParts {
  const size = new Uint32Array(count);
  const volumes = new Float64Array(count);
  const ref = new Int32Array(count).fill(-1);
  const lo = new Float64Array(3 * count).fill(Infinity), hi = new Float64Array(3 * count).fill(-Infinity);
  for (let t = 0; t < partOfTri.length; t++) {
    const s = partOfTri[t];
    size[s]++;
    const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2];
    if (ref[s] < 0) ref[s] = a;
    const r = ref[s];
    const ax = P[a] - P[r], ay = P[a + 1] - P[r + 1], az = P[a + 2] - P[r + 2];
    const bx = P[b] - P[r], by = P[b + 1] - P[r + 1], bz = P[b + 2] - P[r + 2];
    const cx = P[c] - P[r], cy = P[c + 1] - P[r + 1], cz = P[c + 2] - P[r + 2];
    volumes[s] += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    for (let k = 0; k < 3; k++) {
      const v = 3 * T[3 * t + k];
      for (let d = 0; d < 3; d++) {
        const x = P[v + d];
        if (x < lo[3 * s + d]) lo[3 * s + d] = x;
        if (x > hi[3 * s + d]) hi[3 * s + d] = x;
      }
    }
  }
  return { size, volumes, lo, hi };
}

/**
 * `boxPairsMs` de las partes de volumen positivo, y entre sí de los huecos (dos que se cruzan cuentan dos veces lo que
 * comparten). 0: nada puede cruzarse.
 */
function crossingMs({ size, volumes, lo, hi }: MeasuredParts, stopAt: number): number {
  const parts: number[] = [];
  const holes: number[] = [];
  for (let s = 0; s < volumes.length; s++) {
    if (volumes[s] > MIN_PART_MM3) parts.push(s);
    else if (volumes[s] < -MIN_PART_MM3) holes.push(s);
  }
  const partsMs = boxPairsMs(parts, lo, hi, size, stopAt);
  if (partsMs > stopAt || holes.length < 2) return partsMs;
  return partsMs + boxPairsMs(holes, lo, hi, size, stopAt - partsMs);
}

/** Los mismos triángulos recorridos al revés. */
function turnedOver(T: ArrayLike<number>): Uint32Array {
  const out = Uint32Array.from(T);
  for (let t = 0; t < out.length; t += 3) [out[t + 1], out[t + 2]] = [out[t + 2], out[t + 1]];
  return out;
}

/** Los huecos que pueden mover la cifra: los más chicos, mientras juntos no pasen de `crossingThresholdMm3`, dan igual. */
function holesThatCount(volumes: Float64Array): Set<number> {
  const holes: number[] = [];
  volumes.forEach((v, s) => {
    if (v < -MIN_PART_MM3) holes.push(s);
  });
  holes.sort((p, q) => volumes[q] - volumes[p]);
  const noise = crossingThresholdMm3(volumes.reduce((sum, v) => sum + v, 0));
  let small = 0, skipped = 0;
  while (small < holes.length && (skipped -= volumes[holes[small]]) <= noise) small++;
  return new Set(holes.slice(small));
}

/**
 * Si algún hueco (volumen negativo) quita donde no hay material: junto a una de sus caras, o donde su superficie atraviesa
 * la de una parte, el modelo entero encierra menos que nada. Que otra parte atraviese la pared del hueco no basta: ahí
 * puede haber material. `alone`: ninguna caja de parte se cruza con otra, ni de hueco con otro; entonces, si nada toca ni
 * atraviesa un hueco, todas sus caras dan lo mismo y basta mirar una. `null` si comprobarlo pasa el tope.
 */
function hasUncoveredHole(
  P: ArrayLike<number>, T: ArrayLike<number>, partOfTri: Int32Array, volumes: Float64Array, alone: boolean, checks: WindingChecks,
): boolean | null {
  const counted = holesThatCount(volumes);
  if (counted.size === 0) return false;
  const partTris: number[] = [], holeTris: number[] = [];
  for (let t = 0; t < partOfTri.length; t++) {
    if (volumes[partOfTri[t]] > MIN_PART_MM3) partTris.push(t);
    else if (counted.has(partOfTri[t])) holeTris.push(t);
  }
  if (partTris.length === 0) return true;
  const tolMm = coincidentFaceMm(P);
  const parts = new ShellWinding(P, T, partTris, tolMm, checks), holes = new ShellWinding(P, T, holeTris, tolMm, checks);
  const touched = new Set<number>();
  const pokesOut = holes.eachCrossing(parts, (h, p, at) => {
    touched.add(partOfTri[holeTris[h]]);
    // Dentro del hueco y fuera de la parte: el único de los cuatro lados del cruce que puede quedar bajo cero.
    const toward = holes.asideOf(h, parts, p);
    const ofParts = parts.levelsAt(at, { through: p, toward }), ofHoles = holes.levelsAt(at, { through: h, toward });
    return ofParts !== null && ofHoles !== null && ofParts.aside + ofHoles.aside < 0;
  }, (h) => touched.add(partOfTri[holeTris[h]]));
  if (pokesOut !== false) return pokesOut;
  /** null si pasa el tope. */
  const isBelowZero = (h: number): boolean | null => {
    const at = holes.centre(h);
    const ofParts = parts.levelsAt(at), ofHoles = holes.levelsAt(at, { through: h });
    if (!ofParts || !ofHoles) return null;
    return Math.min(ofParts.above + ofHoles.above, ofParts.below + ofHoles.below) < 0;
  };
  const largest = new Map<number, number>();
  for (let h = 0; h < holeTris.length; h++) {
    const s = partOfTri[holeTris[h]];
    if (alone && !touched.has(s)) {
      const best = largest.get(s);
      if (best === undefined || holes.area(h) > holes.area(best)) largest.set(s, h);
      continue;
    }
    const below = isBelowZero(h);
    if (below !== false) return below;
  }
  for (const h of largest.values()) {
    const below = isBelowZero(h);
    if (below !== false) return below;
  }
  return false;
}

/** Veredicto si ninguna parte puede cruzarse con otra, según `hasUncoveredHole`. */
export function verdictOf(uncovered: boolean | null): 'apart' | 'uncovered' | 'unchecked' {
  if (uncovered === null) return 'unchecked';
  return uncovered ? 'uncovered' : 'apart';
}

/** La malla con un vértice por parte donde dos lo compartían (los demás conservan su número). */
function separateParts(P: Float32Array, T: ArrayLike<number>, partOfTri: Int32Array, count: number): MeshLike {
  const vertices = Math.floor(P.length / 3);
  const owner = new Int32Array(vertices).fill(-1);
  const copies = new Map<number, number>();
  const added: number[] = [];
  const indices = Uint32Array.from(T);
  for (let h = 0; h < indices.length; h++) {
    const v = indices[h], part = partOfTri[(h / 3) | 0];
    if (owner[v] < 0) owner[v] = part;
    if (owner[v] === part) continue;
    const key = v * count + part;
    let copy = copies.get(key);
    if (copy === undefined) {
      copies.set(key, (copy = vertices + copies.size));
      added.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
    }
    indices[h] = copy;
  }
  if (added.length === 0) return { positions: P, indices };
  const positions = new Float32Array(3 * vertices + added.length);
  positions.set(P.subarray(0, 3 * vertices));
  positions.set(added, 3 * vertices);
  return { positions, indices };
}

/** Topes del filtro. */
export interface ClosedPartsLimits {
  /** Costo de comprobar con Manifold una malla soldada (solo pruebas). */
  maxMs?: number;
  /** Pasos de cada comprobación de cáscaras (`ShellWinding`); sobre él, `unchecked`. */
  maxChecks?: number;
}

/** Partes cerradas de la malla y si podrían cruzarse (ver cabecera). No toca Manifold. */
export function closedParts(mesh: MeshLike, { maxMs = WELDED_CHECK_LIMIT.maxMs, maxChecks = MAX_WINDING_CHECKS }: ClosedPartsLimits = {}): ClosedParts {
  const tris = Math.floor(mesh.indices.length / 3);
  if (tris === 0) return { sumMm3: 0, verdict: 'apart' };
  const closed = closedTriangles(mesh);
  if (!closed) return { sumMm3: computeMeshStats(mesh).volumeMm3, verdict: 'open' };
  const sumMm3 = signedSum(mesh.positions, mesh.indices, tris);
  const parts = partsByEdges(mesh.positions, closed, maxChecks);
  if (!parts) return { sumMm3, verdict: 'unchecked', undecided: true };
  const { count, partOfTri, welded } = parts;
  if (count < 2) return { sumMm3, verdict: 'apart' };
  const measured = measureParts(mesh.positions, closed, partOfTri, count);
  let T = closed;
  if (measured.volumes.reduce((sum, v) => sum + v, 0) < 0) {
    T = turnedOver(closed);
    measured.volumes.forEach((v, s) => (measured.volumes[s] = -v));
  }
  // En una malla cerrada basta el primer par; en una soldada se suma hasta lo que queda del tope.
  const pairsBudget = welded ? Math.max(0, maxMs - WELDED_CHECK_LIMIT.msPerTriangle * tris) : Infinity;
  const pairsMs = crossingMs(measured, welded ? pairsBudget : 0);
  if (pairsMs > pairsBudget) return { sumMm3, verdict: 'unchecked' };
  const hasUncovered = (): boolean | null => hasUncoveredHole(mesh.positions, T, partOfTri, measured.volumes, pairsMs === 0, { left: maxChecks });
  if (pairsMs === 0) return { sumMm3, verdict: verdictOf(hasUncovered()) };
  return { sumMm3, verdict: 'check', separated: separateParts(mesh.positions, T, partOfTri, count), hasUncovered };
}
