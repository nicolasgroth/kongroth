/**
 * @file src/store/slices/historySlice.ts
 * @description Slice de historial: deshacer y rehacer (bloqueados durante operaciones o
 * arrastres; los deltas de pintura se aplican sobre el estado actual), salto a un punto del historial
 * (varios pasos en un solo cambio) y confirmación o cancelación del paso de un arrastre de transformación.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { DEFAULT_LAYOUT } from '../../core/scene/layoutPoses';
import type { ProjectSceneSnapshot } from '../../project/projectSchema';
import { carryStepIdentity } from '../historyStepIdentity';
import { applyPaintDeltaStep, isPaintDeltaStep, type HistoryStep } from '../historySteps';
import { withHoleOwners } from '../holeKeeper';
import { cloneSnapshot } from '../projectDocument';
import { carryStepLabel, historyTimeline } from '../historyLabels';
import { indexObjects, toastIsSticky } from '../toastActionState';
import type { ToastAction } from '../storeTypes';
import { clampHistoryLimits, loadInitialHistoryLimits, saveHistoryLimits } from '../preferencesStorage';
import type { StoreContext } from '../storeContext';
import type { KuraStoreState } from '../storeTypes';

export function createHistorySlice(ctx: StoreContext): Partial<KuraStoreState> {
  const { set, get, tr, rejectWhileLocked, runtime, holes, limitHistory } = ctx;

  /**
   * Tras deshacer/rehacer una instantánea (p. ej. una división), la cámara asegura la selección
   * restaurada: si lo restaurado quedó fuera de vista (o tapado por paneles), se encuadra.
   */
  const ensureRestoredInView = (before: KuraStoreState['objects']) => {
    const { objects, selectedIds } = get();
    if (objects === before || selectedIds.length === 0) return;
    get().requestCameraPreset('ensure', [...selectedIds]);
  };

  /** Nombre del paso `position` (0 = inicio, 1..n) del historial actual, el mismo que ve el desplegable del historial. */
  const stepLabel = (position: number): string => {
    if (position <= 0) return tr('rediseno.history.start');
    const { entries } = historyTimeline(get().language, get(), 1, position - 1);
    return entries.find((e) => e.position === position)?.label ?? '';
  };

  /**
   * Tras deshacer o rehacer, los avisos informativos que describían el estado anterior (p. ej. «escalado ×100») ya no
   * dicen la verdad: salen de la vista (también los de un «Deshacer» que ya no vale). Se quedan los errores y los que
   * tienen una acción propia aún vigente. Después un aviso breve dice qué paso se deshizo o rehízo (o, tras un salto
   * de varios pasos en el desplegable, en qué paso quedó el historial) y reemplaza al anterior.
   */
  const announceHistoryMove = (kind: 'undone' | 'redone' | 'jumped') => {
    const index = indexObjects(get().objects);
    for (const toast of get().toasts) {
      const actions = [toast.action, toast.secondaryAction].filter((a): a is ToastAction => Boolean(a));
      if (toast.kind === 'error' || toastIsSticky(actions, index)) continue;
      get().expireToast(toast.id);
    }
    const position = kind === 'undone' ? get().past.length + 1 : get().past.length;
    const step = stepLabel(position);
    const key = kind === 'undone' ? 'historyMove.undone' : kind === 'redone' ? 'historyMove.redone' : 'historyMove.jumped';
    if (step) get().addToast(tr(key, { step }), 'info');
  };

  /** La escena de una instantánea. Solo queda elegido lo que existe en ella, y no lo eligió el usuario ahora. */
  const sceneOf = (step: ProjectSceneSnapshot) => {
    const ids = new Set(step.objects.map((o) => o.id));
    return {
      objects: step.objects,
      selectedIds: step.selectedIds.every((id) => ids.has(id)) ? step.selectedIds : step.selectedIds.filter((id) => ids.has(id)),
      selectionByUser: false,
      groups: step.groups ?? [],
      plates: step.plates ?? [],
      layout: step.layout ?? DEFAULT_LAYOUT,
    };
  };

  /** Todo lo que cambia al moverse por el historial: un paso o un salto de varios escriben lo mismo. */
  type HistoryMove = ReturnType<typeof sceneOf> & Pick<KuraStoreState, 'past' | 'future' | 'activeSegmentation'>;

  /** La escena actual como el mismo paso que `step`, con su nombre y su identidad, para el otro lado del historial. */
  const swapStep = (state: HistoryMove, step: HistoryStep, undone: boolean): HistoryStep => {
    const current = cloneSnapshot(state.objects, state.selectedIds, state.groups, state.plates, state.layout);
    carryStepLabel(step, current);
    carryStepIdentity(step, current, undone);
    return current;
  };

  /** Un paso hacia atrás: el estado resultante (o `null` si no hay pasado). */
  const undoOnce = (state: HistoryMove): HistoryMove | null => {
    const step = state.past.at(-1);
    if (!step) return null;
    const past = state.past.slice(0, -1);
    if (isPaintDeltaStep(step)) {
      // Delta de pintura: se aplica hacia atrás y el mismo paso pasa al futuro.
      const objects = applyPaintDeltaStep(state.objects, step, 'undo');
      if (objects) carryStepIdentity(step, step, true);
      return { ...state, objects: objects ?? state.objects, activeSegmentation: null, ...limitHistory(past, objects ? [step, ...state.future] : state.future) };
    }
    return { ...sceneOf(step), activeSegmentation: null, ...limitHistory(past, [swapStep(state, step, true), ...state.future]) };
  };

  /** Un paso hacia adelante: el estado resultante (o `null` si no hay futuro). */
  const redoOnce = (state: HistoryMove): HistoryMove | null => {
    const [step, ...future] = state.future;
    if (!step) return null;
    if (isPaintDeltaStep(step)) {
      const objects = applyPaintDeltaStep(state.objects, step, 'redo');
      if (objects) carryStepIdentity(step, step, false);
      return { ...state, objects: objects ?? state.objects, activeSegmentation: null, ...limitHistory(objects ? [...state.past, step] : state.past, future) };
    }
    return { ...sceneOf(step), activeSegmentation: null, ...limitHistory([...state.past, swapStep(state, step, false)], future) };
  };

  /** Deshace (`steps` negativo) o rehace varios pasos en un solo cambio de estado, sin parpadeo intermedio. */
  const move = (steps: number) => holes.restore(() =>
    set((state) => {
      const { objects, selectedIds, selectionByUser, groups, plates, layout, past, future, activeSegmentation } = state;
      const start: HistoryMove = { objects, selectedIds, selectionByUser, groups, plates, layout, past, future, activeSegmentation };
      let current = start;
      for (let left = Math.abs(steps); left > 0; left--) {
        const next = steps < 0 ? undoOnce(current) : redoOnce(current);
        if (!next) break;
        current = next;
      }
      if (current === start) return state;
      // Un paso que venía en el archivo aún no sabe de qué pieza es cada hueco: se recupera solo donde queda el salto.
      const { printerProfile, customBedDimensions, activePlateId } = state;
      return { ...current, objects: withHoleOwners({ ...current, printerProfile, customBedDimensions, activePlateId }) };
    }));

  return {
    historyLimits: loadInitialHistoryLimits(),

    setHistoryLimits: (partial) => {
      const limits = clampHistoryLimits({ ...get().historyLimits, ...partial });
      saveHistoryLimits(limits);
      set({ historyLimits: limits });
      const { past, future } = get();
      const trimmed = limitHistory(past, future);
      if (trimmed.past !== past || trimmed.future !== future) set(trimmed);
    },

    clearHistory: () => {
      if (rejectWhileLocked()) return;
      set({ past: [], future: [] });
    },

    undo: () => {
      if (rejectWhileLocked()) return;
      const before = get().objects;
      const hadPast = get().past.length > 0;
      move(-1);
      ensureRestoredInView(before);
      // Retira los avisos viejos (incluidos los de un «Deshacer» ya usado, como Simplificar) y dice qué se deshizo.
      if (hadPast) announceHistoryMove('undone');
    },

    redo: () => {
      if (rejectWhileLocked()) return;
      const before = get().objects;
      const hadFuture = get().future.length > 0;
      move(1);
      ensureRestoredInView(before);
      if (hadFuture) announceHistoryMove('redone');
    },

    jumpToHistory: (position) => {
      if (rejectWhileLocked()) return;
      const before = get().objects;
      const fromPosition = get().past.length;
      move(position - fromPosition);
      ensureRestoredInView(before);
      // Como Ctrl+Z / Ctrl+Mayús+Z: un paso se anuncia igual; un salto de varios dice en qué paso quedó.
      const moved = get().past.length - fromPosition;
      if (moved !== 0) announceHistoryMove(moved === -1 ? 'undone' : moved === 1 ? 'redone' : 'jumped');
    },

    commitTransformSnapshot: () => {
      const snap = runtime.transformSnapshotBeforeDrag;
      if (!snap) return;
      runtime.transformSnapshotBeforeDrag = null;
      set((state) => ({ objects: holes.drop(snap.objects, state), ...limitHistory([...state.past, snap], []) }));
      get().settleDraggedPieces(snap.objects, snap);
    },

    cancelTransformSnapshot: () => {
      const snap = runtime.transformSnapshotBeforeDrag;
      if (!snap) return;
      runtime.transformSnapshotBeforeDrag = null;
      holes.restore(() => set(sceneOf(snap)));
    },
  };
}
