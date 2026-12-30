/**
 * @file src/test/slicerView.ts
 * @description Un 3MF como lo ve un laminador derivado de Orca: la placa de cada pieza sale de su posición, según la cama
 * de la impresora, no de la lista de placas del archivo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { strFromU8, unzipSync } from 'fflate';
import { withoutKuraScene } from '../engine/__tests__/trayMeasure';
import { slicerPlateCorner, type SlicerBed } from '../engine/io/slicerPlateGrid';
import { read3MF } from '../engine/io/threeMfImport';

export interface SeenPiece {
  name: string;
  /** Placa (desde 0) en cuya celda queda la pieza entera, según su posición; -1 si no queda en ninguna. */
  cell: number;
  /** Placa que la nombra en la lista del archivo. */
  listed: number;
  /** Centro [X, Y] respecto del centro de la cama de la placa que la nombra (Z arriba). */
  center: [number, number];
}

/** Cada pieza como la ve un laminador cuya cama mide `bed`: la placa sale de la posición, no de la lista. */
export function seenBySlicer(bytes: Uint8Array, bed: SlicerBed): { plates: number; pieces: SeenPiece[] } {
  const plain = withoutKuraScene(bytes);
  const settings = strFromU8(unzipSync(plain)['Metadata/model_settings.config']);
  const blocks = settings.match(/<plate>[\s\S]*?<\/plate>/g) ?? [];
  const objectNames = new Map([...settings.matchAll(/<object id="(\d+)">\s*<metadata key="name" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const listed = new Map<string, number>();
  blocks.forEach((b, i) => { for (const m of b.matchAll(/key="object_id" value="(\d+)"/g)) listed.set(objectNames.get(m[1])!, i); });
  const model = read3MF(plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength) as ArrayBuffer, 'x.3mf');
  const pieces = model.parts.map((part): SeenPiece => {
    const [tx, , tz] = part.translation ?? [0, 0, 0];
    const b = [Infinity, -Infinity, Infinity, -Infinity];
    const p = part.mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] + tx, y = -(p[i + 2] + tz);
      b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y);
    }
    const cell = blocks.findIndex((_, i) => {
      const [x, y] = slicerPlateCorner(i, blocks.length, bed);
      const e = 1e-3;
      return b[0] >= x - e && b[1] <= x + bed.widthMm + e && b[2] >= y - e && b[3] <= y + bed.depthMm + e;
    });
    const own = listed.get(part.name) ?? -1;
    const [x, y] = slicerPlateCorner(Math.max(0, own), blocks.length, bed);
    return { name: part.name, cell, listed: own, center: [(b[0] + b[1]) / 2 - x - bed.widthMm / 2, (b[2] + b[3]) / 2 - y - bed.depthMm / 2] };
  });
  return { plates: blocks.length, pieces };
}
