/**
 * @file src/store/exportTracking.ts
 * @description Exportar en el cuadro común (`backgroundProgress`, operación `export`): mientras el Worker del motor
 * genera los archivos se ve la fase y Cancelar termina la tarea (y las que siguieran, en un ZIP por piezas o placas);
 * al escribir el archivo Cancelar queda apagado con su motivo, porque cortar a medias dejaría un archivo roto. En
 * escritorio el selector nativo de guardar se abre antes de escribir: mientras está abierto el avance se retira (como
 * al guardar el proyecto), para no decir «escribiendo» mientras el usuario elige dónde.
 * Exportar no toma `busyOperation`: no bloquea la escena ni el historial, igual que antes.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { EngineCancelledError, type EngineJob } from '../core/operations/engineClient';
import type { EngineTaskArgs, EngineTaskResult } from '../core/operations/engineTasks';
import type { BackgroundTrack } from './backgroundProgress';
import { WRITE_BLOCKED_REASON } from './cancelReasons';


type StartJob = (args: EngineTaskArgs<'export'>) => EngineJob<EngineTaskResult<'export'>>;
type Track = (name: string, cancel: () => void) => BackgroundTrack;

/** Pasos de una exportación concreta: los de una no tocan a otra que corra a la vez. */
export interface ExportRun {
  /** Genera archivos en el Worker como tarea cancelable de esta exportación. */
  exportFiles: (args: EngineTaskArgs<'export'>) => Promise<EngineTaskResult<'export'>>;
  /**
   * Antes de entregar lo generado al guardado: si se canceló, corta aquí (nada se escribe). En la web la descarga es
   * la escritura (Cancelar se apaga con su motivo); con selector nativo (`nativeSelector`) el avance se retira.
   */
  beforeSave: () => void;
}

export interface ExportTracking {
  /** ¿Hay una exportación a la vista en curso (no cancelada)? Otra no parte hasta que termine o se cancele. */
  isRunning: () => boolean;
  /** Corre una exportación completa a la vista del cuadro; `fn` recibe sus pasos. */
  run: <T>(fn: (own: ExportRun) => Promise<T>) => Promise<T>;
  /** Pasos de una exportación por comando: sin cuadro y sin nada que ver con la que esté a la vista. */
  detached: () => ExportRun;
}

export function createExportTracking(startJob: StartJob, track: Track, nativeSelector: () => boolean): ExportTracking {
  let current: { cancelled: boolean } | null = null;

  return {
    isRunning: () => current !== null && !current.cancelled,
    run: async (fn) => {
      const own = { cancelled: false };
      const jobs = new Set<EngineJob<unknown>>();
      const shown = track('export', () => {
        own.cancelled = true;
        jobs.forEach((job) => job.cancel('hard'));
      });
      current = own;
      const steps: ExportRun = {
        exportFiles: (args) => {
          if (own.cancelled) return Promise.reject(new EngineCancelledError());
          const job = startJob(args);
          // Fases propias (generar, escribir): las del Worker (`init`, `compute`) no dicen más que «generando».
          shown.phase('export:build');
          shown.block(null);
          jobs.add(job as EngineJob<unknown>);
          const settle = () => void jobs.delete(job as EngineJob<unknown>);
          job.promise.then(settle, settle);
          return job.promise;
        },
        beforeSave: () => {
          if (own.cancelled) throw new EngineCancelledError();
          if (nativeSelector()) {
            shown.end();
            return;
          }
          shown.phase('export:write');
          shown.block(WRITE_BLOCKED_REASON);
        },
      };
      try {
        return await fn(steps);
      } finally {
        shown.end();
        if (current === own) current = null;
      }
    },
    detached: () => ({ exportFiles: (args) => startJob(args).promise, beforeSave: () => undefined }),
  };
}
