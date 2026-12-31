/**
 * @file mcp-server/src/headlessRealVolume.ts
 * @description Volumen real de un objeto de la escena sin interfaz (`computeRealVolume`, la misma función que corre el
 * Worker de la app), recordado por malla como en la app: la escena guarda cada malla sin editarla en el lugar (cada
 * operación crea otra), así que repetir `kongroth_measure_object` no repite la unión. La clave es la malla guardada, no la
 * copia que entrega `getObject`. `failed` y `unverified` no se recuerdan: un fallo puede ser pasajero.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { computeRealVolume, isLastingRealVolume, meshForVolume, type RealVolume } from '../../src/engine/measure';
import type { KuraHeadlessEngine } from './headlessEngine.js';

const known = new WeakMap<object, RealVolume>();

/** Volumen real de la malla local del objeto `objectId` (un id que no existe lanza el error de siempre). */
export async function headlessRealVolume(headless: KuraHeadlessEngine, objectId: string): Promise<RealVolume> {
  const stored = headless.readonlyObjects().find((o) => o.id === objectId) ?? headless.getObject(objectId);
  const mesh = meshForVolume(stored);
  const hit = known.get(mesh);
  if (hit) return hit;
  const r = await computeRealVolume(mesh);
  // Un fallo puede ser pasajero: no se recuerda y la medición siguiente lo intenta de nuevo.
  if (isLastingRealVolume(r)) known.set(mesh, r);
  return r;
}
