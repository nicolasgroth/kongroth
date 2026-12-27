/**
 * @file src/core/scene/warningNames.ts
 * @description Lista de nombres de piezas en un aviso de exportación: completa para el bus y el MCP, abreviada en pantalla.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { SceneObject } from '../../types/kura';

/** Largo máximo de cada nombre en el texto de pantalla, donde el aviso se resume. */
const SHORT_NAME = 32;
const clipped = (name: string) => (name.length > SHORT_NAME ? `${name.slice(0, SHORT_NAME - 1)}…` : name);

/** Nombres separados por comas; con `short`, hasta dos, o el primero y cuántos más («Base +4»). */
export function listNames(objects: readonly SceneObject[], short: boolean): string {
  if (!short) return objects.map((o) => o.name).join(', ');
  return objects.length > 2 ? `${clipped(objects[0].name)} +${objects.length - 1}` : objects.map((o) => clipped(o.name)).join(', ');
}
