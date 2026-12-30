/**
 * @file src/store/__tests__/looseHoleReopen.store.test.ts
 * @description De qué pieza es un hueco suelto se guarda solo si hay duda: una prueba por cada camino en que hay que recuperarlo (abrir un
 * `.kura`, recuperar un borrador, deshacer después de abrir) o en que la escena vuelve sin sus dos lugares (reabrir un 3MF).
 * El caso es el difícil: el hueco está agrupado con una pieza que no es la suya y en armado cruza las dos. Y que lo que una
 * operación no toca conserve sus arreglos, que es como `holeOwner.ts` sabe qué se movió.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeProjectImage } from '../../project/projectCodec';
import { assembleDocument, splitDocument } from '../../project/recoveryDraftFormat';
import { loadRecoveryDocument } from '../../project/recoveryDraftStore';
import type { Vec3 } from '../../types/kura';
import { saveFileSet } from '../../utils/platformBridge';
import { captureProject, hasProjectChanged } from '../projectDocument';
import { cutVolume } from './holeSequences';
import { addBox, byId, resetStore, store } from './storeTestUtils';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));
vi.mock('../../project/recoveryDraftStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../project/recoveryDraftStore')>()),
  loadRecoveryDocument: vi.fn(async () => null),
}));
vi.mock('../../project/projectRecoveryStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../project/projectRecoveryStorage')>()),
  moveRecoveryDraft: vi.fn(async () => true),
}));

const FULL = 40 ** 3;
const CUT = FULL - 40 * 10 * 10;
const shift = (d: Vec3, ...ids: string[]) =>
  store().setObjectTransforms(new Map(ids.map((id) => [byId(id)!, { position: byId(id)!.position.map((v, i) => v + d[i]) as Vec3 }])));
const addHole = async () =>
  (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [8, -10, -4], role: 'negative', name: 'Hueco' }))!.id;

/** El hueco es de `piece` y está agrupado con `other`, que en armado se junta hasta que él cruza las dos. */
async function mixed(groupIn: 'print' | 'assembly' = 'print') {
  const piece = (await addBox(40, [0, 0, 0], { name: 'Suya' })).id;
  const hole = await addHole();
  const other = (await addBox(40, [150, 0, 0], { name: 'Otra' })).id;
  if (groupIn === 'print') store().groupObjects([hole, other]);
  store().setLayout('assembly');
  if (groupIn === 'assembly') store().groupObjects([hole, other]);
  shift([-125, 0, 0], other);
  return { piece, hole, other };
}

async function expectPrintsInItsOwn({ piece, other }: { piece: string; other: string }) {
  store().setLayout('print');
  expect(store().layout ?? 'print').toBe('print');
  expect(await cutVolume(byId(piece)!)).toBeCloseTo(CUT, 0);
  expect(await cutVolume(byId(other)!)).toBeCloseTo(FULL, 0);
}

async function reopen() {
  const bytes = encodeProjectImage(captureProject(store()));
  await resetStore();
  expect(await store().openProject(async () => ({ name: 'x.kura', bytes }))).toBe(true);
  expect(hasProjectChanged(store().savedProject!, store())).toBe(false);
}

beforeEach(async () => {
  await resetStore();
});

describe('el hueco se imprime en su pieza', () => {
  it.each(['print', 'assembly'] as const)('al abrir un proyecto guardado en armado, agrupado en %s', async (groupIn) => {
    const ids = await mixed(groupIn);
    await reopen();
    expect(byId(ids.hole)!.holeOf).toBe(ids.piece);
    await expectPrintsInItsOwn(ids);
  });

  it('al abrir uno guardado en imprimir, después de pasar por armado', async () => {
    const ids = await mixed();
    const seen = store().objects.map((o) => o.position);
    store().setLayout('print');
    await reopen();
    store().setLayout('assembly');
    expect(store().objects.map((o) => o.position)).toEqual(seen);
    await expectPrintsInItsOwn(ids);
  });

  it('al recuperar un borrador', async () => {
    const ids = await mixed();
    const { manifest, blocks } = await splitDocument(captureProject(store()));
    const words = new Map([...blocks].map(([key, block]) => [key, block.words]));
    await resetStore();
    const draft = { id: 'b', name: 'x.kura', updatedAt: 1, size: 1 } as unknown as Parameters<ReturnType<typeof store>['recoverProject']>[0];
    const document = assembleDocument(JSON.parse(JSON.stringify(manifest)), words);
    vi.mocked(loadRecoveryDocument).mockResolvedValueOnce({ ...draft, document } as never);
    expect(await store().recoverProject(draft)).toBe(true);
    await expectPrintsInItsOwn(ids);
  });

  it('al deshacer hasta un paso que venía en el archivo', async () => {
    const ids = await mixed();
    shift([0, 0, 90], ids.other);
    await reopen();
    store().undo();
    await expectPrintsInItsOwn(ids);
  });

  it('al reabrir un 3MF exportado en armado: vuelve como se imprime', async () => {
    await mixed();
    expect(await store().exportModel({ format: '3mf', scope: 'scene', fileName: 'x' })).toBe(true);
    const file = vi.mocked(saveFileSet).mock.calls.at(-1)![0][0].data as Uint8Array;
    await resetStore();
    const read = async () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    expect(await store().importModelFiles([{ name: 'x.3mf', read }])).toBe(true);
    const named = (name: string) => store().objects.find((o) => o.name === name)!.id;
    expect(byId(named('Hueco'))!.role).toBe('negative');
    await expectPrintsInItsOwn({ piece: named('Suya'), other: named('Otra') });
  });
});

describe('lo que una operación no toca conserva sus arreglos', () => {
  const run = (command: string, params: Record<string, unknown>) => store().executeCommand({ id: 'x', command: command as never, params });
  const operations: Array<[string, (a: string, b: string) => unknown]> = [
    ['mover', (a) => shift([5, 0, 0], a)],
    ['alinear', (a, b) => { store().setSelection([a, b]); return store().alignSelectedObjects('minX'); }],
    ['agrupar', (a, b) => store().groupObjects([a, b])],
    ['ocultar', (a) => store().updateObjectMeta(a, { visible: false })],
    ['duplicar', (a) => store().duplicateObjects([a])],
    ['borrar', (a) => store().deleteObjects([a])],
    ['espejar por eje', (a) => store().mirrorObject(a, 'x')],
    ['patrón', (a) => run('pattern_linear', { ids: [a], count: 2, axis: 'x', distanceMm: 65 })],
    ['espejo con plano', (a) => run('mirror_object', { ids: [a], plane: 'yz', at: 'bed', offsetMm: 60, keepOriginal: false })],
    ['unir', (a, b) => run('combine_objects', { ids: [a, b] })],
    ['restar', (a, b) => run('boolean_operation', { targetId: a, toolIds: [b], op: 'subtract' })],
  ];
  it.each(operations)('%s', async (_name, act) => {
    const [a, b] = [(await addBox(40)).id, (await addBox(40, [20, 0, 0])).id];
    const others = [(await addBox(40, [150, 0, 0])).id, (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [150, -10, 0], role: 'negative' }))!.id];
    store().setLayout('assembly');
    const before = others.map((id) => byId(id)!);
    const scene = store().objects;
    await act(a, b);
    expect(store().objects).not.toBe(scene);
    others.forEach((id, i) => {
      for (const key of ['position', 'rotation', 'scale'] as const) expect(byId(id)![key]).toBe(before[i][key]);
    });
  });
});
