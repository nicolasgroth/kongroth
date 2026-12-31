/**
 * @file src/core/scene/__tests__/copyFixtures.ts
 * @description Pieza mínima (caja cuadrada apoyada en la cama) para las pruebas de ubicación de copias.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { SceneObject, Vec3 } from '../../../types/kura';

/** Caja de `size` mm de lado con su centro en planta en `[x, z]`. */
export function solidAt(id: string, size: number, [x, z]: readonly [number, number], extra: Partial<SceneObject> = {}): SceneObject {
  const h = size / 2;
  const mesh = { positions: new Float32Array([-h, 0, -h, h, 0, h, h, size, -h]), indices: new Uint32Array([0, 1, 2]) };
  return { id, name: id, role: 'solid', visible: true, locked: false, color: '#fff', position: [x, 0, z], rotation: [0, 0, 0], scale: [1, 1, 1], mesh, ...extra } as SceneObject;
}

/** Cubo cerrado de `size` mm, con su base en `position`. */
export function cube(id: string, size: number, position: Vec3, extra: Partial<SceneObject> = {}): SceneObject {
  const h = size / 2;
  const v = [[-h, 0, -h], [h, 0, -h], [h, size, -h], [-h, size, -h], [-h, 0, h], [h, 0, h], [h, size, h], [-h, size, h]];
  const f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  const mesh = { positions: new Float32Array(v.flat()), indices: new Uint32Array(f) };
  return { ...solidAt(id, size, [0, 0]), mesh, stats: { isManifold: true } as SceneObject['stats'], position, ...extra };
}
