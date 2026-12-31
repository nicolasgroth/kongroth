/**
 * @file src/project/storedHoleOwner.ts
 * @description De qué pieza es un hueco (`holeOf`, `core/scene/holeOwner.ts`) en el archivo `.kongroth` y en el borrador de
 * recuperación: lo que se escribe al guardar y si es válido al leer. `null` dice que no es de ninguna; ausente, que aún no se
 * decide (proyectos de versiones anteriores).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { isPiece, isPlainHole } from '../core/scene/holeOwner';
import type { SceneObject } from '../types/kura';

type Stored = Pick<SceneObject, 'id' | 'role' | 'metadata' | 'holeOf'>;

const pieceIds = (objects: readonly Stored[]): ReadonlySet<string> => new Set(objects.filter(isPiece).map((o) => o.id));
// Un objeto nulo no es asunto de aquí: lo rechaza la validación de la escena, con su error.
const isValid = (o: Stored, pieces: ReadonlySet<string>): boolean =>
  o?.holeOf === undefined || (isPlainHole(o) && (o.holeOf === null || pieces.has(o.holeOf)));

/**
 * Los objetos de una instantánea con su `holeOf`, para guardarlos. Uno que al abrir se rechazaría se omite: se pierde de qué
 * pieza era ese hueco, no el proyecto.
 */
export function withStorableOwners<T extends Stored>(objects: readonly T[]): readonly T[] {
  if (objects.every((o) => o?.holeOf === undefined)) return objects;
  const pieces = pieceIds(objects);
  return objects.map((o) => {
    if (isValid(o, pieces)) return o;
    const { holeOf: _drop, ...bare } = o;
    return bare as T;
  });
}

/** Cada `holeOf` leído está en un hueco suelto y nombra una pieza de esa misma instantánea, o ninguna. */
export function validHoleOwners(objects: readonly Stored[]): boolean {
  if (objects.every((o) => o?.holeOf === undefined)) return true;
  const pieces = pieceIds(objects);
  return objects.every((o) => isValid(o, pieces));
}
