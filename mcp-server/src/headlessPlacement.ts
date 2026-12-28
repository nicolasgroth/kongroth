/**
 * @file mcp-server/src/headlessPlacement.ts
 * @description Colocación en espacio libre del MCP headless: las piezas nuevas (primitiva, texto,
 * rosca, SVG, molde) van al primer hueco libre de la cama sin solapar las cajas envolventes de la
 * escena, salvo `placement: 'origin'` o una posición explícita.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { placeInFreeSpot, type BedSize } from '../../src/core/scene/freeSpot';
import type { MeshData, SceneObject, Vec3 } from '../../src/types/kura';

/** `free` (por defecto): primer hueco libre de la cama; `origin`: centro de la escena. */
export type HeadlessPlacement = 'free' | 'origin';

/** Colocador de una pieza nueva: `place` es `undefined` si va al origen; `fits` dice si la última cupo en la cama. */
export interface HeadlessPlacer {
  place: ((mesh: MeshData) => Vec3) | undefined;
  fits: boolean;
}

/** Colocador en el primer hueco libre frente a `scene`, salvo que se pida `origin`. */
export function freePlacer(
  scene: readonly SceneObject[],
  bed: BedSize,
  placement: HeadlessPlacement = 'free',
  rotation?: Vec3,
  scale?: Vec3,
): HeadlessPlacer {
  const placer: HeadlessPlacer = { place: undefined, fits: true };
  if (placement === 'origin') return placer;
  placer.place = (mesh) => {
    const spot = placeInFreeSpot(scene, mesh, rotation, scale, bed);
    placer.fits = spot.fits;
    return spot.position;
  };
  return placer;
}
