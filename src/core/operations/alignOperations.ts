/**
 * @file src/core/operations/alignOperations.ts
 * @description Alinear y distribuir como operación pura: calcula las posiciones con el motor y
 * devuelve un `SceneChange` de parches de posición (no muta objetos). En `arrange_grid` los huecos
 * que perforan una pieza distribuida viajan con ella. Los objetos bloqueados no se mueven y, al distribuir, su huella
 * cuenta como espacio ocupado (`lockedFootprints`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { computeAlignmentPositions, computeArrangeLayout, type ArrangeLayout } from '../../engine/alignment';
import type { AlignMode, PrinterProfile, SceneObject } from '../../types/kura';
import { findFreeSpot, sceneFootprints, type FootprintXZ } from '../scene/freeSpot';
import { insideBed, overlapXZ, shiftedXZ } from '../scene/footprints';
import { isNegative } from '../scene/objectRole';
import { holeCompanions } from '../scene/sceneRules';
import { change, type SceneChange } from './operationTypes';

/** Separación fija entre piezas de `arrange_grid` (mm), la misma de `computeArrangeLayout`. */
export const ARRANGE_GRID_SPACING_MM = 8;

/**
 * Huellas en planta de las piezas bloqueadas visibles que ocupan cama, en el marco de una cama con centro `origin`.
 * Son el espacio que «Distribuir en cama» no puede usar.
 */
export function lockedFootprints(objects: readonly SceneObject[], origin: readonly [number, number] = [0, 0]): FootprintXZ[] {
  return sceneFootprints(objects.filter((o) => o.locked)).map((f) => ({
    minX: f.minX - origin[0], maxX: f.maxX - origin[0], minZ: f.minZ - origin[1], maxZ: f.maxZ - origin[1],
  }));
}

/** Cuántas y cuáles quedaron sin ubicar, para la respuesta de `align_objects` (nada si todas se ubicaron). */
export const unplacedFields = (ids: readonly string[] = []) => (ids.length ? { unplacedCount: ids.length, unplacedIds: [...ids] } : {});

/** Huellas de mundo de lo visible que ocupa cama, sin negativos ni las piezas `except`. */
export function solidFootprints(scene: readonly SceneObject[], except: readonly SceneObject[]): FootprintXZ[] {
  const ids = new Set(except.map((o) => o.id));
  return sceneFootprints(scene.filter((o) => !ids.has(o.id) && !isNegative(o)));
}

/** Marco de la cama donde se distribuye: su centro en el mundo y todo lo que hay alrededor (huellas de mundo). */
export interface ArrangeFrame {
  origin: readonly [number, number];
  around: readonly FootprintXZ[];
}

/**
 * Lo que no cupo junto a una pieza bloqueada: sigue donde estaba si ahí no pisa nada; si pisa algo, va al hueco libre más
 * cercano o, sin hueco, al costado de la cama. Devuelve las posiciones de todo lo distribuido y los ids de las que
 * quedaron fuera de la cama (o no caben en altura).
 */
function settleUnplaced(
  layout: ArrangeLayout, movable: readonly SceneObject[], companions: readonly SceneObject[], profile: PrinterProfile, frame: ArrangeFrame,
): { positions: ArrangeLayout['positions']; unplaced: string[] } {
  const stuck = layout.unplaced.filter((u) => !(u.id in layout.positions));
  const left = layout.unplaced.filter((u) => u.id in layout.positions).map((u) => u.id);
  if (stuck.length === 0) return { positions: layout.positions, unplaced: left };
  const positions = { ...layout.positions };
  const [ox, oz] = frame.origin;
  const local = (f: FootprintXZ) => shiftedXZ(f, [-ox, -oz]);
  const byId = new Map([...movable, ...companions].map((o) => [o.id, o]));
  const placed = movable.filter((o) => o.id in layout.positions && !isNegative(o)).map((o) => ({ ...o, position: layout.positions[o.id] }));
  const occupied = [...frame.around.map(local), ...sceneFootprints(placed)];
  const bed = { width: profile.bedWidthMm, depth: profile.bedDepthMm };
  for (const { id, memberIds, box: world, minY, tooTall } of stuck) {
    let box = local(world);
    if (occupied.some((o) => overlapXZ(box, o))) {
      const spot = findFreeSpot(occupied, [box.maxX - box.minX, box.maxZ - box.minZ], bed);
      const dx = spot.x - (box.minX + box.maxX) / 2;
      const dz = spot.z - (box.minZ + box.maxZ) / 2;
      box = shiftedXZ(box, [dx, dz]);
      for (const memberId of memberIds) {
        const [x, y, z] = byId.get(memberId)!.position;
        positions[memberId] = [x - ox + dx, y - minY, z - oz + dz];
      }
    }
    occupied.push(box);
    if (tooTall || !insideBed(box, bed)) left.push(id);
  }
  return { positions, unplaced: left };
}

/**
 * Alinea `targets` según `mode` frente a la cama `profile`. `scene` son todos los objetos (para
 * encontrar los huecos acompañantes). `occupied` es lo que no se puede usar al distribuir, en el marco de la cama
 * (por defecto, las piezas bloqueadas de `scene`). Devuelve los parches, si la distribución cabe en la cama y los ids de
 * las piezas que quedaron sin ubicar en ella.
 */
export function alignObjects(
  scene: readonly SceneObject[],
  targets: readonly SceneObject[],
  mode: AlignMode,
  profile: PrinterProfile,
  occupied: readonly FootprintXZ[] = lockedFootprints(scene),
  frame?: ArrangeFrame,
): { change: SceneChange; moved: number; fitsBed: boolean; unplaced: string[] } {
  const movable = targets.filter((o) => !o.locked) as SceneObject[];
  if (movable.length === 0) return { change: change({}), moved: 0, fitsBed: true, unplaced: [] };
  let positions: Record<string, SceneObject['position']>;
  let unplaced: string[] = [];
  if (mode === 'arrange_grid') {
    const companions = holeCompanions([...scene], movable);
    const layout = computeArrangeLayout(movable, profile, companions, occupied);
    ({ positions, unplaced } = settleUnplaced(layout, movable, companions, profile, frame ?? { origin: [0, 0], around: solidFootprints(scene, movable) }));
  } else {
    positions = computeAlignmentPositions(movable, mode, profile);
  }
  const patches = Object.entries(positions).map(([id, position]) => ({ id, patch: { position: [...position] as SceneObject['position'] } }));
  return { change: change({ patches }), moved: patches.length, fitsBed: unplaced.length === 0, unplaced };
}
