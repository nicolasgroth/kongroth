/**
 * @file src/core/scene/overlap.ts
 * @description Comprobaciones de contacto entre piezas por caja envolvente en mundo, para avisar
 * antes de una booleana que no cambiaría nada (piezas que no se tocan).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import type { SceneObject } from '../../types/kura';
import { placedBox } from './meshBox';

/**
 * Caja envolvente en mundo: la caja local (guardada por malla) transformada por la matriz de la pieza. Siempre una
 * caja nueva; null si la malla está vacía.
 */
export function worldBox(obj: Pick<SceneObject, 'mesh' | 'position' | 'rotation' | 'scale'>): THREE.Box3 | null {
  return placedBox(obj);
}

const cross = (a: THREE.Box3, b: THREE.Box3, eps: number) =>
  a.min.x < b.max.x - eps && a.max.x > b.min.x + eps
  && a.min.y < b.max.y - eps && a.max.y > b.min.y + eps
  && a.min.z < b.max.z - eps && a.max.z > b.min.z + eps;
const OVERLAP_EPS = 1e-4;

/** Los de `list` que `boxesOverlap` da por cruzados con un objeto, en su orden. Las cajas se calculan una vez, al preguntar. */
export function overlapFinder<T extends Pick<SceneObject, 'mesh' | 'position' | 'rotation' | 'scale'>>(list: readonly T[]) {
  let boxes: (THREE.Box3 | null)[] | null = null;
  return (o: Pick<SceneObject, 'mesh' | 'position' | 'rotation' | 'scale'>): T[] => {
    const box = list.length > 0 ? worldBox(o) : null;
    if (!box) return [];
    const known = (boxes ??= list.map(worldBox));
    return list.filter((_, i) => !!known[i] && cross(known[i], box, OVERLAP_EPS));
  };
}

/** true si las cajas en mundo se cruzan con volumen (no basta con apoyarse cara con cara). */
export function boxesOverlap(
  a: Pick<SceneObject, 'mesh' | 'position' | 'rotation' | 'scale'>,
  b: Pick<SceneObject, 'mesh' | 'position' | 'rotation' | 'scale'>,
  eps = OVERLAP_EPS,
): boolean {
  const ba = worldBox(a);
  const bb = worldBox(b);
  return !!ba && !!bb && cross(ba, bb, eps);
}

/** Volumen prácticamente igual (la resta no quitó material). */
export function sameVolume(a: number, b: number, relTol = 1e-4): boolean {
  return Math.abs(a - b) <= Math.max(1e-6, Math.abs(a) * relTol);
}
