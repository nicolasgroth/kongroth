/**
 * @file src/engine/measure/volumeMesh.ts
 * @description Malla en la que se mide el volumen real de un objeto. Los umbrales están en mm (`volumeNoise.ts`), y un
 * modelo dibujado en metros o en pulgadas guarda su malla chica con una escala grande («Escalar ×1000»): ahí un cruce de
 * medio litro queda bajo el umbral. Esa malla se mide agrandada, cerca de su tamaño real; las demás, tal cual.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshData, SceneObject } from '../../types/kura';
import { signedVolumeMm3 } from '../meshOrientation';
import { VOLUME_WITH_RELATIVE_NOISE_MM3 } from './volumeNoise';

/** Malla a medir. `enlargedBy`: cuántas veces más grande es que la del objeto (sin él, es la misma). */
export type VolumeMesh = Pick<MeshData, 'positions' | 'indices'> & { enlargedBy?: number };

/** Las mallas ya agrandadas, por malla de origen y aumento. */
const enlarged = new WeakMap<object, Map<number, VolumeMesh>>();

function enlarge(mesh: VolumeMesh, times: number): VolumeMesh {
  // Con un volumen así ya manda el umbral relativo, que da lo mismo a cualquier escala.
  if (Math.abs(signedVolumeMm3(mesh)) >= VOLUME_WITH_RELATIVE_NOISE_MM3) return mesh;
  return { positions: mesh.positions.map((x) => x * times), indices: mesh.indices, enlargedBy: times };
}

/**
 * La malla en la que se mide el volumen del objeto: la suya, o agrandada si el objeto la muestra al doble o más y es tan
 * chica que manda un umbral fijo. El aumento es la mayor potencia de dos que no pasa de la escala: multiplicar por ella
 * no redondea ningún vértice, y un cambio chico de escala no obliga a medir de nuevo. La misma malla y el mismo aumento
 * dan siempre el mismo objeto, así que sirve de clave para recordar el resultado.
 */
export function meshForVolume({ mesh, scale }: Pick<SceneObject, 'mesh' | 'scale'>): VolumeMesh {
  const times = 2 ** Math.floor(Math.log2(Math.cbrt(Math.abs(scale[0] * scale[1] * scale[2]))));
  if (!(times >= 2 && Number.isFinite(times))) return mesh;
  let known = enlarged.get(mesh);
  if (!known) enlarged.set(mesh, (known = new Map()));
  let measured = known.get(times);
  if (!measured) known.set(times, (measured = enlarge(mesh, times)));
  return measured;
}
