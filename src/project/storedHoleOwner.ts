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

type Bed = Pick<ProjectDocument, 'printerProfile' | 'customBedDimensions'>;
type Scene = Pick<ProjectSceneSnapshot, 'objects' | 'plates' | 'layout'>;

const NONE: ReadonlySet<string> = new Set();
/** Por lista de objetos, que es inmutable: el borrador automático vuelve a pasar por los mismos pasos de deshacer. */
const known = new WeakMap<readonly unknown[], Omit<Scene, 'objects'> & Bed & { holes: ReadonlySet<string> }>();

/** Los huecos de una instantánea que llevan su pieza en el archivo. Se leerá con la cama del proyecto y sin placa activa. */
export function holesWithOwner(scene: Scene, bed: Bed): ReadonlySet<string> {
  if (!scene.objects.some((o) => o?.holeOf)) return NONE;
  const last = known.get(scene.objects);
  if (last && last.plates === scene.plates && last.layout === scene.layout
    && last.printerProfile === bed.printerProfile && last.customBedDimensions === bed.customBedDimensions) return last.holes;
  const holes = decide(scene, bed);
  const { printerProfile, customBedDimensions } = bed;
  known.set(scene.objects, { plates: scene.plates, layout: scene.layout, printerProfile, customBedDimensions, holes });
  return holes;
}

function decide({ objects, plates = [], layout = DEFAULT_LAYOUT }: Scene, { printerProfile, customBedDimensions }: Bed): ReadonlySet<string> {
  return unclearHoles(objects, layout, layoutContextOf({ plates, activePlateId: null, printerProfile, customBedDimensions }));
}

/** Cada `holeOf` leído está en un hueco suelto y nombra una pieza de esa misma instantánea. */
export function validHoleOwners(objects: readonly Pick<ObjectMetadata, 'id' | 'role' | 'metadata' | 'holeOf'>[]): boolean {
  if (objects.every((o) => o.holeOf === undefined)) return true;
  const pieces = new Set(objects.filter(isPiece).map((o) => o.id));
  return objects.every((o) => o.holeOf === undefined || (isPlainHole(o) && !!o.holeOf && pieces.has(o.holeOf)));
}
