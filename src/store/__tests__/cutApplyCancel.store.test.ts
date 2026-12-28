/**
 * @file src/store/__tests__/cutApplyCancel.store.test.ts
 * @description Corte por plano: cancelar al inicio, a la mitad o justo cuando llega el resultado deja piezas, selección e
 * historial como estaban, con un solo mensaje. Desde que las mitades se colocan en la escena, Cancelar ya está apagado con su
 * motivo y un clic no queda pendiente: el corte termina completo, en un solo paso de deshacer. Sin reloj: la tarea del motor
 * queda pendiente hasta que la prueba la suelta y los cambios del cuadro se observan en el store.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import { CANCEL_DECISION, settleDecision, useDecisionStore } from '../../utils/confirmDialog';
import { setStoreEngineClient } from '../storeContext';
import { createHeldEngine, liveJobs, tick, until, type HeldJob } from './heldEngine';
import { addBox, resetStore, store } from './storeTestUtils';
import { useKuraStore } from '../useKuraStore';

const CANCELLED = () => t('es', 'store.operationCancelled');
const TOO_LATE = () => t('es', 'progress.cancelAsk.tooLate');
const APPLY_BLOCKED = 'progress.blocked.apply';
let jobs: HeldJob[];
let boxId: string;

const scene = () => {
  const { objects, selectedIds, past, future, plates, groups } = store();
  return { objects, selectedIds, past, future, plates, groups };
};
const texts = () => store().toasts.map((x) => x.text);
const cut = () => store().planeCutObject(boxId, { axis: 'x', offset: 0, connectorType: 'none', keepMode: 'both', keptHalfPlacement: 'inPlace' } as never);
const firstJob = async () => {
  await until(() => jobs.length === 1, 'la tarea del corte');
  return jobs[0];
};
const blocked = () => store().busyProgress?.cancelBlocked === APPLY_BLOCKED;

beforeEach(async () => {
  await resetStore('es');
  boxId = (await addBox(20)).id;
  jobs = [];
  setStoreEngineClient(createHeldEngine(jobs));
  useKuraStore.setState({ selectedIds: [boxId], past: [], future: [], toasts: [] });
});

afterEach(async () => {
  settleDecision(CANCEL_DECISION);
  liveJobs(jobs).forEach((j) => j.reject(new Error('fin de la prueba')));
  await tick();
  setStoreEngineClient(null);
});

describe('cancelar un corte por plano', () => {
  it('mientras el motor corta: nada cambia y se dice una vez', async () => {
    const before = scene();
    const run = cut();
    const job = await firstJob();
    expect(store().cancelBusyOperation()).toBe(true);
    expect(await run).toEqual([]);
    expect(job.cancelled).toBe('hard');
    expect(scene()).toEqual(before);
    expect(texts()).toEqual([CANCELLED()]);
  });

  it('con el resultado recién llegado y el cuadro ofreciendo Cancelar: cancela y descarta las mitades', async () => {
    const before = scene();
    const run = cut();
    const job = await firstJob();
    await job.finish();
    // El motor ya entregó: si el cuadro todavía ofrece Cancelar, aceptar el clic obliga a cancelar.
    await Promise.resolve();
    const offered = store().busyProgress?.cancellable === true;
    const accepted = store().cancelBusyOperation();
    const parts = await run;
    expect(offered).toBe(true);
    expect(accepted).toBe(true);
    expect(parts).toEqual([]);
    expect(scene()).toEqual(before);
    expect(texts()).toEqual([CANCELLED()]);
    // Nada pendiente para la operación siguiente.
    const next = cut();
    await until(() => jobs.length === 2, 'el corte siguiente');
    await jobs[1].finish();
    expect((await next).length).toBe(2);
  });

  it('«Sí, cancelar» con el resultado recién llegado también cancela', async () => {
    const before = scene();
    const run = cut();
    const job = await firstJob();
    expect(store().requestCancelBusyOperation()).toBe(true);
    await job.finish();
    settleDecision('confirm');
    expect(await run).toEqual([]);
    expect(scene()).toEqual(before);
    expect(texts()).toEqual([CANCELLED()]);
  });

  it('al colocar las mitades Cancelar está apagado con su motivo antes de tocar la escena, y un clic no queda guardado', async () => {
    const before = scene();
    const seen: { blocked: boolean; objects: number; cancelled: boolean; asked: boolean }[] = [];
    const run = cut();
    const job = await firstJob();
    const stop = useKuraStore.subscribe((s, prev) => {
      if (s.busyProgress === prev.busyProgress || !blocked()) return;
      seen.push({
        blocked: true, objects: s.objects.length,
        cancelled: s.cancelBusyOperation(),
        asked: s.requestCancelBusyOperation() && useDecisionStore.getState().request !== null,
      });
    });
    await job.finish();
    const parts = await run;
    stop();
    expect(seen).toEqual([{ blocked: true, objects: 1, cancelled: false, asked: false }]);
    expect(parts.length).toBe(2);
    expect(store().past.length).toBe(1);
    expect(texts()).not.toContain(CANCELLED());
    expect(texts()).not.toContain(TOO_LATE());
    expect([store().busyOperation, store().busyProgress]).toEqual([null, null]);
    const after = scene();
    store().undo();
    expect({ objects: store().objects, selectedIds: store().selectedIds }).toEqual({ objects: before.objects, selectedIds: before.selectedIds });
    store().redo();
    expect(store().objects).toEqual(after.objects);
  });

  it('la pregunta abierta se cierra sola al apagarse Cancelar, sin cortar ni avisar', async () => {
    const run = cut();
    const job = await firstJob();
    expect(store().requestCancelBusyOperation()).toBe(true);
    await job.finish();
    expect((await run).length).toBe(2);
    expect(useDecisionStore.getState().request).toBeNull();
    expect(texts()).not.toContain(TOO_LATE());
  });

  it('un corte que no deja piezas responde igual que siempre, sin tramo de colocar', async () => {
    const run = store().planeCutObject(boxId, { axis: 'x', offset: 500, connectorType: 'none', keepMode: 'both', keptHalfPlacement: 'inPlace' } as never);
    const job = await firstJob();
    let sawBlocked = false;
    const stop = useKuraStore.subscribe(() => { sawBlocked ||= blocked(); });
    await job.finish();
    expect(await run).toEqual([]);
    stop();
    expect(sawBlocked).toBe(false);
    expect(store().objects.length).toBe(1);
  });
});
