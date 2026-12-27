/**
 * @file src/core/operations/partsOverlapWarning.ts
 * @description Avisos de Separar cuerpos y Separar por color sobre el volumen de las piezas
 * (`docs/diseno/VOLUMEN_REAL_INSPECTOR.md`). Ninguno cambia las piezas; unirlas las fundiría, lo contrario de separar.
 * `PARTS_OVERLAP`, cuando las partes del modelo se cruzan: dice cuántas y cuánto suman de más (suma de las partes −
 * volumen de la unión, en mundo). Solo con cruce confirmado (sobre el umbral de `crossingThresholdMm3`): sobre el tope,
 * si la unión falla o si el cálculo lanza, no hay aviso. `PARTS_UNDECIDED`, cuando no se supo a qué parte van algunas
 * caras o huecos, se crucen o no las partes. Misma función del motor que el inspector.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { engineWarning, type EngineWarning } from '../../engine/engineErrors';
import { isEngineModuleBroken } from '../../engine/manifoldLifecycle';
import { computeRealVolume, worldRealVolume, type RealVolume } from '../../engine/measure/realVolume';
import { meshForVolume } from '../../engine/measure/volumeMesh';
import type { ShellUnionOptions } from '../../engine/split/splitShellUnion';
import type { SceneObject } from '../../types/kura';

/** Las caras o los huecos no se pudieron repartir entre las partes (no cuenta el tope de costo, que no dice nada del modelo). */
function isUndecided({ kind, undecided }: RealVolume): boolean {
  return kind === 'cavities' || kind === 'uncovered' || undecided === true;
}

/**
 * `PARTS_OVERLAP` con `count` y `extraMm3`, `PARTS_UNDECIDED`, o null si las partes no se cruzan, no se pudo comprobar o
 * el cálculo falló (incluso cargar Manifold): un aviso nunca impide entregar las piezas. Un error que deja inservible el módulo
 * (`isEngineModuleBroken`) sí se relanza, para que se descarte como en cualquier operación. `opts` solo para pruebas
 * (topes, unión).
 */
export async function partsOverlapWarning(obj: Pick<SceneObject, 'mesh' | 'scale'>, opts: ShellUnionOptions = {}): Promise<EngineWarning | null> {
  try {
    const local = await computeRealVolume(meshForVolume(obj), opts);
    if (isUndecided(local)) return engineWarning('PARTS_UNDECIDED');
    if (local.kind !== 'united') return null;
    const r = worldRealVolume(local, obj.scale);
    if (r.realMm3 === undefined) return null;
    return engineWarning('PARTS_OVERLAP', { count: r.count ?? 2, extraMm3: r.sumMm3 - r.realMm3 });
  } catch (err) {
    // Módulo inservible: se relanza para que se descarte (Separar fallaría igual en su próxima llamada al motor).
    if (isEngineModuleBroken(err)) throw err;
    return null;
  }
}
