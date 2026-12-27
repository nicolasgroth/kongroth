/**
 * @file src/engine/measure/realVolume.ts
 * @description Volumen real de un modelo cuyas partes cerradas se cruzan (`docs/diseno/VOLUMEN_REAL_INSPECTOR.md`).
 * La suma de las partes cuenta dos veces lo que comparten; aquí se calcula el volumen de su unión con la misma
 * comprobación, los mismos topes y la misma unión que Dividir (`uniteCrossedShells`, `SHELL_UNION_LIMITS`). Es por
 * malla local: el volumen de mundo es el local por |sx·sy·sz| (`worldRealVolume`; el giro no cambia volumen). Se mide en
 * la malla de `meshForVolume`, que agranda la de un modelo chico con una escala grande; la cifra vuelve a la malla local.
 * Antes de tocar Manifold, un filtro sobre la malla (`closedParts.ts`: partes cerradas, también las que la
 * importación dejó soldadas por una cara, una arista o un punto, con su volumen y su caja) descarta lo que no puede
 * cruzarse: una parte, partes cuyas cajas no comparten volumen y una parte con su cavidad (la cavidad tiene volumen
 * negativo y no cuenta como parte). La unión toma cada cuerpo con sus huecos restados
 * (`bodiesWithCavities`), así que un hueco no se rellena salvo donde otra parte lo ocupa; si los huecos de dos partes
 * se superponen, cada uno va con la suya (`../cavityAssignment.ts`).
 * Resultado: `none` (no hay cruce, o la unión quita menos que `crossingThresholdMm3`: sale la suma), `united` (volumen de
 * la unión), `limit` (no se comprobó: sobre un tope, partes que no se pueden separar o malla que Manifold no acepta),
 * `failed` (se cruzan y la unión falló o da más que la suma, hay una parte al
 * revés suelta junto al cruce, o Manifold lanzó; puede ser pasajero y no se recuerda), `cavities` (dos huecos se cruzan
 * dentro de una misma parte), `uncovered` (un hueco se sale de su parte o hay una parte al revés suelta) u `open` (malla
 * abierta: no encierra un volumen definido). Salvo en los dos primeros, la cifra es aproximada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { RealVolumeKind, Vec3 } from '../../types/kura';
import { initManifoldEngine, isEngineModuleBroken } from '../manifoldLifecycle';
import type { EngineWarning } from '../engineErrors';
import { uniteCrossedShells, type ShellUnionOptions } from '../split/splitShellUnion';
import { closedParts, type ClosedParts, type ClosedPartsLimits, type PartsVerdict } from './closedParts';
import { holesTakeMaterial } from './holeCoverage';
import type { VolumeMesh } from './volumeMesh';
import { crossingThresholdMm3 } from './volumeNoise';

export type { RealVolumeKind };

/** Volumen real de una malla local (mm³). */
export interface RealVolume {
  kind: RealVolumeKind;
  /** Suma de las partes: el volumen que informan hoy las estadísticas. */
  sumMm3: number;
  /** Volumen de la unión, solo con `united`. */
  realMm3?: number;
  /** Partes que se cruzan (`united`, `failed`) o que podrían cruzarse (`limit`). */
  count?: number;
  /**
   * Con `limit`: no se pudo decidir a qué parte va cada cara (si no, es por el costo). Con `failed`: además del cruce hay
   * una parte al revés suelta, que no es de ninguna.
   */
  undecided?: true;
}

/** El resultado vale para siempre en esa malla; `failed` y `unverified` pueden ser pasajeros y se vuelven a intentar. */
export function isLastingRealVolume(r: Pick<RealVolume, 'kind'>): boolean {
  return r.kind !== 'failed' && r.kind !== 'unverified';
}

/** Si la malla necesita Manifold para saber si sus partes se cruzan (falso: `none` sin cálculo caro). */
export function realVolumeNeedsCheck(mesh: VolumeMesh): boolean {
  return closedParts(mesh).verdict === 'check';
}

/**
 * Sólido de Manifold de las partes ya separadas, sin el contador de soldaduras implícitas de `meshDataToManifold` (esta
 * medición es de solo lectura y no debe dejar avisos a la operación siguiente). Manifold copia los arreglos a su memoria
 * y no los cambia. Null si rechaza la malla.
 */
function solidOf(wasm: ManifoldToplevel, mesh: VolumeMesh): Manifold | null {
  const m = new wasm.Mesh({
    numProp: 3,
    vertProperties: mesh.positions as Float32Array<ArrayBuffer>,
    triVerts: mesh.indices as Uint32Array<ArrayBuffer>,
  });
  const solid = new wasm.Manifold(m);
  if (solid.status() === 'NoError' && !solid.isEmpty()) return solid;
  solid.delete();
  return null;
}

/** `count` del aviso de la unión, solo si es un número (nunca NaN en el resultado). */
function countOf(warning: EngineWarning | undefined): { count?: number } {
  const n = Number(warning?.params.count);
  return Number.isFinite(n) && n > 0 ? { count: n } : {};
}

/** Resultado de cada veredicto del filtro que no necesita Manifold. */
const KIND_OF_VERDICT = {
  apart: 'none', unchecked: 'limit', uncovered: 'uncovered', open: 'open',
} as const satisfies Record<Exclude<PartsVerdict, 'check'>, RealVolumeKind>;

/**
 * Cálculo tras el filtro. Si Manifold rechaza la malla sale `limit` («podrían cruzarse»): no se comprobó y repetirlo da
 * lo mismo. Un error deja la suma como aproximada (`unverified`, que no se recuerda), salvo uno que deja el módulo
 * inservible (`isEngineModuleBroken`): ese se relanza, como en cualquier otra operación del motor.
 */
function afterFilter(wasm: ManifoldToplevel, { sumMm3, separated, check }: ClosedParts, opts: ShellUnionOptions): RealVolume {
  /** Nada se cruza: la suma, salvo que un hueco reste donde no hay material. */
  const notCrossed = (solid: Manifold): RealVolume => {
    const isWhole = check === 'parts' || holesTakeMaterial(wasm, solid);
    return { kind: isWhole ? 'none' : 'uncovered', sumMm3 };
  };
  let source: Manifold | null = null;
  try {
    source = separated ? solidOf(wasm, separated) : null;
    if (!source) return { kind: 'limit', sumMm3 };
    if (check === 'holes') return notCrossed(source);
    const r = uniteCrossedShells(wasm, source, opts);
    if (r.solid !== source) r.solid.delete();
    // La cuenta de este aviso es de huecos, no de partes: no va en el resultado.
    if (r.cavitiesWarning) return { kind: 'cavities', sumMm3 };
    const count = countOf(r.warning);
    if (r.warning?.code === 'SPLIT_SHELLS_UNITED' && r.realVolume !== undefined) {
      // Una parte al revés suelta resta en la suma pero no entra en la unión: dos bases distintas, solo aproximado.
      if (r.invertedWarning) return { kind: 'failed', sumMm3, undecided: true, ...count };
      // Imposible: un hueco quedó sin restar.
      if (r.realVolume - sumMm3 > crossingThresholdMm3(sumMm3)) return { kind: 'failed', sumMm3, ...count };
      if (sumMm3 - r.realVolume <= crossingThresholdMm3(sumMm3)) return notCrossed(source);
      return { kind: 'united', sumMm3, realMm3: r.realVolume, ...count };
    }
    if (r.warning?.code === 'SPLIT_SHELLS_NOT_UNITED') {
      return { kind: r.warning.params.reason === 'limit' ? 'limit' : 'failed', sumMm3, ...count };
    }
    return notCrossed(source);
  } catch (err) {
    // Un módulo inservible (memoria del WASM o error fatal) se relanza para que el guardia lo descarte.
    if (isEngineModuleBroken(err)) throw err;
    return { kind: 'unverified', sumMm3 };
  } finally {
    source?.delete();
  }
}

/** Lo que sale solo del filtro; null si hay partes que comprobar. */
function fromFilter({ verdict, sumMm3, undecided }: ClosedParts): RealVolume | null {
  return verdict === 'check' ? null : { kind: KIND_OF_VERDICT[verdict], sumMm3, ...(undecided ? { undecided } : {}) };
}

/** El resultado de una malla agrandada (`meshForVolume`), en la malla del objeto. */
function inObjectMesh(r: RealVolume, { enlargedBy }: VolumeMesh): RealVolume {
  return enlargedBy === undefined ? r : worldRealVolume(r, [1 / enlargedBy, 1 / enlargedBy, 1 / enlargedBy]);
}

/** Volumen real si basta el filtro, sin Manifold; null si hay partes que comprobar. */
export function realVolumeByFilter(mesh: VolumeMesh, limits: ClosedPartsLimits = {}): RealVolume | null {
  const known = fromFilter(closedParts(mesh, limits));
  return known && inObjectMesh(known, mesh);
}

/** Volumen real de la malla local con el módulo de Manifold dado (síncrono; no lo toca si no hace falta). */
export function realVolumeWith(wasm: ManifoldToplevel, mesh: VolumeMesh, opts: ShellUnionOptions = {}): RealVolume {
  const parts = closedParts(mesh);
  return inObjectMesh(fromFilter(parts) ?? afterFilter(wasm, parts, opts), mesh);
}

/** Volumen real de la malla local; carga Manifold solo si hay partes que podrían cruzarse. */
export async function computeRealVolume(mesh: VolumeMesh, opts: ShellUnionOptions = {}): Promise<RealVolume> {
  const parts = closedParts(mesh);
  return inObjectMesh(fromFilter(parts) ?? afterFilter(await initManifoldEngine(), parts, opts), mesh);
}

/** El volumen local llevado a mundo: por |sx·sy·sz| (positivo también con espejo por escala negativa). */
export function worldRealVolume(r: RealVolume, scale: Vec3): RealVolume {
  const k = Math.abs(scale[0] * scale[1] * scale[2]);
  return { ...r, sumMm3: r.sumMm3 * k, ...(r.realMm3 !== undefined ? { realMm3: r.realMm3 * k } : {}) };
}
