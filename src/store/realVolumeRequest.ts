/**
 * @file src/store/realVolumeRequest.ts
 * @description Volumen real de una pieza (partes que se cruzan unidas, `engine/measure/realVolume.ts`) pedido al
 * Worker del motor y recordado por malla. Las mallas son inmutables (cada edición crea otra) y el cálculo es por malla
 * local, así que mover, girar o escalar no lo repite, salvo un modelo chico muy agrandado (`meshForVolume`). Sin pedir nada al Worker: una malla vacía, una chica que el filtro
 * resuelve aquí mismo (`closedParts`: va al Worker si hace falta Manifold o si pasa de su tope) o una grande y manifold con un solo
 * cuerpo ya contado (`peekMeshBodies`, la cuenta que dejó la importación). Un fallo del Worker o del WASM no rechaza:
 * resuelve `unverified` (la suma, sin afirmar un cruce). Ni ese ni `failed` (la unión falló) se recuerdan, porque pueden
 * ser pasajeros y el pedido siguiente lo intenta de nuevo; los demás sí.
 * Cola propia: al motor va un cálculo a la vez; los demás esperan aquí. Quien mira una pieza (inspector, Medir) la
 * suelta al cambiar de pieza (`watchRealVolume`): un pedido que nadie mira y sigue en esta cola se quita; el que ya
 * corre se cancela en suave solo si es la única tarea del motor (ver `realVolumeWorkerRunner`), y lo cancelado no se
 * recuerda. `measure_object` del Command Bus nunca suelta el suyo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { getEngineClient, type EngineClientWithLoad } from '../core/operations/engineClient';
import { measureEngineContext } from '../core/operations/measureOperations';
import { peekMeshBodies } from '../core/scene/meshBodies';
import { isLastingRealVolume, realVolumeByFilter, type RealVolume } from '../engine/measure/realVolume';
import { meshForVolume, type VolumeMesh } from '../engine/measure/volumeMesh';
import type { SceneObject } from '../types/kura';

type Piece = Pick<SceneObject, 'mesh' | 'stats' | 'scale'>;

/** Un cálculo en el motor. */
export interface RealVolumeJob {
  promise: Promise<RealVolume>;
  /** Cancela si no perjudica a otra tarea del motor; true si canceló (su resultado ya no llega). */
  cancel(): boolean;
}

type Runner = (mesh: VolumeMesh) => RealVolumeJob;

/**
 * Pedido al Worker de `client`; solo posiciones e índices viajan (el cliente los copia y transfiere). Cancelar es la
 * cancelación suave del cliente, y solo si este es el único pedido del motor: la suave deja al Worker terminando el
 * cálculo descartado y, si otra tarea espera detrás más de `SOFT_CANCEL_GRACE_MS`, lo reinicia y la reencola. Con
 * otra tarea corriendo o en cola (una exportación, una operación del usuario) no se cancela: el cálculo termina y se
 * recuerda, y nadie más pierde su turno ni su Worker.
 */
export function realVolumeWorkerRunner(client: () => EngineClientWithLoad): Runner {
  return (mesh) => {
    const engine = client();
    const job = engine.run(measureEngineContext(), 'realVolume', { mesh: { positions: mesh.positions, indices: mesh.indices, enlargedBy: mesh.enlargedBy } });
    return {
      promise: job.promise,
      cancel: () => {
        if (engine.pendingCount() > 1) return false;
        job.cancel('soft');
        return true;
      },
    };
  };
}

const workerRunner = realVolumeWorkerRunner(getEngineClient);
let runner: Runner = workerRunner;

/** Solo pruebas: reemplaza el pedido al Worker (sin argumento vuelve al Worker) y vacía la cola. */
export function setRealVolumeRunner(next?: Runner): void {
  runner = next ?? workerRunner;
  for (const entry of [...waiting.splice(0), ...(running ? [running] : [])]) {
    entry.dropped = true;
    settle(entry, unverifiedOf(entry.sumMm3));
  }
}

/** Un pedido vivo (en esta cola o en el motor) y cuántos lo miran. */
interface Entry {
  mesh: VolumeMesh;
  sumMm3: number;
  holders: number;
  promise: Promise<RealVolume>;
  resolve: (r: RealVolume) => void;
  job?: RealVolumeJob;
  /** Se quitó o canceló: su respuesta, si llega, se ignora. */
  dropped: boolean;
}

const done = new WeakMap<object, RealVolume>();
const live = new WeakMap<object, Entry>();
const waiting: Entry[] = [];
let running: Entry | null = null;

/** El cálculo no llegó a responder: la suma, sin afirmar que las partes se crucen. */
const unverifiedOf = (sumMm3: number): RealVolume => ({ kind: 'unverified', sumMm3 });

/**
 * Hasta aquí el filtro del motor corre en el hilo principal: unos milisegundos, y unos 20 la primera vez con los
 * triángulos en desorden. Una malla mayor lo hace en el Worker.
 */
const MAIN_THREAD_FILTER_TRIANGLES = 5_000;

/** Pasos de la comprobación de cáscaras en el hilo principal (hasta unos 30 ms); lo que no alcance, lo decide el Worker. */
const MAIN_THREAD_CHECKS = 3e5;

/** Hasta aquí toda malla pasa por el filtro en el Worker (decenas de milisegundos, y cientos si es hueca; Manifold solo se usa si hace falta). */
const ALWAYS_CHECKED_TRIANGLES = 100_000;

const filtered = new WeakMap<object, boolean>();

/**
 * El filtro del motor sobre una malla chica, recordado por malla: falso si ninguna parte puede cruzarse. Si basta para
 * dar una cifra aproximada (malla abierta, huecos que se salen), el resultado queda recordado sin pedir nada al Worker;
 * `limit` no se recuerda, porque puede ser solo el tope de aquí.
 */
function passesFilter(mesh: VolumeMesh): boolean {
  let passes = filtered.get(mesh);
  if (passes === undefined) {
    const known = realVolumeByFilter(mesh, { maxChecks: MAIN_THREAD_CHECKS });
    filtered.set(mesh, (passes = known?.kind !== 'none'));
    if (known && passes && known.kind !== 'limit') done.set(mesh, known);
  }
  return passes;
}

/**
 * Si el volumen de la pieza podría no ser la suma (partes que se cruzan) o ser aproximado. Falso: el volumen es la suma
 * y no se pide nada. Una malla chica pasa aquí por el filtro del motor; una mayor no se recorre en el hilo principal y la
 * decide el Worker. Sobre `ALWAYS_CHECKED_TRIANGLES`, una malla manifold con un solo cuerpo en la cuenta guardada (la de
 * la importación) no se pide: un modelo de una parte no gasta cálculo. Límite conocido: esa cuenta es por vértices, así
 * que dos partes que se cruzan y comparten solo un punto cuentan como una y sale la suma.
 */
export function mayHaveCrossingParts(obj: Piece): boolean {
  if (obj.stats.triangles === 0) return false;
  if (obj.stats.triangles <= MAIN_THREAD_FILTER_TRIANGLES) return passesFilter(meshForVolume(obj));
  if (obj.stats.triangles <= ALWAYS_CHECKED_TRIANGLES || !obj.stats.isManifold) return true;
  const bodies = peekMeshBodies(obj.mesh);
  return bodies === undefined || bodies === null || bodies > 1;
}

/** El resultado ya calculado para la malla que se mide (`meshForVolume`), si lo hay. */
export function peekRealVolume(mesh: VolumeMesh): RealVolume | undefined {
  return done.get(mesh);
}

/** Cierra el pedido (resuelto, quitado o cancelado) y deja pasar al siguiente. */
function settle(entry: Entry, r: RealVolume): void {
  if (live.get(entry.mesh) === entry) live.delete(entry.mesh);
  if (running === entry) running = null;
  entry.resolve(r);
  pump();
}

function pump(): void {
  if (running) return;
  const next = waiting.shift();
  if (!next) return;
  running = next;
  try {
    const job = runner(next.mesh);
    next.job = job;
    job.promise.then(
      (r) => {
        if (next.dropped) return;
        if (isLastingRealVolume(r)) done.set(next.mesh, r);
        settle(next, r);
      },
      () => {
        if (!next.dropped) settle(next, unverifiedOf(next.sumMm3));
      },
    );
  } catch {
    settle(next, unverifiedOf(next.sumMm3));
  }
}

/** Ya no lo mira nadie: se quita de la cola o se cancela si corre (cuando no perjudica a otra tarea). */
function abandon(entry: Entry): void {
  if (entry.dropped || live.get(entry.mesh) !== entry) return;
  const queued = waiting.indexOf(entry);
  if (queued >= 0) waiting.splice(queued, 1);
  else if (running !== entry || !entry.job?.cancel()) return;
  entry.dropped = true;
  settle(entry, unverifiedOf(entry.sumMm3));
}

/** Un pedido que se mira: `release` lo suelta (el inspector y Medir al cambiar de pieza o cerrarse). */
export interface RealVolumeWatch {
  promise: Promise<RealVolume>;
  release(): void;
}

const NOOP = (): void => {};

/**
 * Volumen real de la malla local de la pieza: del recuerdo, del pedido vivo o de uno nuevo en la cola. Al soltarlo
 * sin que nadie más lo mire, lo que se descarta resuelve `unverified` sin recordarse (nadie espera ese valor).
 */
export function watchRealVolume(obj: Piece): RealVolumeWatch {
  const mesh = meshForVolume(obj);
  const known = done.get(mesh);
  if (known) return { promise: Promise.resolve(known), release: NOOP };
  if (!mayHaveCrossingParts(obj)) return { promise: Promise.resolve({ kind: 'none', sumMm3: obj.stats.volumeMm3 }), release: NOOP };
  let entry = live.get(mesh);
  if (!entry) {
    let resolve: (r: RealVolume) => void = NOOP;
    const promise = new Promise<RealVolume>((r) => (resolve = r));
    entry = { mesh, sumMm3: obj.stats.volumeMm3, holders: 0, promise, resolve, dropped: false };
    live.set(mesh, entry);
    waiting.push(entry);
  }
  const held = entry;
  held.holders++;
  pump();
  let released = false;
  return {
    promise: held.promise,
    release: () => {
      if (released) return;
      released = true;
      // Un instante después: si en el mismo paso vuelve a mirarla (React en modo estricto desmonta y monta de nuevo),
      // el pedido sigue y no se cancela para pedirlo otra vez.
      if (--held.holders === 0) queueMicrotask(() => held.holders === 0 && abandon(held));
    },
  };
}

/** Como `watchRealVolume`, sin soltarlo nunca (`measure_object`: el pedido termina siempre). */
export function requestRealVolume(obj: Piece): Promise<RealVolume> {
  return watchRealVolume(obj).promise;
}
