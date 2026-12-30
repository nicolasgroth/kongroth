/**
 * @file src/project/storedHoleOwner.ts
 * @description De qué pieza es un hueco (`holeOf`) en el archivo `.kura` y en el borrador de recuperación: qué huecos lo llevan
 * al guardar y si es válido al leer. Se escribe solo cuando, sin él, el hueco se abriría con otra pieza (`core/scene/holeOwner.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { isPiece, isPlainHole, unclearHoles } from '../core/scene/holeOwner';
import { DEFAULT_LAYOUT } from '../core/scene/layoutPoses';
import { layoutContextOf } from '../store/sceneLayout';
import type { ObjectMetadata, ProjectDocument, ProjectSceneSnapshot } from './projectSchema';

const NONE: ReadonlySet<string> = new Set();

/** Los huecos de una instantánea que llevan su pieza en el archivo. Se leerá con la cama del proyecto y sin placa activa. */
export function holesWithOwner(
  { objects, plates = [], layout = DEFAULT_LAYOUT }: ProjectSceneSnapshot,
  { printerProfile, customBedDimensions }: Pick<ProjectDocument, 'printerProfile' | 'customBedDimensions'>,
): ReadonlySet<string> {
  if (!objects.some((o) => o?.holeOf)) return NONE;
  return unclearHoles(objects, layout, layoutContextOf({ plates, activePlateId: null, printerProfile, customBedDimensions }));
}

/** Cada `holeOf` leído está en un hueco suelto y nombra una pieza de esa misma instantánea. */
export function validHoleOwners(objects: readonly Pick<ObjectMetadata, 'id' | 'role' | 'metadata' | 'holeOf'>[]): boolean {
  if (objects.every((o) => o.holeOf === undefined)) return true;
  const pieces = new Set(objects.filter(isPiece).map((o) => o.id));
  return objects.every((o) => o.holeOf === undefined || (isPlainHole(o) && !!o.holeOf && pieces.has(o.holeOf)));
}
