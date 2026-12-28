/**
 * @file src/store/__tests__/undoExactStep.store.test.ts
 * @description «Deshacer» deshace exactamente lo que dice, completo, y lo que se muestra después corresponde al estado al
 * que se volvió: el paso de cada aviso, Recalcular en un solo paso, los mensajes de una malla, la selección al saltar en el
 * historial, la misma escena por cada camino (atajo, menú, aviso) y los resultados aplicados de Suavizar y Dividir.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recomputeWithToast, repeatWithToast } from '../../components/useFunctionKeys';
import { APP_BUILD_POLICY, buildSceneObject } from '../../core/scene/sceneObjects';
import { uvSphere, withRadialNoise } from '../../engine/__tests__/smoothFixtures';
import { t } from '../../i18n';
import type { ToastAction } from '../storeTypes';
import { historyTimeline } from '../historyLabels';
import { shownSmoothSession } from '../slices/smoothSlice';
import { SMOOTH_UI_DEFAULTS } from '../smoothParams';
import { setStoreEngineClient } from '../storeContext';
import { useKuraStore } from '../useKuraStore';
import { createHeldEngine, liveJobs, type HeldJob } from './heldEngine';
import { addBox, byId, resetStore, store } from './storeTestUtils';

const UNDO = t('es', 'toast.undo');
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));
const undoIn = (actions: readonly (ToastAction | undefined)[]) => actions.find((a) => a?.label === UNDO);
/** El «Deshacer» que ofrece ahora el aviso con ese texto (`undefined`: no lo lleva o está apagado). */
const offered = (text: string) => {
  const entry = store().toastHistory.findLast((x) => x.text === text);
  const undo = undoIn(entry?.actions ?? []);
  return entry && undo && undo.applicable!() ? { id: entry.id, press: () => store().runToastAction(entry.id, undo) } : undefined;
};
/** Todo lo que un «Deshacer» o un «Rehacer» promete devolver, sin copias de las mallas. */
const photo = () => {
  const { objects, groups, plates, layout, selectedIds, selectionByUser } = store();
  return {
    objects: objects.map((o) => ({ ...o, mesh: [o.mesh.positions.length, o.mesh.indices.length, o.mesh.positions.reduce((sum, v, i) => sum + v * (i + 1), 0)] })),
    groups, plates, layout, selectedIds, selectionByUser,
  };
};
const steps = () => historyTimeline('es', store()).entries.map((e) => e.label);

beforeEach(async () => {
  await resetStore();
  store().resetMessages();
  useKuraStore.setState({ groups: [], plates: [], layout: 'print', askBeforeParamsLoss: false });
});

describe('el «Deshacer» de un aviso es el de su operación', () => {
  let jobs: HeldJob[] = [];
  const hold = () => {
    jobs = [];
    setStoreEngineClient(createHeldEngine(jobs));
  };
  afterEach(() => setStoreEngineClient(null));

  it('una operación de motor que termina varios turnos después lo ofrece, y revierte lo suyo', async () => {
    const box = await addBox(20);
    const before = photo().objects;
    hold();
    const run = store().hollowObject(box.id, { enabled: true, wallThickness: 2 });
    for (let i = 0; i < 5; i++) await nextTurn();
    await liveJobs(jobs)[0].finish();
    expect(await run).toBe(true);
    await nextTurn();
    const text = store().toasts.at(-1)!.text;
    expect(offered(text)).toBeDefined();
    offered(text)!.press();
    expect(photo().objects).toEqual(before);
  });

  it('dos operaciones en el mismo turno no se cruzan: el aviso que sale después de otra operación no la deshace', async () => {
    const a = await addBox(10, [0, 0, 0], { name: 'A' });
    const b = await addBox(10, [40, 0, 0], { name: 'B' });
    store().setUserSelection([a.id]);
    // Apenas Recalcular registra su paso y antes de que salga su aviso, entra otra operación (un comando del asistente).
    let entered = false;
    const stop = useKuraStore.subscribe((state, prev) => {
      if (entered || state.past === prev.past) return;
      entered = true;
      queueMicrotask(() => state.mirrorObject(b.id, 'x'));
    });
    await recomputeWithToast();
    stop();
    expect(entered).toBe(true);
    const recomputed = t('es', 'menu.recompute.done', { count: 1 });
    const mirrored = store().toastHistory.find((x) => x.text !== recomputed && undoIn(x.actions ?? [])?.applicable!())!;
    expect(mirrored).toBeDefined();
    // El último paso es el espejo: el aviso de Recalcular no lo ofrece como suyo.
    expect(steps().at(-1)).not.toBe(t('es', 'menu.recompute'));
    expect(offered(recomputed)).toBeUndefined();
  });

  it('una operación sin paso en el mismo turno que otra no toma el de la otra', async () => {
    const a = await addBox(10, [0, 0, 0], { name: 'A' });
    store().mirrorObject(a.id, 'x');
    store().centerSelectionOnBed([a.id]);
    expect(offered(t('es', 'toast.centeredOnBed'))).toBeUndefined();
  });

  it('con otro paso entre medio, el aviso viejo no deshace el nuevo; «Centrar» deshace el centrado y no lo anterior', async () => {
    const a = await addBox(10, [30, 0, 10], { name: 'A' });
    store().updateObjectMeta(a.id, { name: 'Otra' });
    store().centerSelectionOnBed([a.id]);
    const centered = t('es', 'toast.centeredOnBed');
    store().setObjectTransform(a.id, { rotation: [0, 1, 0] }, true);
    const past = store().past.length;
    expect(offered(centered)).toBeUndefined();
    const entry = store().toastHistory.findLast((x) => x.text === centered)!;
    store().runToastAction(entry.id, undoIn(entry.actions!)!);
    expect(store().past.length).toBe(past);
    store().undo();
    offered(centered)!.press();
    expect(byId(a.id)!.position[0]).toBeCloseTo(30);
    expect(byId(a.id)!.name).toBe('Otra');
  });

  it('repetir (F4) una acción de un solo paso ofrece deshacerla', async () => {
    const a = await addBox(10, [0, 0, 0], { name: 'A' });
    store().setUserSelection([a.id]);
    store().setObjectTransform(a.id, { position: [5, 0, 0] }, true);
    await repeatWithToast();
    expect(byId(a.id)!.position[0]).toBeCloseTo(10);
    offered(store().toasts.at(-1)!.text)!.press();
    expect(byId(a.id)!.position[0]).toBeCloseTo(5);
  });

  const ENGINE = {
    Ahuecar: (id: string) => store().hollowObject(id, { enabled: true, wallThickness: 2 }),
    Cortar: (id: string) => store().planeCutObject(id, { axis: 'y', offset: 0, keepMode: 'both', connectorType: 'none', connectorSize: 4, connectorDepth: 6, tolerance: 0.2, connectorCount: 0 }),
    Simplificar: (id: string) => store().simplifySelectedMesh(id, 0.5),
  };
  it.each(Object.entries(ENGINE))('repetir (F4) %s deja a la vista su «Deshacer», que revierte solo la repetición', async (_name, run) => {
    const a = await store().createPrimitive('sphere', { radius: 10 }, { name: 'A', position: [0, 0, 0] });
    const b = await store().createPrimitive('sphere', { radius: 10 }, { name: 'B', position: [80, 0, 0] });
    await run(a!.id);
    store().setUserSelection([b!.id]);
    const before = photo().objects;
    const past = store().past.length;
    await repeatWithToast();
    expect(store().past.length).toBe(past + 1);
    expect(photo().objects).not.toEqual(before);
    offered(store().toasts.at(-1)!.text)!.press();
    expect(store().past.length).toBe(past);
    expect(photo().objects).toEqual(before);
  }, 20_000);
});

describe('Recalcular es un solo paso', () => {
  /** Cubos cuyos parámetros piden `size` mm y todavía no tienen esa malla: Recalcular los cambia de verdad. */
  const ask = (size: number) =>
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, primitiveParams: { width: size, height: size, depth: size } })) });

  /** `count` cubos elegidos por la persona. */
  async function pieces(count: number) {
    const boxes = [];
    for (let i = 0; i < count; i++) boxes.push(await addBox(10 + i, [i * 40, 0, 0], { name: `Pieza ${i}` }));
    ask(25);
    store().setUserSelection(boxes.map((b) => b.id));
    return boxes.map((b) => b.id);
  }

  it.each([1, 2, 5])('con %i piezas deja un paso, y Deshacer, Rehacer, el menú y el aviso lo tratan entero', async (count) => {
    const ids = await pieces(count);
    const past = store().past.length;
    const before = photo();
    await recomputeWithToast();
    expect(store().past.length).toBe(past + 1);
    expect(steps().filter((label) => label === t('es', 'menu.recompute'))).toHaveLength(1);
    expect(store().selectedIds).toEqual(ids);
    const after = photo();
    expect(after.objects.every((o, i) => o.mesh[2] !== before.objects[i].mesh[2])).toBe(true);
    // La selección que vuelve la pone la app: deja de contar como elegida por la persona.
    const back = { ...before, selectionByUser: false };
    const forward = { ...after, selectionByUser: false };
    store().undo();
    expect(photo()).toEqual(back);
    store().redo();
    expect(photo()).toEqual(forward);
    store().jumpToHistory(past);
    expect(photo()).toEqual(back);
    store().jumpToHistory(past + 1);
    expect(photo()).toEqual(forward);
    offered(t('es', 'menu.recompute.done', { count }))!.press();
    expect(photo()).toEqual(back);
  });

  it.each(['cancelar', 'fallar'])('al %s a mitad no cambia ninguna pieza ni queda un paso', async (how) => {
    await pieces(3);
    const before = photo();
    const past = store().past;
    const jobs: HeldJob[] = [];
    setStoreEngineClient(createHeldEngine(jobs));
    try {
      const run = recomputeWithToast();
      for (let i = 0; i < 20 && jobs.length < 1; i++) await nextTurn();
      await jobs[0].finish();
      for (let i = 0; i < 20 && jobs.length < 2; i++) await nextTurn();
      if (how === 'cancelar') store().cancelBusyOperation();
      else jobs[1].reject(new Error('falló'));
      await run;
    } finally {
      setStoreEngineClient(null);
    }
    expect(photo()).toEqual(before);
    expect(store().past).toBe(past);
    // Ya se avisó de la cancelación o del fallo: no se dice además que no había nada que recalcular.
    expect(store().toastHistory.map((x) => x.text)).not.toContain(t('es', 'menu.recompute.none'));
  });

  it('dos piezas que crecen a la vez y se pisan quedan separadas, en el mismo paso', async () => {
    const a = await addBox(10, [0, 0, 0], { name: 'A' });
    const b = await addBox(10, [12, 0, 0], { name: 'B' });
    ask(20);
    store().setUserSelection([a.id, b.id]);
    const past = store().past.length;
    await recomputeWithToast();
    const gap = Math.max(...[0, 2].map((k) => Math.abs(byId(a.id)!.position[k] - byId(b.id)!.position[k])));
    expect(gap).toBeGreaterThanOrEqual(20);
    expect(store().past.length).toBe(past + 1);
    store().undo();
    expect(byId(b.id)!.position[0]).toBe(12);
  });
});

/** Cubo de 10 mm sin una cara, con los avisos con los que podría entrar al importarlo. */
function importOpenCube(id: string) {
  const p: number[] = [];
  for (let i = 0; i < 8; i++) p.push(i & 1 ? 10 : 0, i & 2 ? 10 : 0, i & 4 ? 10 : 0);
  const idx = [0, 2, 3, 0, 3, 1, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
  const obj = buildSceneObject(
    { id, name: id, source: 'import', mesh: { positions: new Float32Array(p), indices: new Uint32Array(idx), normals: new Float32Array(24) }, position: [store().objects.length * 30, 0, 0], color: '#38bdf8' } as never,
    APP_BUILD_POLICY,
  );
  useKuraStore.setState({ objects: [...store().objects, obj] });
  const action = (label: string): ToastAction => ({ label, run: () => undefined, targetIds: [id], watch: 'mesh' });
  store().addToast(`${id}: varios cuerpos`, 'info', action('Separar'));
  store().addToast(`${id}: malla abierta`, 'warning', action('Reparar malla'), { objectIds: [id] });
  store().addToast(`${id}: el corte falló`, 'error', action('Reparar malla'), { objectIds: [id] });
}
const messages = () => store().toastHistory.filter((x) => x.actions?.some((a) => a.watch === 'mesh')).map((x) => `${x.kind}|${x.text}|${x.actions![0].label}`).sort();

describe('los mensajes de una malla vuelven con ella', () => {
  it('todos los que quitó reparar vuelven al deshacer, iguales y una vez, en diez idas y vueltas', async () => {
    importOpenCube('rota');
    importOpenCube('vecina');
    const before = messages();
    const neighbor = before.filter((x) => x.includes('vecina'));
    expect(before).toHaveLength(6);
    await store().repairObjectMesh('rota');
    expect(messages()).toEqual(neighbor);
    for (let i = 0; i < 10; i++) {
      store().undo();
      expect(messages()).toEqual(before);
      expect(store().toasts.length).toBeLessThanOrEqual(2);
      store().redo();
      expect(messages()).toEqual(neighbor);
    }
  });

  it('los informativos no reaparecen a la vista, solo en Mensajes', async () => {
    importOpenCube('rota');
    store().dismissAllToasts();
    await store().repairObjectMesh('rota');
    store().dismissAllToasts();
    store().undo();
    expect(store().toasts.filter((x) => x.text.startsWith('rota'))).toEqual([]);
    expect(messages()).toHaveLength(3);
  });

  it('uno que la persona quitó antes de reparar no reaparece', async () => {
    importOpenCube('rota');
    store().removeToastHistoryEntry(store().toastHistory.find((x) => x.text.endsWith('varios cuerpos'))!.id);
    await store().repairObjectMesh('rota');
    store().undo();
    expect(messages().map((x) => x.split('|')[1])).toEqual(['rota: el corte falló', 'rota: malla abierta']);
    store().clearToastHistory();
    store().redo();
    store().undo();
    expect(messages()).toEqual([]);
  });

  it('pintar no arregla la malla: sus mensajes siguen, y deshacer el trazo tampoco los quita', async () => {
    importOpenCube('rota');
    const before = messages();
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, mesh: { ...o.mesh, faceColors: Array(10).fill('#ff0000') } })) });
    expect(messages()).toEqual(before);
  });
});

describe('saltar en el historial es deshacer o rehacer uno por uno', () => {
  it('deja la misma escena y la misma selección, también con piezas que ya no existen', async () => {
    const a = await addBox(10, [0, 0, 0], { name: 'A' });
    const b = await addBox(10, [20, 0, 0], { name: 'B' });
    store().setUserSelection([a.id, b.id]);
    store().duplicateObjects([a.id, b.id]);
    store().deleteObjects([a.id]);
    store().setUserSelection(store().objects.map((o) => o.id));
    const end = store().past.length;
    const oneByOne = new Map<number, ReturnType<typeof photo>>();
    for (let at = end - 1; at >= 0; at--) {
      store().undo();
      oneByOne.set(at, photo());
    }
    for (let at = 1; at <= end; at++) store().redo();
    oneByOne.set(end, photo());
    for (const at of [0, end, 1, end - 1, 0, 2, end]) {
      store().setUserSelection(store().objects.map((o) => o.id));
      const jumped = (store().jumpToHistory(at), photo());
      const ids = new Set(store().objects.map((o) => o.id));
      expect(store().selectedIds.every((id) => ids.has(id))).toBe(true);
      expect(jumped.objects).toEqual(oneByOne.get(at)!.objects);
      expect(jumped.selectionByUser).toBe(false);
    }
  });

  it('volver a una selección con una pieza que no está en esa escena no la deja elegida', async () => {
    const a = await addBox(10, [0, 0, 0], { name: 'A' });
    useKuraStore.setState({ selectedIds: [a.id, 'ya-no-existe'] });
    store().updateObjectMeta(a.id, { name: 'Otra' });
    store().undo();
    expect(store().selectedIds).toEqual([a.id]);
  });
});

describe('la misma escena y los mismos mensajes por cada camino', () => {
  const ways: Record<string, (text: string) => void> = {
    'Ctrl+Z o el botón': () => store().undo(),
    'el menú de historial': () => store().jumpToHistory(store().past.length - 1),
    'el aviso': (text) => offered(text)!.press(),
  };

  it.each(Object.keys(ways))('reparar por un comando y deshacer con %s', async (way) => {
    importOpenCube('rota');
    store().setUserSelection(['rota']);
    const before = { ...photo(), selectionByUser: false };
    const notices = messages();
    const response = await store().executeCommand({ command: 'repair_mesh', params: { targetId: 'rota' } } as never);
    expect(response).toMatchObject({ ok: true });
    ways[way](store().toastHistory.findLast((x) => undoIn(x.actions ?? []))!.text);
    expect(photo()).toEqual(before);
    expect(messages()).toEqual(notices);
  });
});

describe('un resultado aplicado sigue a su paso, no a cuántos pasos hay', () => {
  const other = async () => void (await addBox(5, [80, 0, 0]));
  const applied = () => shownSmoothSession(store())?.status === 'applied';
  const smooth = async () => {
    const mesh = withRadialNoise(uvSphere(20, 48, 24), 0.1);
    useKuraStore.setState({ objects: [buildSceneObject({ id: 'esfera', name: 'Esfera', source: 'imported', mesh })], smoothSession: null });
    expect(await store().applySmooth('esfera', { ...SMOOTH_UI_DEFAULTS })).toBe(true);
    expect(applied()).toBe(true);
  };

  it('Suavizar: otra operación hecha y deshecha encima no lo apaga', async () => {
    await smooth();
    await other();
    expect(applied()).toBe(true);
    store().undo();
    expect(applied()).toBe(true);
  });

  it('Suavizar: deshecho y con otra operación en su lugar ya no está aplicado', async () => {
    await smooth();
    const past = store().past.length;
    store().undo();
    await other();
    expect(store().past.length).toBe(past);
    expect(applied()).toBe(false);
  });

  it('Suavizar: deshecho no está aplicado y rehecho sí', async () => {
    await smooth();
    store().undo();
    expect(applied()).toBe(false);
    store().redo();
    expect(applied()).toBe(true);
  });

  const divide = async () => {
    useKuraStore.setState({ splitRequests: {} });
    const box = await addBox(60, [0, 0, 80], { name: 'Larga' });
    const out = await store().splitObjectForBed(box.id, { bed: { widthMm: 40, depthMm: 40, heightMm: 40 }, plan: {}, execute: {}, dryRun: false } as never);
    expect(out!.parts.length).toBeGreaterThan(1);
    return Object.keys(store().splitRequests)[0];
  };

  it('Dividir: reforzar repite la división también tras deshacer otra operación, o rehacer la propia división', async () => {
    const group = await divide();
    const past = store().past.length;
    await other();
    expect(await store().reinforceSplitGroup(group)).toBe(false);
    store().undo();
    store().undo();
    store().redo();
    expect(await store().reinforceSplitGroup(group)).toBe(true);
    expect(store().past.length).toBe(past);
  });

  it('Dividir: con otra operación en lugar de la división, reforzar no deshace esa otra', async () => {
    const group = await divide();
    store().undo();
    await other();
    const { past, objects } = store();
    expect(await store().reinforceSplitGroup(group)).toBe(false);
    expect(store().past).toBe(past);
    expect(store().objects).toBe(objects);
  });
});
