/**
 * @file src/store/toastCenter.ts
 * @description Lógica del centro de mensajes: a qué tipo (error, advertencia, información) pertenece cada aviso,
 * cuáles de los guardados quedan resueltos (su pieza se borró o su malla se reparó) y la suscripción que los quita
 * del histórico y devuelve los que ofrecían algo sobre la malla si esa malla vuelve al deshacer. El histórico es solo de la sesión: no se
 * guarda en el proyecto ni en el almacenamiento local.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { StoreApi, UseBoundStore } from 'zustand';
import type { KuraStoreState, ToastHistoryEntry, ToastMessage } from './storeTypes';
import { indexObjects, watchedValue } from './toastActionState';

export type ToastBucket = 'error' | 'warning' | 'info';

/** Orden en que se muestran los iconos de la barra de estado. */
export const TOAST_BUCKETS: readonly ToastBucket[] = ['error', 'warning', 'info'];

/** Tope del histórico de la sesión (los más antiguos salen primero). */
export const TOAST_HISTORY_MAX = 50;

/** Los avisos de éxito se agrupan con los informativos. */
export function toastBucket(kind: ToastMessage['kind']): ToastBucket {
  return kind === 'error' ? 'error' : kind === 'warning' ? 'warning' : 'info';
}

/** Piezas a las que está ligado un mensaje: las pedidas o, en su defecto, las de sus acciones sobre la malla. */
function entryObjectIds(entry: Pick<ToastHistoryEntry, 'objectIds' | 'actions'>): readonly string[] {
  if (entry.objectIds && entry.objectIds.length > 0) return entry.objectIds;
  const ids = new Set<string>();
  for (const action of entry.actions ?? []) {
    if (action.watch === 'mesh') for (const id of action.targetIds ?? []) ids.add(id);
  }
  return [...ids];
}

/**
 * Un mensaje queda resuelto cuando todas sus piezas se borraron o, si trae la acción de reparar (vigila la malla),
 * cuando la malla de todas las que quedan ya cambió. El resto de los mensajes se quita a mano.
 */
export function isToastResolved(entry: Pick<ToastHistoryEntry, 'objectIds' | 'actions'>, objects: ReturnType<typeof indexObjects>): boolean {
  const ids = entryObjectIds(entry);
  if (ids.length === 0) return false;
  const alive = ids.filter((id) => objects.has(id));
  if (alive.length === 0) return true;
  return (entry.actions ?? []).some((a) => a.watch === 'mesh' && a.watched && alive.every((id) => watchedValue(objects.get(id)!, 'mesh') !== a.watched!.get(id)));
}

/** Quita del histórico los mensajes resueltos; devuelve la misma lista si no hay ninguno. */
export function pruneResolvedHistory(history: readonly ToastHistoryEntry[], objects: ReturnType<typeof indexObjects>): readonly ToastHistoryEntry[] {
  const kept = history.filter((entry) => !isToastResolved(entry, objects));
  return kept.length === history.length ? history : kept;
}

/** Ofrece algo sobre una malla concreta (reparar la abierta, separar sus cuerpos, simplificar la pesada): vuelve con ella. */
const isAboutMesh = (entry: ToastHistoryEntry): boolean => (entry.actions ?? []).some((a) => a.watch === 'mesh' && a.watched);

/** Aviso resuelto que puede volver. Lo vigilado de sus mallas va con referencia débil: solo las mantiene vivas el historial de deshacer. */
interface ResolvedNotice {
  entry: ToastHistoryEntry;
  meshes: ReadonlyArray<ReadonlyMap<string, WeakRef<object>> | null>;
}

function rememberNotice(entry: ToastHistoryEntry): ResolvedNotice {
  const actions = entry.actions ?? [];
  return {
    entry: { ...entry, actions: actions.map((a) => (a.watch === 'mesh' ? { ...a, watched: undefined } : a)) },
    meshes: actions.map((a) => (a.watch === 'mesh' && a.watched ? new Map([...a.watched].map(([id, value]) => [id, new WeakRef(value as object)])) : null)),
  };
}

/** El aviso con las mallas que siguen vivas; las que ya no existen no pueden volver a la escena. */
function recallNotice({ entry, meshes }: ResolvedNotice): ToastHistoryEntry {
  const watched = (refs: ReadonlyMap<string, WeakRef<object>>) => new Map<string, unknown>([...refs].map(([id, ref]) => [id, ref.deref()]));
  return { ...entry, actions: entry.actions?.map((a, i) => (meshes[i] ? { ...a, watched: watched(meshes[i]) } : a)) };
}

/**
 * Todos los avisos que vuelven quedan en Mensajes, pero solo a la vista los que hacen falta: uno informativo no, y un error
 * (p. ej. el corte que falló) tampoco si por la misma pieza vuelve una advertencia o un error más nuevo.
 */
function returnsOnlyToHistory(entry: ToastHistoryEntry, entries: readonly ToastHistoryEntry[]): boolean {
  if (toastBucket(entry.kind) === 'info') return true;
  if (entry.kind !== 'error') return false;
  const piece = entryObjectIds(entry).join();
  const at = entries.indexOf(entry);
  return entries.some((o, i) => entryObjectIds(o).join() === piece && (o.kind === 'warning' || (o.kind === 'error' && i > at)));
}

/**
 * Suscripción: al cambiar las piezas de la escena, los mensajes ligados a piezas resueltas salen del histórico. Los
 * que ofrecían algo sobre la malla se recuerdan mientras haya historial de deshacer, y vuelven si la malla con la que
 * salieron vuelve a la escena.
 */
export function pruneResolvedToastsOnSceneChange(store: UseBoundStore<StoreApi<KuraStoreState>>): void {
  let resolved: ResolvedNotice[] = [];
  store.subscribe((state, prev) => {
    if (state.objects === prev.objects || (state.toastHistory.length === 0 && resolved.length === 0)) return;
    const objects = indexObjects(state.objects);
    const next = pruneResolvedHistory(state.toastHistory, objects);
    const alive = new Set(next.map((e) => e.id));
    const removed = state.toastHistory.filter((e) => !alive.has(e.id));
    const canReturn = state.past.length + state.future.length > 0;
    const back: ToastHistoryEntry[] = [];
    const waiting = !canReturn ? [] : resolved.filter((notice) => {
      const entry = recallNotice(notice);
      if (isToastResolved(entry, objects)) return true;
      back.push(entry);
      return false;
    });
    resolved = canReturn ? [...waiting, ...removed.filter(isAboutMesh).map(rememberNotice)].slice(-TOAST_HISTORY_MAX) : [];
    if (removed.length > 0) {
      store.setState({
        toastHistory: next as ToastHistoryEntry[],
        toasts: state.toasts.filter((x) => alive.has(x.id) || !state.toastHistory.some((e) => e.id === x.id)),
      });
    }
    for (const entry of back) {
      const { text, kind, actions = [], objectIds } = entry;
      store.getState().addToast(text, kind, actions[0], { secondaryAction: actions[1], objectIds, historyOnly: returnsOnlyToHistory(entry, back) });
    }
  });
}
