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
 * lo encierra, o una parte al revés suelta, es `uncovered`: resta volumen donde no hay material (`holeCoverage.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshData } from '../../types/kura';
import { closedOriented } from '../io/meshBodies';
import { WELDED_CHECK_LIMIT } from '../operationLimits';
import { CLOSURE_WELD_MM, weldGrid } from '../repair/meshTopology';
import { signedVolumeMm3 } from '../meshOrientation';
import { computeMeshStats } from '../meshStats';
import { holesByShape, holesThatCount } from './holeCoverage';
import { partsByEdges } from './partsByEdges';
import { MAX_WINDING_CHECKS, type WindingChecks } from './shellWinding';
import { MIN_PART_MM3 } from './volumeNoise';

type MeshLike = Pick<MeshData, 'positions' | 'indices'>;

/**
 * `open`: con bordes; `apart`: ninguna parte puede cruzarse con otra ni hay huecos que se salgan; `check`: hay partes cuyas
 * cajas comparten volumen, o huecos que tocan la superficie de una parte (hace falta Manifold); `unchecked`: podrían
 * cruzarse o salirse y no se comprueba (no se pueden separar o costaría demasiado);
 * `uncovered`: nada más se cruza, pero hay un hueco que se sale de su parte o una parte al revés suelta.
 */
export type PartsVerdict = 'open' | 'apart' | 'check' | 'unchecked' | 'uncovered';

export interface ClosedParts {
  /** Suma con signo de la malla: la misma fórmula que `computeMeshStats`. */
  sumMm3: number;
  verdict: PartsVerdict;
  /** Solo con `check`: la malla con cada parte en sus propios vértices y al derecho, como la necesita Manifold. */
  separated?: MeshLike;
  /** Solo con `check`: qué falta comprobar, si las partes se cruzan, si los huecos se salen o las dos cosas. */
  check?: 'parts' | 'holes' | 'both';
  /** Solo con `unchecked`: no se pudo decidir a qué parte va cada cara (si no, es por el costo). */
  undecided?: true;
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
  /** Pasos de las comprobaciones de cáscaras (`ShellWinding`), entre todas. */
  maxChecks?: number;
}

/** Partes cerradas de la malla y si podrían cruzarse (ver cabecera). No toca Manifold. */
export function closedParts(mesh: MeshLike, { maxMs = WELDED_CHECK_LIMIT.maxMs, maxChecks = MAX_WINDING_CHECKS }: ClosedPartsLimits = {}): ClosedParts {
  const tris = Math.floor(mesh.indices.length / 3);
  if (tris === 0) return { sumMm3: 0, verdict: 'apart' };
  const closed = closedTriangles(mesh);
  if (!closed) return { sumMm3: computeMeshStats(mesh).volumeMm3, verdict: 'open' };
  const sumMm3 = Math.abs(signedVolumeMm3(mesh));
  const checks: WindingChecks = { left: maxChecks };
  const parts = partsByEdges(mesh.positions, closed, checks);
  if (!parts) return { sumMm3, verdict: 'unchecked', ...(checks.left < 0 ? {} : { undecided: true }) };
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
  const holes = holesThatCount(measured.volumes);
  if (pairsMs === 0) {
    if (holes.size === 0) return { sumMm3, verdict: 'apart' };
    const where = holesByShape(mesh.positions, T, partOfTri, measured.volumes, holes, checks);
    if (where === 'inside') return { sumMm3, verdict: 'apart' };
    if (where === 'outside') return { sumMm3, verdict: 'uncovered' };
    if (where === 'unknown' || pairsBudget === 0) return { sumMm3, verdict: 'unchecked' };
  }
  const check = pairsMs > 0 ? (holes.size > 0 ? 'both' : 'parts') : 'holes';
  return { sumMm3, verdict: 'check', separated: separateParts(mesh.positions, T, partOfTri, count), check };
}
