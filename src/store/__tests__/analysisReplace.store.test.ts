/**
 * @file src/store/__tests__/analysisReplace.store.test.ts
 * @description Empezar un análisis cancela de verdad el anterior (Comprobar encaje, buscar orientaciones y ajustar a la
 * impresora, en las nueve combinaciones): la tarea del motor del primero se corta, su resultado no aparece después aunque
 * llegue, quien lo pidió vuelve a «sin resultado» y el cuadro es el del que corre, que Cancelar corta. Un cálculo que no es
 * de los tres (los conectores del panel de Corte, exportar) no cancela a nadie: al terminar, el cuadro vuelve a lo que
 * sigue corriendo. Sin reloj: las tareas quedan pendientes hasta que la prueba las suelta.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import { setStoreEngineClient } from '../storeContext';
import { createHeldEngine, liveJobs, tick, until, type HeldJob } from './heldEngine';
import { addBox, resetStore, store } from './storeTestUtils';
import { useKuraStore } from '../useKuraStore';

const CANCELLED = () => t('es', 'store.operationCancelled');
let jobs: HeldJob[];
let ids: string[];

interface Analysis { label: string; shown: string; run: () => Promise<unknown>; result: () => unknown; running: () => boolean }
const ANALYSES: Analysis[] = [
  { label: 'Comprobar encaje', shown: 'fit_check', run: () => store().checkFit({ ids }), result: () => store().fitCheck, running: () => store().fitCheckRunning !== null },
  { label: 'Buscar orientaciones', shown: 'orient_analyze', run: () => store().analyzeOrient(ids[0]), result: () => store().orient, running: () => store().orientRunning },
  { label: 'Ajustar a la impresora', shown: 'fit_to_bed_analyze', run: () => store().analyzeFitToBed([ids[0]]), result: () => null, running: () => false },
];

const job = async (n: number) => {
  await until(() => jobs.length >= n, `tarea ${n}`);
  return jobs[n - 1];
};
const cancelledToasts = () => store().toasts.filter((x) => x.text === CANCELLED()).length;

beforeEach(async () => {
  await resetStore('es');
  const [a, b] = [await addBox(20, [0, 0, 0]), await addBox(20, [20.2, 0, 0])];
  ids = [a.id, b.id];
  jobs = [];
  setStoreEngineClient(createHeldEngine(jobs));
  useKuraStore.setState({ selectedIds: ids, toasts: [], fitCheck: null, fitCheckRunning: null, orient: null, orientRunning: false, backgroundProgress: null });
});

afterEach(async () => {
  liveJobs(jobs).forEach((j) => j.reject(new Error('fin de la prueba')));
  await tick();
  setStoreEngineClient(null);
});

describe('un análisis nuevo cancela al anterior', () => {
  for (const first of ANALYSES) {
    for (const second of ANALYSES) {
      it(`${first.label} → ${second.label}`, async () => {
        const one = first.run();
        const old = await job(1);
        const two = second.run();
        const current = await job(2);
        expect(old.cancelled, 'la tarea del primero se corta').not.toBeNull();
        expect(await one, 'quien pidió el primero queda sin resultado').toBeNull();
        await old.finish();
        await tick();
        expect(first.result(), 'su resultado no aparece después').toBeNull();
        if (first !== second) expect(first.running()).toBe(false);
        // Entre análisis distintos se dice; volver a pedir el mismo lo reemplaza sin aviso, como siempre.
        expect(cancelledToasts()).toBe(first === second ? 0 : 1);

        expect(store().backgroundProgress).toMatchObject({ name: second.shown, cancellable: true });
        if (second.shown !== 'fit_to_bed_analyze') expect(second.running()).toBe(true);
        expect(store().cancelBusyOperation()).toBe(true);
        expect(await two).toBeNull();
        expect(current.cancelled).toBe('hard');
        expect(second.result()).toBeNull();
        expect(store().backgroundProgress).toBeNull();
        expect(liveJobs(jobs)).toEqual([]);
      });

      it(`${first.label} → ${second.label}: el segundo entrega su resultado`, async () => {
        const one = first.run();
        await job(1);
        const two = second.run();
        await (await job(2)).finish();
        expect(await two).not.toBeNull();
        expect(await one).toBeNull();
        expect(store().backgroundProgress).toBeNull();
      });
    }
  }
});

describe('cálculos que no reemplazan a un análisis', () => {
  const connectors = () => store().checkConnectors({ obj: store().objects[0], options: { axis: 'x', offset: 0, connectorType: 'dowel' } } as never);

  it('la comprobación de conectores no corta a Orientar y al terminar el cuadro vuelve a Orientar', async () => {
    const orient = store().analyzeOrient(ids[0]);
    const first = await job(1);
    const shown = store().backgroundProgress;
    const check = connectors();
    (await job(2)).resolve({ status: 'ok' });
    await check;
    expect(first.cancelled).toBeNull();
    expect(store().backgroundProgress).toEqual(shown);
    expect(store().cancelBusyOperation()).toBe(true);
    expect(await orient).toBeNull();
    expect(first.cancelled).toBe('hard');
    expect(store().backgroundProgress).toBeNull();
  });

  it('exportar durante un análisis: cancelar la exportación deja a la vista el análisis, que sigue', async () => {
    const fit = store().checkFit({ ids });
    const first = await job(1);
    const exported = store().exportModel({ format: 'stl', scope: 'scene' });
    await job(2);
    expect(store().backgroundProgress?.name).toBe('export');
    expect(store().cancelBusyOperation()).toBe(true);
    expect(await exported).toBe(false);
    expect(store().backgroundProgress?.name).toBe('fit_check');
    expect(first.cancelled).toBeNull();
    await first.finish();
    expect(await fit).not.toBeNull();
    expect(store().backgroundProgress).toBeNull();
  });

  it('un análisis pedido con otro tapado por exportar también lo cancela', async () => {
    const orient = store().analyzeOrient(ids[0]);
    const first = await job(1);
    const exported = store().exportModel({ format: 'stl', scope: 'scene' });
    const exporting = await job(2);
    const fit = store().checkFit({ ids });
    await job(3);
    expect(first.cancelled).toBe('hard');
    expect(exporting.cancelled, 'exportar no es un análisis').toBeNull();
    expect(await orient).toBeNull();
    store().cancelBusyOperation();
    expect(await fit).toBeNull();
    expect(store().backgroundProgress?.name).toBe('export');
    store().cancelBusyOperation();
    expect(await exported).toBe(false);
    expect(store().backgroundProgress).toBeNull();
  });
});
