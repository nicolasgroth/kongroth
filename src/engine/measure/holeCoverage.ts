/**
 * @file src/engine/measure/holeCoverage.ts
 * @description Si los huecos de un modelo (cáscaras de volumen negativo) solo quitan donde hay material. Uno que se sale de
 * su parte, o una parte al revés suelta, resta en la suma algo que no está. En dos pasos: `holesByShape` resuelve sin
 * Manifold los que no tocan la superficie de ninguna parte, que son casi todos; el resto (un hueco que la toca o la
 * atraviesa) se mide con sólidos en `holesTakeMaterial`, porque mirar puntos sueltos no ve todo lo que se sale.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { filledCavity } from '../cavityAssignment';
import { bodiesWithCavities } from '../meshCavities';
import { coincidentFaceMm } from '../repair/repairScale';
import { ShellWinding, type WindingChecks } from './shellWinding';
import { crossingThresholdMm3, MIN_PART_MM3 } from './volumeNoise';

/** Pares de triángulos encimados, entre huecos y partes, que se le dan a Manifold: con más, tardaría más de unos 3 s. */
const MAX_SOLID_PAIRS = 3e6;

/** Los huecos que pueden mover la cifra: los más chicos, mientras juntos no pasen de `crossingThresholdMm3`, dan igual. */
export function holesThatCount(volumes: Float64Array): Set<number> {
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
 * `inside`: todos los `holes` están dentro de una parte; `outside`: alguno está fuera; `touching`: alguno toca la superficie
 * de una parte (hay que medirlo con `holesTakeMaterial`); `unknown`: saberlo pasa el tope. Vale si ninguna parte puede
 * cruzarse con otra, ni un hueco con otro: así, el modelo cubre igual todos los puntos de un hueco que no toca nada, y
 * basta mirar uno.
 */
export function holesByShape(
  P: ArrayLike<number>, T: ArrayLike<number>, partOfTri: Int32Array, volumes: Float64Array, holes: ReadonlySet<number>,
  checks: WindingChecks,
): 'inside' | 'outside' | 'touching' | 'unknown' {
  const partTris: number[] = [], holeTris: number[] = [];
  /** Una cara de cada hueco. */
  const sample = new Map<number, number>();
  for (let t = 0; t < partOfTri.length; t++) {
    const s = partOfTri[t];
    if (volumes[s] > MIN_PART_MM3) partTris.push(t);
    else if (holes.has(s)) sample.set(s, holeTris.push(t) - 1);
  }
  if (partTris.length === 0) return 'outside';
  const tolMm = coincidentFaceMm(P);
  const solid = new ShellWinding(P, T, partTris, tolMm, checks), hollow = new ShellWinding(P, T, holeTris, tolMm, checks);
  const isMet = hollow.meets(solid, MAX_SOLID_PAIRS);
  if (isMet !== false) return isMet ? 'touching' : 'unknown';
  for (const i of sample.values()) {
    const around = solid.windingAt(hollow.centre(i));
    if (around === null) return 'unknown';
    if (around < 1) return 'outside';
  }
  return 'inside';
}

/**
 * Si los huecos de `source` (partes que no se cruzan entre sí) solo quitan material. Lo que quitan de más es la diferencia
 * entre los cuerpos, cada uno con sus huecos restados, y la suma con signo. Como cada hueco se resta a un solo cuerpo,
 * uno que pasa por la cara común de dos partes pegadas también da diferencia: ese se mira contra todas juntas.
 */
export function holesTakeMaterial(wasm: ManifoldToplevel, source: Manifold): boolean {
  const sumMm3 = source.volume();
  const noise = crossingThresholdMm3(sumMm3);
  const bodies = bodiesWithCavities(wasm, source.decompose(), MIN_PART_MM3);
  const realMm3 = bodies.reduce((sum, b) => sum + b.volume(), 0);
  for (const b of bodies) b.delete();
  if (realMm3 - sumMm3 <= noise) return true;
  const temps: Manifold[] = [];
  const own = (m: Manifold): Manifold => (temps.push(m), m);
  try {
    const comps = source.decompose().map(own);
    const fills = comps.filter((c) => c.volume() < -MIN_PART_MM3).map((c) => own(filledCavity(wasm, c)));
    const parts = comps.filter((c) => c.volume() > MIN_PART_MM3);
    if (parts.length === 0) return false;
    const hollow = own(wasm.Manifold.union(fills));
    // Dos huecos encimados quitan dos veces lo mismo.
    if (fills.reduce((sum, f) => sum + f.volume(), 0) - hollow.volume() > noise) return false;
    return own(hollow.subtract(own(wasm.Manifold.union(parts)))).volume() <= noise;
  } finally {
    for (const m of temps) m.delete();
  }
}
