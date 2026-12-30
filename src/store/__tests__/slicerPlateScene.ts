/**
 * @file src/store/__tests__/slicerPlateScene.ts
 * @description Escena de prueba con varias placas para el 3MF del laminador: dos piezas por placa, casi en los bordes de
 * una cama de 180 mm, y la lectura del archivo como lo ve un laminador (la placa de cada pieza sale de su posición).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { read3MF } from '../../engine/io/threeMfImport';
import { slicerPlateCorner, type SlicerBed } from '../../engine/io/slicerPlateGrid';
import { SLICER_PROJECT_SETTINGS_PATH, type SlicerProjectSample } from '../../engine/io/slicerProjectSample';
import type { SceneObject } from '../../types/kura';
import type { ScenePlate } from '../../types/plates';
import { withoutKuraScene } from '../../engine/__tests__/trayMeasure';
import { useKuraStore } from '../useKuraStore';
import { addBox, resetStore, store } from './storeTestUtils';

/** Centros [X, Z] respecto de la cama y lado de las dos piezas de cada placa: caben en una cama de 180 mm. */
export const PIECES = [{ at: [-75, -72], size: 20, color: '#e53935' }, { at: [70, 60], size: 30, color: '#1e88e5' }] as const;

/** Nombres de perfil de una impresora inventada, sin cama (como los que guardaba la versión anterior). */
export const PROFILE: SlicerProjectSample = {
  version: '1.5.3.5', printerSettingsId: 'Impresora de prueba 0.4 nozzle', printSettingsId: '0.20mm Standard',
  filamentSettingsIds: ['PLA'], printerModel: 'Impresora de prueba', defaultPrintProfile: '0.20mm Standard',
};

/** Un 3MF de laminador con ese perfil, la cama indicada y claves que nunca deben salir. */
export function slicerProjectFile(printableArea?: unknown, extra: Record<string, unknown> = {}): Uint8Array {
  return zipSync({
    '3D/3dmodel.model': strToU8('<model/>'),
    [SLICER_PROJECT_SETTINGS_PATH]: strToU8(JSON.stringify({
      version: PROFILE.version, name: 'project_settings', from: 'project', printer_settings_id: PROFILE.printerSettingsId,
      print_settings_id: PROFILE.printSettingsId, filament_settings_id: PROFILE.filamentSettingsIds, printer_model: PROFILE.printerModel,
      default_print_profile: PROFILE.defaultPrintProfile, ...(printableArea === undefined ? {} : { printable_area: printableArea }), ...extra,
    })),
  });
}

/** `printable_area` de una cama rectangular con origen en cero, como la escribe el laminador. */
export const rectangle = (w: number, d = w) => ['0x0', `${w}x0`, `${w}x${d}`, `0x${d}`];

/** Escena vacía con la cama de Kurra indicada. */
export async function emptyScene(bedMm = 256): Promise<void> {
  await resetStore();
  useKuraStore.setState({
    plates: [], activePlateId: null, groups: [], layout: 'print', plateSolo: false, projectName: null, toastHistory: [],
    customBedDimensions: { width: bedMm, depth: bedMm, height: 256 },
  });
}

/** `count` placas (la de índice `empty` sin piezas) con dos piezas cada una, sobre una cama de Kurra de `bedMm`. */
export async function platesScene(count: number, { bedMm = 256, empty = -1 } = {}): Promise<SceneObject[]> {
  await emptyScene(bedMm);
  const plates: ScenePlate[] = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, name: `Placa ${i + 1}`, origin: [i * (bedMm + 40), 0] }));
  const made: SceneObject[] = [];
  for (const [i, plate] of plates.entries()) {
    if (i === empty) continue;
    for (const [k, piece] of PIECES.entries()) {
      const box = await addBox(piece.size, [0, 0, 0], { name: `${plate.name} pieza ${k + 1}` });
      made.push({ ...box, plateRef: plate.id, color: piece.color, position: [plate.origin[0] + piece.at[0], box.position[1], plate.origin[1] + piece.at[1]] });
    }
  }
  useKuraStore.setState({ objects: made, plates, activePlateId: plates[0].id, selectedIds: [] });
  return store().objects;
}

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

/** Preferencias del navegador en memoria para una prueba. */
export function memoryStorage() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}
