/**
 * @file src/store/__tests__/exportParallel.store.test.ts
 * @description Exportar desde la interfaz y por comando a la vez: cada exportación lleva su propio rastreo. La del comando
 * no cambia la fase, no apaga ni enciende Cancelar, no cierra el cuadro y no se corta con la de la interfaz; la de la
 * interfaz se cancela sola y no arrastra a la del comando. Los archivos son byte a byte los de cada exportación por
 * separado, y dos por comando encimadas responden cada una lo suyo (archivo y avisos). Sin reloj: las tareas del motor
 * quedan pendientes hasta que la prueba las suelta.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../i18n';
import { isTauriRuntime, saveFileSet, type SaveSetEntry } from '../../utils/platformBridge';
import { setStoreEngineClient } from '../storeContext';
import { createHeldEngine, liveJobs, tick, until, type HeldJob } from './heldEngine';
import { addBox, resetStore, store } from './storeTestUtils';
import { useKuraStore } from '../useKuraStore';

vi.mock('../../utils/platformBridge', async (actual) => ({
  ...(await actual<typeof import('../../utils/platformBridge')>()),
  isTauriRuntime: vi.fn(() => false),
  saveFileSet: vi.fn(),
}));

type Bus = 'export_stl' | 'export_3mf' | 'export_obj';
const COMMANDS: Bus[] = ['export_stl', 'export_3mf', 'export_obj'];
const CANCELLED = () => t('es', 'store.operationCancelled');

let jobs: HeldJob[];
let saved: SaveSetEntry[][];

const fromUi = (format: 'stl' | '3mf' | 'obj' = 'stl') => store().exportModel({ format, scope: 'scene' });
const byCommand = (command: Bus, params: Record<string, unknown> = {}) =>
  store().executeCommand({ id: `cmd-${command}`, command, params } as never);
const job = async (n: number) => {
  await until(() => jobs.length >= n, `tarea ${n}`);
  return jobs[n - 1];
};
const cancelledToasts = () => store().toasts.filter((x) => x.text === CANCELLED()).length;
const box = () => store().backgroundProgress;
/** Contenido de lo guardado, sin la hora de los ZIP (3MF). */
const bytes = (entries: SaveSetEntry[]) => entries.map((e) => [e.name, Array.from(e.data)]);

async function alone(run: () => Promise<unknown>) {
  const from = jobs.length;
  const before = saved.length;
  const done = run();
  await (await job(from + 1)).finish();
  await done;
  expect(saved.length).toBe(before + 1);
  return bytes(saved.pop()!);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-02T03:04:06') });
  await resetStore('es');
  useKuraStore.setState({ plates: [], groups: [], layout: 'print', projectName: null, backgroundProgress: null });
  await addBox(20, [0, 0, 0], { name: 'A' });
  await addBox(12, [50, 0, 0], { name: 'B' });
  // Los comandos con el visor a la vista (descarga) y no la ruta que devuelve los bytes.
  vi.stubGlobal('document', globalThis.document ?? {});
  jobs = [];
  saved = [];
  vi.mocked(isTauriRuntime).mockReturnValue(false);
  vi.mocked(saveFileSet).mockReset().mockImplementation(async (entries) => (saved.push(entries), true));
  setStoreEngineClient(createHeldEngine(jobs));
  useKuraStore.setState({ toasts: [] });
});

afterEach(async () => {
  liveJobs(jobs).forEach((j) => j.reject(new Error('fin de la prueba')));
  await tick();
  setStoreEngineClient(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('una exportación por comando durante una de la interfaz', () => {
  for (const command of COMMANDS) {
    it(`${command}: el cuadro sigue igual mientras la del comando parte, escribe y termina`, async () => {
      const expected = await alone(() => byCommand(command));
      const from = jobs.length;
      const ui = fromUi();
      await job(from + 1);
      const shown = box();
      expect(shown).toMatchObject({ name: 'export', phase: 'export:build', cancellable: true });
      const bus = byCommand(command);
      const other = await job(from + 2);
      expect(box()).toEqual(shown);
      await other.finish();
      expect(await bus).toMatchObject({ ok: true });
      expect(box(), 'escribir el archivo del comando no apaga Cancelar ni cambia la fase').toEqual(shown);
      expect(bytes(saved[0])).toEqual(expected);

      expect(store().cancelBusyOperation()).toBe(true);
      expect(await ui).toBe(false);
      expect(jobs[from].cancelled).toBe('hard');
      expect(cancelledToasts()).toBe(1);
      expect(box()).toBeNull();
      expect(saved.length, 'la cancelada no escribe').toBe(1);
    });

    it(`${command}: cancelar la de la interfaz no toca a la del comando, que entrega su archivo`, async () => {
      const expected = await alone(() => byCommand(command));
      const from = jobs.length;
      const ui = fromUi();
      await job(from + 1);
      const bus = byCommand(command);
      const other = await job(from + 2);
      expect(store().cancelBusyOperation()).toBe(true);
      expect(await ui).toBe(false);
      expect(other.cancelled).toBeNull();
      await other.finish();
      expect(await bus).toMatchObject({ ok: true });
      expect(bytes(saved[0])).toEqual(expected);
      expect(box()).toBeNull();
    });
  }

  it('la de la interfaz falla: la del comando termina bien', async () => {
    const ui = fromUi();
    await job(1);
    const bus = byCommand('export_stl');
    const other = await job(2);
    jobs[0].reject(new Error('sin memoria'));
    expect(await ui).toBe(false);
    await other.finish();
    expect(await bus).toMatchObject({ ok: true });
    expect(saved.length).toBe(1);
  });

  it('la del comando falla: la de la interfaz sigue a la vista y entrega el mismo archivo', async () => {
    const expected = await alone(() => fromUi());
    const from = jobs.length;
    const ui = fromUi();
    await job(from + 1);
    const bus = byCommand('export_stl');
    (await job(from + 2)).reject(new Error('sin memoria'));
    expect(await bus).toMatchObject({ ok: false });
    expect(box()).toMatchObject({ name: 'export', phase: 'export:build', cancellable: true });
    await jobs[from].finish();
    expect(await ui).toBe(true);
    expect(bytes(saved[0])).toEqual(expected);
    expect(box()).toBeNull();
  });

  it('en escritorio, el selector de la del comando no retira el cuadro de la interfaz', async () => {
    const ui = fromUi();
    await job(1);
    const bus = byCommand('export_stl');
    const other = await job(2);
    vi.mocked(isTauriRuntime).mockReturnValue(true);
    await other.finish();
    await bus;
    expect(box()).toMatchObject({ name: 'export', cancellable: true });
    store().cancelBusyOperation();
    await ui;
  });

  it('al revés: la de la interfaz parte y termina con una del comando corriendo', async () => {
    const bus = byCommand('export_stl');
    const first = await job(1);
    expect(box(), 'la del comando no abre el cuadro').toBeNull();
    const ui = fromUi('obj');
    await (await job(2)).finish();
    expect(await ui).toBe(true);
    expect(box()).toBeNull();
    await first.finish();
    expect(await bus).toMatchObject({ ok: true });
    expect(saved.map((s) => s[0].name.split('.').pop())).toEqual(['obj', 'stl']);
  });
});

describe('dos exportaciones por comando encimadas', () => {
  /** Una placa por comando; solo la primera tiene un hueco sin aplicar, que es su aviso. */
  async function twoPlates() {
    const [a, b] = store().objects;
    const first = store().plates[0] ?? store().createPlate({ name: 'P1' });
    const second = store().createPlate({ name: 'P2' });
    const [p1, p2] = store().plates;
    expect([first, second, p1, p2].every(Boolean)).toBe(true);
    store().moveToPlate(p1.id, [a.id]);
    store().moveToPlate(p2.id, [b.id]);
    const at = store().objects.find((o) => o.id === a.id)!.position;
    const hole = await inProcess(() => addBox(6, [at[0] + 8, 0, at[2]], { role: 'negative', name: 'Hueco' }));
    expect(hole).toBeTruthy();
    useKuraStore.setState({ toasts: [] });
    return [p1.id, p2.id] as const;
  }
  /** Crear piezas no es de la prueba: corre en proceso. */
  async function inProcess<T>(run: () => Promise<T>): Promise<T> {
    setStoreEngineClient(null);
    try {
      return await run();
    } finally {
      setStoreEngineClient(createHeldEngine(jobs));
    }
  }

  for (const order of [[0, 1], [1, 0]] as const) {
    it(`cada una con su archivo y sus avisos (termina primero la ${order[0] + 1}.ª)`, async () => {
      const [p1, p2] = await twoPlates();
      const run = [() => byCommand('export_stl', { plateId: p1 }), () => byCommand('export_stl', { plateId: p2 })];
      const reference: { response: unknown; file: unknown }[] = [];
      for (const one of run) {
        const from = jobs.length;
        const response = one();
        await (await job(from + 1)).finish();
        reference.push({ response: await response, file: bytes(saved.pop()!) });
      }
      expect(reference[0].response).toHaveProperty('warnings');
      expect(reference[1].response).not.toHaveProperty('warnings');

      const from = jobs.length;
      const both = run.map((one) => one());
      await job(from + 2);
      const responses: unknown[] = [];
      for (const i of order) {
        await jobs[from + i].finish();
        responses[i] = await both[i];
        expect(bytes(saved.pop()!)).toEqual(reference[i].file);
      }
      expect(responses).toEqual(reference.map((r) => r.response));
    });
  }
});
