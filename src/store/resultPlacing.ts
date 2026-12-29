/**
 * @file src/store/resultPlacing.ts
 * @description Paso entre «el motor terminó» y «el resultado está en la escena». Colocar mallas grandes ocupa la página
 * medio segundo o más y no se puede interrumpir: antes de empezar se atienden los clics que ya venían en camino (con
 * Cancelar todavía encendido, y uno aceptado cancela de verdad), se apaga Cancelar con su motivo y se deja pintar. Así
 * nunca hay un «Sí, cancelar» a la vista que no haga nada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { EngineCancelledError } from '../core/operations/engineClient';
import type { SceneObject } from '../types/kura';
import { getCreasedMesh, MAX_CREASED_TRIANGLES } from '../utils/creasedNormals';
import { APPLY_BLOCKED_REASON } from './cancelReasons';
import { nextFrame } from './saveProgress';

export interface PlacingDeps {
  /** Consume la cancelación que se confirmó sin tarea del motor viva; true si había una. */
  takeCancel: () => boolean;
  /** Apaga Cancelar en el cuadro con el motivo. */
  block: (reason: string) => void;
}

/** Se llama con el resultado en la mano y la escena intacta; lanza `EngineCancelledError` si se canceló a tiempo. */
export async function beginPlacing({ takeCancel, block }: PlacingDeps): Promise<void> {
  await nextFrame();
  if (takeCancel()) throw new EngineCancelledError();
  block(APPLY_BLOCKED_REASON);
  await nextFrame();
}

/** Prepara el sombreado de cada pieza nueva en su propio turno: al entrar a la escena el visor ya lo encuentra hecho. */
export async function warmShading(parts: readonly Pick<SceneObject, 'mesh'>[]): Promise<void> {
  for (const { mesh } of parts) {
    if (mesh.indices.length === 0 || mesh.indices.length / 3 > MAX_CREASED_TRIANGLES) continue;
    getCreasedMesh(mesh.positions, mesh.indices);
    await nextFrame();
  }
}
