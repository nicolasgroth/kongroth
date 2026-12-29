/**
 * @file src/store/__tests__/heldEngine.ts
 * @description Motor de prueba sin reloj: cada tarea queda pendiente hasta que la prueba la suelta. `finish` corre la
 * tarea real en proceso y entrega su resultado; `resolve` y `reject` entregan lo que diga la prueba; cancelar la rechaza
 * como el cliente real y lo que llegue después se descarta. Sirve para cancelar en un punto exacto de la operación.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { EngineCancelledError, type EngineClient } from '../../core/operations/engineClient';
import { runEngineTaskInProcess, type EngineTaskArgs, type EngineTaskName } from '../../core/operations/engineTasks';
import type { OperationContext } from '../../core/operations/operationTypes';

export interface HeldJob {
  task: EngineTaskName;
  args: unknown;
  /** Modo con que se canceló, o null si sigue viva o terminó. */
  cancelled: 'soft' | 'hard' | null;
  settled: boolean;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  /** Corre la tarea de verdad y entrega su resultado (o su error). */
  finish: () => Promise<void>;
}

export const liveJobs = (jobs: readonly HeldJob[]) => jobs.filter((j) => !j.settled);

export function createHeldEngine(jobs: HeldJob[]): EngineClient {
  return {
    run: ((ctx: OperationContext, task: EngineTaskName, args: EngineTaskArgs<EngineTaskName>, onProgress?: (phase: string) => void) => {
      let settle: { resolve: (value: unknown) => void; reject: (error: unknown) => void };
      const promise = new Promise((resolve, reject) => {
        settle = { resolve, reject };
      });
      promise.catch(() => undefined);
      const once = (deliver: () => void) => {
        if (job.settled) return;
        job.settled = true;
        deliver();
      };
      const job: HeldJob = {
        task, args, cancelled: null, settled: false,
        resolve: (value) => once(() => settle.resolve(value)),
        reject: (error) => once(() => settle.reject(error)),
        finish: () => runEngineTaskInProcess(ctx, task, args).then((r) => job.resolve(r), (e) => job.reject(e)),
      };
      jobs.push(job);
      onProgress?.('compute');
      return {
        id: jobs.length, inWorker: true, promise,
        cancel: (mode: 'soft' | 'hard' = 'hard') => {
          if (job.settled) return;
          job.cancelled = mode;
          job.reject(new EngineCancelledError());
        },
      };
    }) as EngineClient['run'],
    dispose: () => undefined,
  };
}

/** Deja correr lo pendiente (promesas y cuadros) sin depender de cuánto tarda. */
export const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Avanza hasta que se cumpla `ready`, con tope de pasos. */
export async function until(ready: () => boolean, what: string, maxSteps = 400): Promise<void> {
  for (let i = 0; i < maxSteps; i++) {
    if (ready()) return;
    await tick();
  }
  throw new Error(`No ocurrió: ${what}`);
}
