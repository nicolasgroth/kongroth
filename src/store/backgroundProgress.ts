/**
 * @file src/store/backgroundProgress.ts
 * @description Avance de los análisis que no bloquean la escena (Comprobar encaje, Orientar, Ajustar a la impresora,
 * Exportar, Abrir) en `backgroundProgress`, para que el cuadro común los muestre con su nombre, fase, tiempo y Cancelar
 * sin tomar `busyOperation` ni bloquear el historial. Hay a lo más uno a la vista, el último que empezó; al terminar, el
 * cuadro vuelve al que siga corriendo. Los tres análisis de escena se piden de a uno: empezar otro cancela el anterior.
 * Cada rastreador solo escribe y retira su propio avance. Cancelar llama a la cancelación del dueño (la misma de su
 * panel), que termina el Worker o descarta el resultado.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { progressPatchForPhase } from './progressPhase';
import type { BusyProgress, KuraStoreState } from './storeTypes';

type Get = () => Pick<KuraStoreState, 'backgroundProgress'>;
type Set = (patch: Pick<KuraStoreState, 'backgroundProgress'>) => void;

export interface BackgroundTrack {
  /** Fase nueva (con su avance; ver `progressPatchForPhase`). */
  phase: (phase: string | null) => void;
  /** Apaga Cancelar con el motivo (clave i18n) mientras dura el tramo; `null` lo vuelve a encender. */
  block: (reason: string | null) => void;
  /** Retira el avance (éxito, error o cancelación). Idempotente. */
  end: () => void;
}

export interface BackgroundProgress {
  /**
   * Empieza a mostrar un cálculo. `cancel` es la cancelación de su dueño. Mientras dure otro que empezó después, el
   * cuadro es el del último; al terminar ese, vuelve a lo que siga corriendo (nada corre sin verse).
   */
  track: (name: string, cancel: () => void) => BackgroundTrack;
  /**
   * Un análisis de escena nuevo (`SCENE_ANALYSES`) cancela de verdad el que estuviera corriendo, esté o no a la vista;
   * true si había uno. El mismo análisis pedido otra vez no cuenta: su dueño ya reemplaza su propia tarea.
   */
  replaceAnalysis: (name: SceneAnalysis) => boolean;
  /** Cancela lo que está a la vista; false si no hay nada o su tramo no se puede interrumpir. */
  cancel: () => boolean;
}

/** Análisis que se piden de a uno: Comprobar encaje, buscar orientaciones y ajustar a la impresora. */
export const SCENE_ANALYSES = ['fit_check', 'orient_analyze', 'fit_to_bed_analyze'] as const;
export type SceneAnalysis = (typeof SCENE_ANALYSES)[number];
const isAnalysis = (name: string): name is SceneAnalysis => (SCENE_ANALYSES as readonly string[]).includes(name);

interface Entry {
  progress: BusyProgress;
  cancel: () => void;
}

export function createBackgroundProgress(get: Get, set: Set, now: () => number = Date.now): BackgroundProgress {
  /** Lo que corre, en orden de inicio: el último es el que está a la vista. */
  let running: Entry[] = [];
  const top = () => running.at(-1);

  /** Escribe el cuadro de `entry`, salvo que otro lo tape o que alguien haya cambiado el estado por fuera. */
  const write = (entry: Entry, patch: Partial<BusyProgress>) => {
    if (!running.includes(entry)) return;
    const visible = top() === entry && get().backgroundProgress === entry.progress;
    entry.progress = { ...entry.progress, ...patch };
    if (visible) set({ backgroundProgress: entry.progress });
  };

  const end = (entry: Entry) => {
    if (!running.includes(entry)) return;
    const visible = get().backgroundProgress === entry.progress;
    running = running.filter((other) => other !== entry);
    if (visible) set({ backgroundProgress: top()?.progress ?? null });
  };

  return {
    track: (name, cancel) => {
      const entry: Entry = { progress: { name, phase: null, startedAt: now(), cancellable: true }, cancel };
      running = [...running, entry];
      set({ backgroundProgress: entry.progress });
      return {
        phase: (phase) => {
          if (entry.progress.phase !== phase) write(entry, progressPatchForPhase(entry.progress, phase));
        },
        block: (reason) => write(entry, reason ? { cancellable: false, cancelBlocked: reason } : { cancellable: true, cancelBlocked: undefined }),
        end: () => end(entry),
      };
    },
    replaceAnalysis: (name) => {
      const previous = running.filter((entry) => isAnalysis(entry.progress.name) && entry.progress.name !== name);
      for (const entry of previous) {
        end(entry);
        entry.cancel();
      }
      return previous.length > 0;
    },
    cancel: () => {
      const entry = top();
      if (!entry || !entry.progress.cancellable) return false;
      end(entry);
      entry.cancel();
      return true;
    },
  };
}
