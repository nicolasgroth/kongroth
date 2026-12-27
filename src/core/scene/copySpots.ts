/**
 * @file src/core/scene/copySpots.ts
 * @description Lugar en la cama, en pose de impresión, de las copias hechas en armado (duplicar y Patrón). Función pura:
 * recibe la pose deseada de cada copia y devuelve la que la deja libre en la cama de la placa de su original. En orden:
 * 1. donde se pidió, si ninguna pisa algo ni sale de su cama;
 * 2. todas juntas al primer hueco libre, como al duplicar en imprimir;
 * 3. cada bloque a su propio hueco. Lo que tampoco así cabe queda junto a la cama, sin pisar nada (y quien llama avisa).
 * Un bloque son las piezas de una misma copia que se tocan en planta, comparten vínculo de partes o cuelgan una de otra:
 * nunca se separan entre sí. Usa el mismo buscador de huecos que el resto del producto (`findFreeSpot`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { FootprintXZ } from '../../engine/io/importPlacement';
import type { SceneObject } from '../../types/kura';
import type { RestPose } from '../../types/plates';
import { addonHostId } from '../addons/addonFollow';
import { insideBed, overlapXZ, shiftedXZ, unionXZ } from './footprints';
import { besideBed, findFreeSpot, footprintOf, sceneFootprints, type BedSize } from './freeSpot';
import { isNegative } from './objectRole';

/** Cama donde se ubican las copias; `unlimited` = «Estudio 3D Libre»: sirve para buscar hueco, no para medir si cabe. */
export interface CopyBed {
  bed: BedSize | null;
  unlimited: boolean;
}

/**
 * Copia por ubicar: su objeto, la celda a la que pertenece (sus partes no se separan) y su pose de impresión deseada.
 * `box` es su huella en esa pose, si quien llama la sabe mejor que midiendo la malla.
 */
export interface CopyToSettle {
  copy: SceneObject;
  cell: number;
  pose: RestPose;
  box?: FootprintXZ;
}
type Item = CopyToSettle & { box: FootprintXZ };

const NO_AREA: FootprintXZ = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

/** Huella en planta de `o` en la pose `pose` (la viva si se omite). */
export const copyFootprint = (o: SceneObject, pose: RestPose = o): FootprintXZ => footprintOf(o.mesh, pose.position, pose.rotation, o.scale) ?? NO_AREA;

const fitsWhereItIs = (b: FootprintXZ, { bed, unlimited }: CopyBed) => !bed || unlimited || insideBed(b, bed);

/** true si una de las dos es un complemento (imán, inserto) que cuelga de la otra. */
const hangs = (a: SceneObject, b: SceneObject) => addonHostId(a) === b.id || addonHostId(b) === a.id;

/**
 * Placa donde va cada pieza de `items`. Los huecos no llevan placa: van a la de la pieza de la que cuelgan, a la que
 * perforan o, si no tocan ninguna, a la de la primera pieza de su misma copia. Así nunca se separan de ella.
 */
export function platesOfCopies(items: ReadonlyArray<{ copy: SceneObject; cell: number; box: FootprintXZ }>): Array<string | undefined> {
  return items.map((item) => {
    if (item.copy.plateRef !== undefined || !isNegative(item.copy)) return item.copy.plateRef;
    const pieces = items.filter((p) => p.cell === item.cell && p.copy.plateRef !== undefined);
    const owner = pieces.find((p) => hangs(item.copy, p.copy)) ?? pieces.find((p) => overlapXZ(item.box, p.box)) ?? pieces[0];
    return owner?.copy.plateRef;
  });
}

/** Índices de `items` por bloque, en el orden de su primera pieza. */
function rigidBlocks(items: readonly Item[]): number[][] {
  const blocks: number[][] = [];
  const together = (a: Item, b: Item) => a.cell === b.cell && (
    overlapXZ(a.box, b.box)
    || (a.copy.pieceRef !== undefined && a.copy.pieceRef === b.copy.pieceRef)
    || hangs(a.copy, b.copy));
  items.forEach((item, i) => {
    const touching = blocks.filter((block) => block.some((j) => together(items[j], item)));
    if (touching.length === 0) {
      blocks.push([i]);
      return;
    }
    const [first, ...rest] = touching;
    first.push(...rest.flat(), i);
    for (const block of rest) blocks.splice(blocks.indexOf(block), 1);
  });
  return blocks;
}

/** Desplazamiento [dx, dz] de cada copia. `occupied` son las huellas, en pose de impresión, de todo lo demás. */
function settleInBed(occupied: readonly FootprintXZ[], items: readonly Item[], target: CopyBed): Array<[number, number]> {
  const blocks = rigidBlocks(items).map((members) => ({ members, box: unionXZ(members.map((i) => items[i].box)) }));
  const apart = blocks.every((a, i) => blocks.every((b, j) => j <= i || !overlapXZ(a.box, b.box)));
  const free = items.every((item) => fitsWhereItIs(item.box, target) && !occupied.some((o) => overlapXZ(item.box, o)));
  if (apart && free) return items.map(() => [0, 0]);

  // Lo ocupado solo crece: si una medida ya no cupo, otra igual o más grande tampoco, y no hace falta buscarle hueco.
  const failed: Array<[number, number]> = [];
  const spotFor = (box: FootprintXZ, taken: readonly FootprintXZ[]) => {
    const size: [number, number] = [box.maxX - box.minX, box.maxZ - box.minZ];
    const hopeless = failed.some(([w, d]) => size[0] >= w && size[1] >= d);
    const spot = hopeless ? besideBed(taken, size, target.bed) : findFreeSpot(taken, size, target.bed);
    if (!spot.fits && !hopeless) failed.push(size);
    const move: [number, number] = [spot.x - (box.minX + box.maxX) / 2, spot.z - (box.minZ + box.maxZ) / 2];
    return { move, fits: spot.fits };
  };
  if (apart) {
    const whole = spotFor(unionXZ(blocks.map((b) => b.box)), occupied);
    if (whole.fits) return items.map(() => whole.move);
  }
  const taken = [...occupied];
  const moves: Array<[number, number]> = items.map(() => [0, 0]);
  for (const { members, box } of blocks) {
    const { move } = spotFor(box, taken);
    taken.push(shiftedXZ(box, move));
    for (const i of members) moves[i] = move;
  }
  return moves;
}

/**
 * Pose de impresión definitiva de cada copia, por id. `others` es todo lo demás ya en pose de impresión; las copias de
 * cada placa se ubican en su cama (la de su original, ver `platesOfCopies`) y las ya ubicadas cuentan como ocupado.
 */
export function settleCopies(
  others: readonly SceneObject[], copies: readonly CopyToSettle[], bedFor: (plateRef: string | undefined) => CopyBed,
): Map<string, RestPose> {
  const poses = new Map<string, RestPose>();
  const occupied = sceneFootprints(others);
  const all = copies.map((c) => ({ ...c, box: c.box ?? copyFootprint(c.copy, c.pose) }));
  const plates = platesOfCopies(all);
  for (const plateRef of new Set(plates)) {
    const items = all.filter((_, i) => plates[i] === plateRef);
    const moves = settleInBed(occupied, items, bedFor(plateRef));
    items.forEach(({ copy, pose, box }, i) => {
      const [x, y, z] = pose.position;
      poses.set(copy.id, { position: [x + moves[i][0], y, z + moves[i][1]], rotation: pose.rotation });
      occupied.push(shiftedXZ(box, moves[i]));
    });
  }
  return poses;
}
