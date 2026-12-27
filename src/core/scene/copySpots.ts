/**
 * @file src/core/scene/copySpots.ts
 * @description Lugar en la cama, en pose de impresión, de las copias hechas en armado (duplicar y Patrón). Función pura:
 * recibe la pose deseada de cada copia y devuelve el desplazamiento en planta que la deja libre. En orden:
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
import { addonHostId } from '../addons/addonFollow';
import { findFreeSpot, type BedSize } from './freeSpot';

/** Cama donde se ubican las copias; `unlimited` = «Estudio 3D Libre»: sirve para buscar hueco, no para medir si cabe. */
export interface CopyBed {
  bed: BedSize | null;
  unlimited: boolean;
}

/** Copia por ubicar: su objeto, la copia (celda) a la que pertenece y su huella en la pose de impresión deseada. */
export interface CopyToSettle {
  copy: SceneObject;
  cell: number;
  box: FootprintXZ;
}

const EPS = 1e-6;
const EDGE_MM = 0.05;

const overlap = (a: FootprintXZ, b: FootprintXZ) =>
  a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minZ < b.maxZ - EPS && a.maxZ > b.minZ + EPS;
const shifted = (b: FootprintXZ, [dx, dz]: readonly [number, number]): FootprintXZ =>
  ({ minX: b.minX + dx, maxX: b.maxX + dx, minZ: b.minZ + dz, maxZ: b.maxZ + dz });
const unionOf = (boxes: readonly FootprintXZ[]): FootprintXZ => ({
  minX: Math.min(...boxes.map((b) => b.minX)), maxX: Math.max(...boxes.map((b) => b.maxX)),
  minZ: Math.min(...boxes.map((b) => b.minZ)), maxZ: Math.max(...boxes.map((b) => b.maxZ)),
});

function insideBed(b: FootprintXZ, { bed, unlimited }: CopyBed): boolean {
  if (!bed || unlimited) return true;
  const [ox, oz] = bed.origin ?? [0, 0];
  return b.minX >= ox - bed.width / 2 - EDGE_MM && b.maxX <= ox + bed.width / 2 + EDGE_MM
    && b.minZ >= oz - bed.depth / 2 - EDGE_MM && b.maxZ <= oz + bed.depth / 2 + EDGE_MM;
}

/** Índices de `items` por bloque, en el orden de su primera pieza. */
function rigidBlocks(items: readonly CopyToSettle[]): number[][] {
  const blocks: number[][] = [];
  const together = (a: CopyToSettle, b: CopyToSettle) => a.cell === b.cell && (
    overlap(a.box, b.box)
    || (a.copy.pieceRef !== undefined && a.copy.pieceRef === b.copy.pieceRef)
    || addonHostId(a.copy) === b.copy.id || addonHostId(b.copy) === a.copy.id);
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
export function settleCopies(occupied: readonly FootprintXZ[], items: readonly CopyToSettle[], target: CopyBed): Array<[number, number]> {
  const blocks = rigidBlocks(items).map((members) => ({ members, box: unionOf(members.map((i) => items[i].box)) }));
  const apart = blocks.every((a, i) => blocks.every((b, j) => j <= i || !overlap(a.box, b.box)));
  const free = items.every((item) => insideBed(item.box, target) && !occupied.some((o) => overlap(item.box, o)));
  if (apart && free) return items.map(() => [0, 0]);

  const spotFor = (box: FootprintXZ, taken: readonly FootprintXZ[]) => {
    const spot = findFreeSpot(taken, [box.maxX - box.minX, box.maxZ - box.minZ], target.bed);
    const move: [number, number] = [spot.x - (box.minX + box.maxX) / 2, spot.z - (box.minZ + box.maxZ) / 2];
    return { move, fits: spot.fits };
  };
  if (apart) {
    const whole = spotFor(unionOf(blocks.map((b) => b.box)), occupied);
    if (whole.fits) return items.map(() => whole.move);
  }
  const taken = [...occupied];
  const moves: Array<[number, number]> = items.map(() => [0, 0]);
  for (const { members, box } of blocks) {
    const { move } = spotFor(box, taken);
    taken.push(shifted(box, move));
    for (const i of members) moves[i] = move;
  }
  return moves;
}
