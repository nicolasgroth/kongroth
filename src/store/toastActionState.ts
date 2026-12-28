/**
 * @file src/store/toastActionState.ts
 * @description Validez de la acción de un aviso: un aviso con acción no caduca solo mientras la acción siga
 * siendo aplicable, y en el historial su botón queda operable o deshabilitado con el motivo (ya aplicada,
 * el objeto ya no existe, la escena cambió, no es de esta vista). También construye la acción «Deshacer» que solo vale mientras
 * no haya otro cambio después del aviso.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { plateToolBlockReason } from '../core/scene/viewMode';
import type { TranslationKey } from '../i18n';
import type { SceneObject } from '../types/kura';
import type { SceneLayout } from '../types/plates';
import { repairLeftOpen } from './repairLeftOpen';
import { isLastStep, stepIdentity } from './historyStepIdentity';
import type { HistoryStep } from './historySteps';
import type { KuraStoreState, ToastAction } from './storeTypes';

/** Motivo por el que una acción ya no se puede ejecutar; `null` = aplicable. */
export type ToastActionBlock = 'applied' | 'gone' | 'stale' | 'repairFailed' | null;

type ObjectIndex = ReadonlyMap<string, Pick<SceneObject, 'mesh' | 'scale' | 'rotation'>>;

/** Índice id → objeto para evaluar las acciones. */
export function indexObjects(objects: readonly SceneObject[]): ObjectIndex {
  return new Map(objects.map((o) => [o.id, o]));
}

/**
 * Lo que se compara para saber si cambió lo vigilado. De la malla, sus vértices: pintarla crea otra malla con los mismos,
 * y no arregla ni estropea lo que el aviso ofrece.
 */
export const watchedValue = (o: Pick<SceneObject, 'mesh' | 'scale' | 'rotation'>, key: NonNullable<ToastAction['watch']>): unknown =>
  key === 'mesh' ? o.mesh.positions : o[key];

/** Guarda el valor vigilado (malla, escala o giro) de cada objeto al emitir el aviso; uno que vuelve conserva el suyo. */
export function snapshotWatch(action: ToastAction, objects: ObjectIndex): ToastAction {
  if (!action.watch || !action.targetIds || action.watched) return action;
  const key = action.watch;
  const watched = new Map<string, unknown>();
  for (const id of action.targetIds) {
    const o = objects.get(id);
    if (o) watched.set(id, watchedValue(o, key));
  }
  return { ...action, watched };
}

/** Es una reparación y ninguna de las mallas que siguen como al salir el aviso se puede cerrar: ya se probó con todas. */
export function repairAlreadyFailed(action: ToastAction, objects: ObjectIndex): boolean {
  if (!action.repairs) return false;
  const pending = (action.targetIds ?? []).filter((id) => objects.has(id) && (!action.watched || watchedValue(objects.get(id)!, 'mesh') === action.watched.get(id)));
  return pending.length > 0 && pending.every((id) => repairLeftOpen(objects.get(id)!.mesh));
}

/** Mismo valor vigilado: la misma malla, o la misma escala o giro (se comparan por números: deshacer copia los vectores). */
const sameWatched = (a: unknown, b: unknown): boolean =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));

export function toastActionBlock(action: ToastAction, applied: boolean, objects: ObjectIndex): ToastActionBlock {
  // Antes que «ya se aplicó»: la reparación pulsada en este aviso también pudo fallar.
  if (repairAlreadyFailed(action, objects)) return 'repairFailed';
  // Un «Deshacer» usado vuelve a servir si su paso se rehízo y es de nuevo el último.
  if (applied && !(action.undoes && action.applicable?.())) return 'applied';
  const alive = action.targetIds?.filter((id) => objects.has(id)) ?? null;
  if (alive && action.targetIds!.length > 0 && alive.length === 0) return 'gone';
  // La malla, la escala o el giro ya cambió en todos (se reparó, se escaló o giró a mano…): ya no hace falta.
  if (alive && action.watch && action.watched && alive.every((id) => !sameWatched(watchedValue(objects.get(id)!, action.watch!), action.watched!.get(id)))) return 'stale';
  if (action.applicable && !action.applicable()) return 'stale';
  return null;
}

/** El aviso queda a la vista hasta que el usuario lo cierre: tiene una acción no transitoria aún aplicable. */
export function toastIsSticky(actions: readonly ToastAction[], objects: ObjectIndex): boolean {
  return actions.some((a) => !a.transient && toastActionBlock(a, false, objects) === null);
}

/** Clave i18n del motivo de un bloqueo definitivo. */
const TOAST_BLOCK_KEY: Record<Exclude<ToastActionBlock, null>, TranslationKey> = {
  applied: 'ux7.toast.applied',
  gone: 'ux7.toast.gone',
  stale: 'ux7.toast.stale',
  repairFailed: 'ux7.toast.repairFailed',
};

/** Por qué el botón de una acción está apagado: `waiting` si es solo mientras dure la vista actual. */
export interface ToastActionOff {
  key: TranslationKey;
  waiting: boolean;
}

/** Lo que muestran el aviso a la vista y Mensajes en el botón de una acción; `null` = se puede usar. */
export function toastActionOff(action: ToastAction, applied: boolean, objects: ObjectIndex, layout: SceneLayout | undefined): ToastActionOff | null {
  const block = toastActionBlock(action, applied, objects);
  if (block) return { key: TOAST_BLOCK_KEY[block], waiting: false };
  const wrongView = action.printOnly ? plateToolBlockReason(layout) : null;
  return wrongView && { key: wrongView, waiting: true };
}

export type UndoAction = ToastAction & Required<Pick<ToastAction, 'undoes' | 'applicable'>>;

export interface UndoActionOptions {
  /** El aviso no caduca solo mientras siga valiendo (operaciones largas: el usuario puede volver minutos después). */
  persistent?: boolean;
  /** El aviso se cierra si el paso se deshace por otra vía. */
  closeOnUndo?: boolean;
}

/** «Deshacer» del paso `step`: vale mientras ese paso sea el último del historial, y nunca revierte otro. */
export function undoToastAction(label: string, step: HistoryStep, get: () => Pick<KuraStoreState, 'past' | 'undo'>, { persistent = false, closeOnUndo = false }: UndoActionOptions = {}): UndoAction {
  const identity = stepIdentity(step);
  const applicable = () => isLastStep(get().past, identity);
  return {
    label,
    run: () => {
      if (!applicable()) return false;
      get().undo();
      // Con el historial bloqueado (una operación en curso) no se deshizo nada: la acción sigue disponible.
      return !applicable();
    },
    undoes: identity,
    transient: !persistent,
    ...(closeOnUndo ? { closeOnUndo } : {}),
    applicable,
  };
}
