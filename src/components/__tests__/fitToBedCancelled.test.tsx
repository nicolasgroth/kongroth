/**
 * @file src/components/__tests__/fitToBedCancelled.test.tsx
 * @description «Ajustar a la impresora» con el análisis cortado por otro cálculo: dice «Cálculo cancelado», «Aplicar»
 * apagado da ese motivo y «Calcular de nuevo» vuelve a las mismas medidas, con el foco en la opción elegida. Un análisis
 * que falla por otra causa no se presenta como cancelado.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { boxTriangles, cubesAt, weldedMesh } from '../../engine/measure/__tests__/sharedCubesFixtures';
import { t } from '../../i18n';
import { createHeldEngine, liveJobs, tick, until, type HeldJob } from '../../store/__tests__/heldEngine';
import { setStoreEngineClient } from '../../store/storeContext';
import { useKuraStore } from '../../store/useKuraStore';
import { fakeBox } from '../../test/fakeObjects';
import { FitToBedDialog } from '../fitToBed/FitToBedDialog';

const store = () => useKuraStore.getState();
const status = () => document.querySelector('.kura-fit-status')!.textContent;
const apply = () => screen.getByTestId<HTMLButtonElement>('fit-apply');
const measures = () => document.querySelector('.kura-fit-meta')?.textContent;
const solid = (id: string, over = {}) => ({ ...fakeBox(id, id), mesh: weldedMesh(boxTriangles(cubesAt([[0, 0, 0]]))), ...over });
let jobs: HeldJob[];

const job = async (n: number) => {
  await act(async () => until(() => jobs.length >= n, `tarea ${n}`));
  return jobs[n - 1];
};

beforeEach(async () => {
  jobs = [];
  setStoreEngineClient(createHeldEngine(jobs));
  useKuraStore.setState({ language: 'es', engineReady: true, initEngine: async () => undefined, objects: [solid('a', { scale: [30, 1, 1] }), solid('b', { position: [800, 0, 0] })], selectedIds: ['a'], toasts: [] } as never);
  render(<FitToBedDialog />);
  act(() => void store().openFitToBed(['a']));
  await job(1);
});
afterEach(async () => {
  liveJobs(jobs).forEach((j) => j.reject(new Error('fin de la prueba')));
  await act(async () => tick());
  cleanup();
  setStoreEngineClient(null);
  useKuraStore.setState(useKuraStore.getInitialState());
});

const others = {
  'Comprobar encaje': () => store().checkFit({ ids: ['a', 'b'] }),
  'otro ajuste a la impresora': () => store().analyzeFitToBed(['a']),
};

describe('análisis de «Ajustar a la impresora» cortado', () => {
  it.each(Object.entries(others))('%s: lo dice y ofrece calcular de nuevo', async (_name, other) => {
    expect(status()).toBe(t('es', 'fit.analyzing'));
    act(() => void other());
    await job(2);
    expect(status()).toBe('Cálculo cancelado.');
    expect(apply().disabled).toBe(true);
    expect(apply().title).toContain('Cálculo cancelado');

    const again = screen.getByTestId('fit-recalc');
    act(() => { again.focus(); again.click(); });
    const redo = await job(3);
    expect(status()).toBe(t('es', 'fit.analyzing'));
    await act(async () => { await redo.finish(); await tick(); });
    expect(screen.queryByTestId('fit-recalc')).toBeNull();
    expect(apply().disabled).toBe(false);
    expect(document.activeElement).toBe(document.querySelector('.kura-fit-options input:checked'));

    // Las mismas medidas que da abrirlo sin que nadie lo corte.
    const got = measures();
    expect(got).toBeTruthy();
    act(() => store().closeFitToBed());
    act(() => void store().openFitToBed(['a']));
    const clean = await job(4);
    await act(async () => { await clean.finish(); await tick(); });
    expect(measures()).toBe(got);
  });

  it('si falla por otra causa no dice que se canceló', async () => {
    await act(async () => { jobs[0].reject(new Error('falla')); await tick(); });
    expect(status()).toBe('');
    expect(screen.queryByTestId('fit-recalc')).toBeNull();
  });
});
