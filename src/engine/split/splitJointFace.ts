/**
 * @file src/engine/split/splitJointFace.ts
 * @description Dónde pueden ir los conectores de una unión de "dividir para imprimir": la cara es la pieza alta sobre
 * el contacto real, recortada lejos de los demás cortes (ahí entran los conectores de otras uniones).
 * - Contacto en un rectángulo de celdas (lo normal): una caja, `faceClipBox`.
 * - Contacto en L o con huecos (piezas que absorbieron fragmentos, `splitJointPairs.ts`): se recorta por celda, así la
 *   cara también se aleja de las celdas que la pareja no ocupa.
 * - Plano inclinado con contacto en varias celdas, o con solape: igual, por celda y con los planos reales.
 * Si en la cara recortada por celda no cabe un conector, queda la cara de contacto sin ese margen como segunda opción:
 * el conector igual respeta la pared mínima y los conectores vecinos (`splitConnectorRoom.ts`). El solape no lo
 * comprueba nadie más, así que no tiene segunda opción.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Vec3 } from '../../types/kura';
import { cellKey, type Cell } from './splitCell';
import type { CutPlaneSpec } from './splitCells';
import { orientedToWorld } from './splitLabels';
import { AXIS_INDEX, orientForAxis } from './splitSections';
import type { SplitAxis } from './splitTypes';

const BIG = 1e5;

/**
 * Caja recortadora de la cara de unión: lateralmente se aleja de los planos internos. Con `cellMax`, abarca de `cell`
 * a `cellMax` (una pieza que absorbió fragmentos toca a la otra en varias celdas contiguas).
 */
export function faceClipBox(
  wasm: ManifoldToplevel, cell: Cell, axis: SplitAxis, bounds: number[][], inset: number, cellMax: Cell = cell,
): Manifold {
  const lo: number[] = [];
  const hi: number[] = [];
  for (let a = 0; a < 3; a++) {
    const n = bounds[a].length - 1;
    const i = cell[a];
    const k = cellMax[a];
    if (a === AXIS_INDEX[axis]) {
      lo.push(-BIG);
      hi.push(BIG);
      continue;
    }
    lo.push(i > 0 ? bounds[a][i] + inset : -BIG);
    hi.push(k < n - 1 ? bounds[a][k + 1] - inset : BIG);
  }
  const size: Vec3 = [Math.max(1e-3, hi[0] - lo[0]), Math.max(1e-3, hi[1] - lo[1]), Math.max(1e-3, hi[2] - lo[2])];
  return wasm.Manifold.cube(size, false).translate(lo as Vec3);
}

/** Celda mínima y máxima (por eje) de una lista. */
export function cellRange(cells: readonly Cell[]): { min: Cell; max: Cell } {
  const pick = (f: (...v: number[]) => number) => [0, 1, 2].map((a) => f(...cells.map((c) => c[a]))) as Cell;
  return { min: pick(Math.min), max: pick(Math.max) };
}

/** Celdas del rango de `cells` que no están en la lista (vacía si forman un rectángulo completo). */
export function missingCells(cells: readonly Cell[]): Cell[] {
  const { min, max } = cellRange(cells);
  const have = new Set(cells.map(cellKey));
  const out: Cell[] = [];
  for (let x = min[0]; x <= max[0]; x++) {
    for (let y = min[1]; y <= max[1]; y++) {
      for (let z = min[2]; z <= max[2]; z++) if (!have.has(cellKey([x, y, z]))) out.push([x, y, z]);
    }
  }
  return out;
}

/**
 * Bloque de celdas `min`…`max` entre los planos reales de los otros dos ejes, corrido `grow` hacia afuera. Lo que sale de
 * la cara avanza por la normal de la unión: si el otro plano no le es perpendicular, se le acerca (coseno entre las dos
 * normales), y el margen crece en esa proporción.
 */
function cellBlock(wasm: ManifoldToplevel, min: Cell, max: Cell, axis: SplitAxis, planes: CutPlaneSpec[][], grow: number): Manifold {
  let block = wasm.Manifold.cube([2 * BIG, 2 * BIG, 2 * BIG], true);
  const margin = (p: CutPlaneSpec) => grow * (1 + Math.abs(p.normal[AXIS_INDEX[axis]]));
  const keep = (normal: Vec3, offset: number) => {
    const next = block.trimByPlane(normal, offset);
    block.delete();
    block = next;
  };
  for (let a = 0; a < 3; a++) {
    if (a === AXIS_INDEX[axis]) continue;
    const below = min[a] > 0 ? planes[a][min[a] - 1] : undefined;
    const above = planes[a][max[a]];
    if (below) keep(below.normal, below.offset - margin(below));
    if (above) keep(above.normal.map((v) => -v) as Vec3, -(above.offset + margin(above)));
  }
  return block;
}

/** Zona de `cells` a más de `inset` de toda celda ajena, con los planos reales de la rejilla (rectos o inclinados). */
export function cellsClip(wasm: ManifoldToplevel, cells: readonly Cell[], axis: SplitAxis, planes: CutPlaneSpec[][], inset: number): Manifold {
  const { min, max } = cellRange(cells);
  let clip = cellBlock(wasm, min, max, axis, planes, -inset);
  for (const c of missingCells(cells)) {
    const hole = cellBlock(wasm, c, c, axis, planes, inset);
    const next = clip.subtract(hole);
    hole.delete();
    clip.delete();
    clip = next;
  }
  return clip;
}

/** Lo que la cara necesita de la unión (subconjunto de `JointInput`). */
export interface JointFaceInput {
  high: { m: Manifold };
  axis: SplitAxis;
  coord: number;
  span: number;
  contact: CrossSection;
  bounds: number[][];
  cells: Cell[];
  planes: CutPlaneSpec[][];
  tilted?: boolean;
}

/** Cara donde van los conectores: el sólido sobre el contacto, su sección junto al plano y las islas de esa sección. */
export interface JointFace {
  solid: Manifold;
  section: CrossSection;
  islands: CrossSection[];
}

/** Recortes a probar, en orden (ver cabecera). */
function clipsOf(wasm: ManifoldToplevel, j: JointFaceInput, inset: number, lap: boolean): Array<() => Manifold> {
  const { min, max } = cellRange(j.cells);
  const byCell = () => cellsClip(wasm, j.cells, j.axis, j.planes, inset);
  // En el marco girado la caja no tiene planos internos (`bounds` solo tiene el de la unión): es el contacto entero
  const box = () => (j.tilted ? faceClipBox(wasm, [0, 0, 0], j.axis, j.bounds, 0) : faceClipBox(wasm, min, j.axis, j.bounds, inset, max));
  const split = j.tilted ? j.cells.length > 1 : missingCells(j.cells).length > 0;
  // El solape junto a un corte inclinado invadiría la pieza del otro lado: la caja recta no conoce ese plano
  const leaning = j.planes.some((list, a) => a !== AXIS_INDEX[j.axis] && list.some((p) => p.normal[a] < 1 - 1e-12));
  if (lap && (split || j.tilted || leaning)) return [byCell];
  return split ? [byCell, box] : [box];
}

/** Caras de la unión en el orden en que se prueban; cada una se calcula al pedirla. `own` libera lo creado al final. */
export function* jointFaces(
  wasm: ManifoldToplevel, j: JointFaceInput, inset: number, lap: boolean, own: <T extends { delete: () => void }>(h: T) => T,
): Generator<JointFace, void, void> {
  const prismLocal = own(own(j.contact.extrude(j.span + 2)).translate([0, 0, j.coord - 1]));
  const prism = own(orientedToWorld(prismLocal, j.axis));
  for (const clip of clipsOf(wasm, j, inset, lap)) {
    const solid = own(own(j.high.m.intersect(own(clip()))).intersect(prism));
    const { oriented, owned } = orientForAxis(solid, j.axis);
    const section = own(oriented.slice(j.coord + 0.01));
    if (owned) oriented.delete();
    yield { solid, section, islands: section.decompose().map(own) };
  }
}
