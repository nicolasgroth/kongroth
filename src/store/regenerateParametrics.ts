/**
 * @file src/store/regenerateParametrics.ts
 * @description Regenera una o varias piezas paramétricas (primitivas y roscas) como un solo cambio: primero se calculan
 * todas y después se aplican juntas en un paso de deshacer. Si una falla o se cancela, no cambia ninguna. La usan la
 * edición de parámetros del inspector y «Recalcular».
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { ParametricEdit } from '../core/operations/creationOperations';
import type { SceneChange } from '../core/operations/operationTypes';
import { overlapsOthers, placeInFreeSpot } from '../core/scene/freeSpot';
import { parametricStateOf } from '../core/scene/parametric';
import type { SceneObject } from '../types/kura';
import { placementBedSize } from './bedSize';
import type { HistoryStep } from './historySteps';
import type { StoreContext } from './storeContext';

export interface ParametricRegeneration {
  obj: SceneObject;
  edit: ParametricEdit;
}

/** Texto 3D: el nombre sigue al texto mientras conserve el texto anterior (no editado a mano); `null` si no cambia. */
function renamedWithText({ obj, edit }: ParametricRegeneration): string | null {
  const state = parametricStateOf(obj);
  const oldText = state.status === 'primitive' ? (state.params as { text?: unknown }).text : undefined;
  const newText = edit.kind === 'primitive' ? (edit.params as { text?: unknown }).text : undefined;
  if (typeof oldText !== 'string' || typeof newText !== 'string' || !oldText.trim() || !newText.trim()) return null;
  return oldText !== newText && obj.name.includes(oldText) ? obj.name.split(oldText).join(newText.trim()) : null;
}

/** Regenera `items` (sin bloquear, ya comprobadas) y devuelve su paso de deshacer. Corre dentro de `runExclusive`. */
export async function regenerateParametrics(
  { get, tr, runEngine, assertCurrent, commitChange, reportEngineWarnings }: StoreContext,
  items: readonly ParametricRegeneration[],
  select?: string[],
): Promise<HistoryStep> {
  await get().initEngine();
  // Texto 3D y roscas pueden tardar: la regeneración corre en el Worker.
  const results: SceneChange[] = [];
  for (const { obj, edit } of items) results.push(await runEngine('regenerateParametric', { obj, edit }));
  assertCurrent(items.map((item) => item.obj));

  const patches: SceneChange['patches'] = [];
  const moved: string[] = [];
  let allFit = true;
  let scene = get().objects;
  items.forEach((item, i) => {
    const { id } = item.obj;
    const patch = Object.assign({}, ...results[i].patches.filter((p) => p.id === id).map((p) => p.patch)) as Partial<SceneObject>;
    const name = renamedWithText(item);
    if (name !== null) patch.name = name;
    // Si al crecer pisa a otro objeto (y antes no), va a un hueco libre en el mismo paso de deshacer.
    const others = scene.filter((o) => o.id !== id);
    const grown = { ...item.obj, ...patch };
    if (!overlapsOthers(others, [item.obj]) && overlapsOthers(others, [grown])) {
      const spot = placeInFreeSpot(others, grown.mesh, grown.rotation, grown.scale, placementBedSize(get()));
      patch.position = spot.position;
      moved.push(id);
      allFit &&= spot.fits;
    }
    patches.push({ id, patch });
    scene = scene.map((o) => (o.id === id ? { ...o, ...patch } : o));
  });

  const step = commitChange({ added: [], removedIds: [], patches, warnings: [] }, select ? { select } : {});
  results.forEach((result, i) => reportEngineWarnings(result.warnings, () => ({ objectIds: [items[i].obj.id] })));
  if (moved.length > 0) {
    get().addToast(tr(allFit ? 'uxEscena.grewMoved' : 'toast.placedOutsideBed'), allFit ? 'info' : 'warning');
    get().requestCameraPreset('ensure', moved);
  }
  return step;
}
