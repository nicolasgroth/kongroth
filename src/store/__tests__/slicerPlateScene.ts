/**
 * @file src/store/__tests__/slicerPlateScene.ts
 * @description Escena de prueba con varias placas para el 3MF del laminador: dos piezas por placa, casi en los bordes de
 * una cama de 180 mm, y proyectos de laminador con un perfil inventado. El archivo se lee con `test/slicerView.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { strToU8, zipSync } from 'fflate';
import { SLICER_PROJECT_SETTINGS_PATH, type SlicerProjectSample } from '../../engine/io/slicerProjectSample';
import type { SceneObject } from '../../types/kura';
import type { ScenePlate } from '../../types/plates';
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

/** Escena vacía con la cama de Kongroth indicada. */
export async function emptyScene(bedMm = 256): Promise<void> {
  await resetStore();
  useKuraStore.setState({
    plates: [], activePlateId: null, groups: [], layout: 'print', plateSolo: false, projectName: null, toastHistory: [],
    customBedDimensions: { width: bedMm, depth: bedMm, height: 256 },
  });
}

/** `count` placas (la de índice `empty` sin piezas) con dos piezas cada una, sobre una cama de Kongroth de `bedMm`. */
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

/** Preferencias del navegador en memoria para una prueba. */
export function memoryStorage() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}
