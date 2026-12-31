/**
 * @file src/store/importGrouping.ts
 * @description Agrupación en escena de lo importado: cada placa del laminador (Bambu/Orca) queda en un
 * grupo con su nombre («Placa N» si no lo tiene) y cada conjunto montado en un grupo con el nombre del
 * archivo. Devuelve también los avisos (cuántas placas, si juntas exceden la cama, montaje conservado). Aparte, el
 * vínculo de partes (`importedPieceRefs`): las partes de un mismo objeto de un 3MF quedan vinculadas, sin grupo.
 * Usa el modelo de grupos de `src/core/scene/groups.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as engine from '../engine';
import { MAX_GROUPS, MAX_GROUP_NAME } from '../core/scene/groups';
import { importPieceRefs, PIECE_ID_PREFIX } from '../core/scene/pieceLinks';
import { makeId } from '../core/scene/sceneObjects';
import type { SceneGroup, SceneObject } from '../types/kura';
import type { ExceededSize } from './importExceedsBed';
import type { Translate } from './modelImportNotices';

export interface ImportGrouping {
  /** Objetos creados con su `groupRef` (mismo orden que la entrada). */
  objects: SceneObject[];
  groups: SceneGroup[];
  notices: string[];
  /** Algún aviso ya dice que lo importado no cabe en la cama. */
  exceedsBed: boolean;
  /**
   * Archivos con placas de un laminador (P7): sus grupos «Placa N», para ofrecer «Convertir en placas» en el aviso.
   * `notice` es el índice en `notices` del aviso de ese archivo.
   */
  plateOffers: Array<{ fileName: string; count: number; groupIds: string[]; notice: number }>;
}

/** Nombre visible de una bandeja: el que le puso el laminador o «Placa N». */
export const trayName = (tray: { name?: string; plateNumber: number }, tr: Translate): string =>
  tray.name ?? tr('importReal.plateName', { n: tray.plateNumber });

/**
 * Agrupa los objetos creados (`created[i]` viene de `placed[i]`) según los conjuntos de cada modelo.
 * No pasa de `MAX_GROUPS` contando los grupos que ya tiene la escena. `exceeds` dice si unas piezas, juntas, no caben en la
 * cama, y sus medidas.
 */
export function groupImported(
  models: engine.ImportedModel[],
  placed: engine.PlacedPart[],
  created: SceneObject[],
  existingGroups: number,
  exceeds: (pieces: readonly SceneObject[]) => ExceededSize | null,
  tr: Translate,
): ImportGrouping {
  const objects = [...created];
  const groups: SceneGroup[] = [];
  const notices: string[] = [];
  let exceedsBed = false;
  const plateOffers: ImportGrouping['plateOffers'] = [];
  const indexOf = new Map<engine.ImportedPart, number>();
  placed.forEach((p, i) => indexOf.set(p.part, i));
  const grouped = new Set<number>();

  for (const model of models) {
    const clusters = engine.clustersOf(model);
    const base = model.fileName.replace(/\.[^.]+$/, '');
    let assemblies = 0;
    const plateGroups: string[] = [];
    for (const cluster of clusters) {
      const members = cluster.parts
        .map((i) => indexOf.get(model.parts[i]))
        .filter((i): i is number => i !== undefined && !grouped.has(i) && (grouped.add(i), true));
      if (members.length === 0 || (cluster.kind === 'assembly' && members.length < 2)) continue;
      if (existingGroups + groups.length >= MAX_GROUPS) break;
      const name = cluster.kind === 'plate'
        ? trayName(cluster, tr)
        : assemblies > 0 ? `${base} ${assemblies + 1}` : base;
      const group: SceneGroup = { id: makeId('grp'), name: name.slice(0, MAX_GROUP_NAME), visible: true, locked: false, collapsed: false };
      groups.push(group);
      for (const i of members) objects[i] = { ...objects[i], groupRef: group.id };
      if (cluster.kind === 'assembly') assemblies++;
      else plateGroups.push(group.id);
    }

    const plateCount = clusters.filter((c) => c.kind === 'plate').length;
    if (plateCount >= 2) {
      const size = exceeds(model.parts.flatMap((part) => objects[indexOf.get(part) ?? -1] ?? []));
      exceedsBed ||= size !== null;
      notices.push(size
        ? tr('importReal.platesExceedBed', { name: model.fileName, count: plateCount, ...size })
        : tr('importReal.plates', { name: model.fileName, count: plateCount }));
      if (plateGroups.length >= 2) plateOffers.push({ fileName: model.fileName, count: plateGroups.length, groupIds: plateGroups, notice: notices.length - 1 });
    } else if (assemblies > 0) {
      notices.push(tr('importReal.assembled', { name: model.fileName }));
    }
  }
  return { objects, groups, notices, exceedsBed, plateOffers };
}

/**
 * Vínculo de partes de cada pieza colocada (`placed[i]`): las partes de un mismo ítem de `<build>` de un 3MF con dos o
 * más partes comparten un id nuevo (`core/scene/pieceLinks.ts`); el resto, `undefined`. No toca grupos.
 */
export function importedPieceRefs(models: readonly engine.ImportedModel[], placed: readonly engine.PlacedPart[]): Array<string | undefined> {
  const modelOf = new Map<engine.ImportedPart, number>();
  models.forEach((m, i) => { for (const part of m.parts) modelOf.set(part, i); });
  return importPieceRefs(placed.map((p) => {
    const model = modelOf.get(p.part) ?? -1;
    return { model, format: models[model]?.format ?? '', group: p.part.group };
  }), () => makeId(PIECE_ID_PREFIX));
}
