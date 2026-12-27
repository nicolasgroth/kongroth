/**
 * @file src/engine/split/splitJointReason.ts
 * @description Por qué una unión de "dividir para imprimir" quedó sin conector (`Unplaced`), en un solo lugar: se mide
 * sobre la cara entera, no donde se intentó poner uno, y de aquí salen el aviso (`UNPLACED_WARNING`) y las islas a las que
 * se culpa por angostas (`tooNarrowFor`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, Manifold } from 'manifold-3d';
import type { JointFace } from './splitJointFace';
import type { JointInput } from './splitJointInput';
import { admitsConnector, eligibleIslands, SPLIT_JOINT_WALL_MM } from './splitJointStrength';
import { magnetEligibleIslands, magnetMargin } from './splitMagnet';
import { islandWidth, orientForAxis } from './splitSections';
import type { SplitConnectorOptions, SplitJointIsland } from './splitTypes';

/**
 * Por qué una unión no llevó conector:
 * - `thin`: toda la sección es más delgada que `minWallForConnectorMm` (corte liso a propósito).
 * - `narrow`: en ninguna parte de la sección cabe el conector mínimo con sus paredes.
 * - `depth`: en ninguna parte de la cara hay fondo para el alojamiento con su pared (fin de una pieza o una cavidad).
 * - `near-cuts`: la sección alcanza, pero no lo que queda de ella lejos de los demás cortes.
 * - `no-room`: hay sección con fondo, pero no se encontró un lugar que deje la pared mínima al exterior y a los vecinos.
 */
export type Unplaced = 'thin' | 'narrow' | 'depth' | 'near-cuts' | 'no-room';

/** Aviso de una unión sin conector según por qué no llevó. */
export const UNPLACED_WARNING: Record<Unplaced, { code: 'SPLIT_JOINT_GLUE_ONLY' | 'SPLIT_JOINT_NO_CONNECTOR'; reason?: string }> = {
  thin: { code: 'SPLIT_JOINT_GLUE_ONLY' },
  narrow: { code: 'SPLIT_JOINT_NO_CONNECTOR' },
  depth: { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'depth' },
  'near-cuts': { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'near-cuts' },
  'no-room': { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'no-room' },
};

/** Si en el tramo caben la lengüeta del solape, su holgura y 1 mm de fondo. */
export const lapFits = (j: Pick<JointInput, 'span' | 'lapHeightMm'>, c: SplitConnectorOptions): boolean => j.span > j.lapHeightMm + c.tolerance + 1;

/** Si en la isla no cabe el conector mínimo con sus paredes (el ancho es de verdad el motivo de que quede sin él). */
export function tooNarrowFor(isl: SplitJointIsland, c: SplitConnectorOptions): boolean {
  // El ancho útil viene redondeado a 0,01 mm
  const radius = (isl.usableWidthMm ?? isl.minWidthMm) / 2 + 0.005;
  return c.type === 'magnet' ? radius < magnetMargin(c) : !admitsConnector(radius, c);
}

/** Si en alguna isla cabe un conector con sus paredes. */
const eligible = (islands: CrossSection[], c: SplitConnectorOptions) =>
  (c.type === 'magnet' ? magnetEligibleIslands(islands, c) : eligibleIslands(islands, c)) > 0;

/** Si todas las islas son más delgadas que `minWall`: corte liso a propósito. */
export const isThin = (islands: CrossSection[], minWall: number) => islands.length > 0 && islands.every((isl) => islandWidth(isl) < minWall);

/** Si la sección del contacto (entera, sin alejarla de otros cortes) cumple `test`. */
function contactHas(j: JointInput, test: (islands: CrossSection[]) => boolean): boolean {
  const parts = j.contact.decompose();
  const ok = test(parts);
  for (const p of parts) p.delete();
  return ok;
}

/** Motivo cuando no queda sección donde poner uno: el ancho del contacto o, si ese alcanza, la cercanía de otros cortes. */
export function noSectionReason(j: JointInput, c: SplitConnectorOptions, minWall: number): Unplaced {
  if (contactHas(j, (all) => isThin(all, minWall))) return 'thin';
  return contactHas(j, (all) => c.type === 'lap' || eligible(all, c)) ? 'near-cuts' : 'narrow';
}

/**
 * Motivo cuando ningún tamaño encontró lugar en `face`. Falta fondo si `c` no cabe en ninguna parte de la cara que tenga
 * material hasta el final del alojamiento con su pared, en las dos piezas; si cabe, no se encontró un lugar con pared.
 */
export function fullFaceReason(
  j: JointInput, face: JointFace, c: SplitConnectorOptions, minWall: number, handles: Array<{ delete: () => void }>,
): Unplaced {
  if (!eligible(face.islands, c)) return noSectionReason(j, c, minWall);
  const own = <T extends { delete: () => void }>(h: T): T => {
    handles.push(h);
    return h;
  };
  /** Sombra sobre el plano de lo que le falta a la pieza `m` entre las cotas `from` y `to`. */
  const missing = (m: Manifold, from: number, to: number): CrossSection => {
    const { oriented, owned } = orientForAxis(m, j.axis);
    if (owned) own(oriented);
    const column = own(own(face.section.extrude(to - from)).translate([0, 0, from]));
    return own(own(column.subtract(oriented)).project());
  };
  const hole = c.depth + c.tolerance + SPLIT_JOINT_WALL_MM;
  const base = c.type === 'loose-dowel' || c.type === 'magnet' ? hole : SPLIT_JOINT_WALL_MM;
  const inHigh = own(face.section.subtract(missing(j.high.m, j.coord + 0.01, j.coord + hole)));
  const inBoth = own(inHigh.subtract(missing(j.low.m, j.coord - base, j.coord - 0.01)));
  return eligible(inBoth.decompose().map(own), c) ? 'no-room' : 'depth';
}
