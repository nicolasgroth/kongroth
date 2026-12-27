/**
 * @file src/store/importTrays.ts
 * @description Importar un 3MF de varias bandejas en un proyecto con placas: lleva cada bandeja entera a una de ellas
 * (`core/scene/trayPlacement.ts`) y dice cuáles no cupieron. En Armado las piezas quedan donde estaban y lo que cambia es
 * su pose de impresión.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as engine from '../engine';
import type { CopyBedSource } from '../core/scene/activePlateBed';
import { footprintOf, sceneFootprints } from '../core/scene/freeSpot';
import { placeTrays } from '../core/scene/trayPlacement';
import type { FootprintXZ } from '../engine/io/importPlacement';
import type { SceneObject } from '../types/kura';
import type { RestPose, SceneLayout, ScenePlate } from '../types/plates';
import { trayName } from './importGrouping';
import type { Translate } from './modelImportNotices';
import { printPosedObjects } from './sceneLayout';

/** Escena donde se importa: lo que se lee antes de saber si hay placas. */
export interface ImportScene { objects: SceneObject[]; plates?: ScenePlate[]; layout?: SceneLayout }

/** Pose de impresión de una pieza importada y su placa (sin placa, los huecos). */
export interface TrayPatch { pose?: RestPose; plateRef?: string }

export interface SettledTrays {
  /** Cambio de cada pieza, en el orden de `placed`. */
  patches: TrayPatch[];
  /** Nombres de las bandejas que no cupieron en ninguna placa. */
  outside: string[];
}

/** Bandejas de cada archivo y, aparte, sus piezas sueltas: índices en `placed`. */
function trayUnits(models: readonly engine.ImportedModel[], placed: readonly engine.PlacedPart[], tr: Translate): Array<{ name: string; members: number[] }> {
  const indexOf = new Map(placed.map((p, i) => [p.part, i]));
  return models.flatMap((model) => {
    const indices = (parts: readonly engine.ImportedPart[]) => parts.map((part) => indexOf.get(part)).filter((i): i is number => i !== undefined);
    const trays = engine.clustersOf(model).filter((c) => c.kind === 'plate');
    const inTray = new Set(trays.flatMap((t) => t.parts));
    return [
      ...trays.map((t) => ({ name: trayName(t, tr), members: indices(t.parts.map((i) => model.parts[i])) })),
      { name: model.fileName, members: indices(model.parts.filter((_, i) => !inTray.has(i))) },
    ].filter((unit) => unit.members.length > 0);
  });
}

/**
 * Reparte lo importado (ya colocado como un bloque) entre las placas del proyecto. null = no hay nada que repartir: el
 * proyecto no tiene placas, ningún archivo trae bandejas o todo quedaba bien donde estaba.
 */
export function settleImportedTrays(
  models: readonly engine.ImportedModel[], placed: readonly engine.PlacedPart[], state: ImportScene, tr: Translate,
): SettledTrays | null {
  if (!state.plates?.length || !models.some((m) => engine.clustersOf(m).some((c) => c.kind === 'plate'))) return null;
  const units = trayUnits(models, placed, tr);
  const boxOf = (i: number) => footprintOf(placed[i].mesh, placed[i].position, [0, 0, 0], [1, 1, 1]);
  const trays = units.map(({ members }) => {
    // Lo que se imprime es lo que tiene que caber; una bandeja solo de huecos se mide por ellos.
    const solids = members.filter((i) => !placed[i].part.isHole);
    return { boxes: (solids.length ? solids : members).map(boxOf).filter((b): b is FootprintXZ => b !== null) };
  });
  if (trays.some((t) => t.boxes.length === 0)) return null;
  // Con placas es el estado del store, que siempre trae perfil y medidas de cama.
  const spots = placeTrays(trays, sceneFootprints(printPosedObjects(state)), state as unknown as CopyBedSource);
  if (!spots) return null;

  const patches: TrayPatch[] = placed.map(() => ({}));
  units.forEach(({ members }, k) => {
    const { plateId, move: [dx, dz] } = spots[k];
    for (const i of members) {
      const [x, y, z] = placed[i].position;
      patches[i] = { pose: { position: [x + dx, y, z + dz], rotation: [0, 0, 0] }, ...(placed[i].part.isHole ? {} : { plateRef: plateId }) };
    }
  });
  return { patches, outside: units.filter((_, k) => !spots[k].fits).map((u) => u.name) };
}

/** Pieza importada con su reparto: en Imprimir se mueve; en Armado conserva su lugar y recibe la pose de impresión. */
export function inTray(obj: SceneObject, { pose, plateRef }: TrayPatch, layout: SceneLayout | undefined): SceneObject {
  if (!pose) return obj;
  const placed = layout === 'assembly' ? { ...obj, restPose: pose } : { ...obj, position: pose.position };
  return plateRef === undefined ? placed : { ...placed, plateRef };
}
