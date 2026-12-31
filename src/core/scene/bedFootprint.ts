/**
 * @file src/core/scene/bedFootprint.ts
 * @description Huella de una pieza frente a su cama, con la pieza medida desde el centro de la cama (como se exporta):
 * si se sale, cuánto miden varias juntas y si caben. Solo ancho y fondo; la altura no cuenta. La usan el escritor de 3MF,
 * para saber si una bandeja quedó corrida, y los avisos de exportar e importar algo que no cabe en su cama.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { SceneObject } from '../../types/kura';
import { exactWorldBounds } from './meshBox';

/** Ancho y fondo de una cama, en mm. */
export interface BedArea {
  widthMm: number;
  depthMm: number;
}

/** Holgura del borde: la misma con que el visor marca una pieza fuera de volumen. */
export const EDGE_MM = 0.05;

/** true si la pieza se sale del ancho o del fondo de la cama centrada en el origen. */
export function outsideBed(o: SceneObject, bed: BedArea): boolean {
  const b = exactWorldBounds(o);
  const w = bed.widthMm / 2 + EDGE_MM;
  const d = bed.depthMm / 2 + EDGE_MM;
  return b.minX < -w || b.maxX > w || b.minZ < -d || b.maxZ > d;
}

/** Ancho y fondo que ocupan las piezas juntas, sin moverlas entre sí, medidos por sus vértices. Infinito negativo sin piezas. */
export function jointSize(objects: readonly SceneObject[]): BedArea {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const o of objects) {
    const b = exactWorldBounds(o);
    minX = Math.min(minX, b.minX);
    maxX = Math.max(maxX, b.maxX);
    minZ = Math.min(minZ, b.minZ);
    maxZ = Math.max(maxZ, b.maxZ);
  }
  return { widthMm: maxX - minX, depthMm: maxZ - minZ };
}

/** true si las piezas, sin moverlas entre sí, caben juntas en la cama. */
export function fitTogether(objects: readonly SceneObject[], bed: BedArea): boolean {
  const { widthMm, depthMm } = jointSize(objects);
  return widthMm <= bed.widthMm + 2 * EDGE_MM && depthMm <= bed.depthMm + 2 * EDGE_MM;
}
