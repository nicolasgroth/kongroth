/**
 * @file src/store/__tests__/holeOwnerFile.store.test.ts
 * @description La pieza de un hueco en el archivo (`holeOf`, versión 9): se escribe solo si el hueco perfora dos piezas o más y,
 * sin ella, se abriría con otra; en cualquier otro caso el archivo es idéntico. Vuelve al abrir, al recuperar un borrador y al
 * deshacer hasta un paso del archivo, y un valor inválido o en una versión anterior se rechaza.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { repackKura } from '../../project/__tests__/legacyKura';
import { decodeProject, encodeProject, encodeProjectImage, HOLE_OWNER_FORMAT_VERSION, ProjectCodecError } from '../../project/projectCodec';
import type { ProjectDocument } from '../../project/projectSchema';
import { assembleDocument, splitDocument } from '../../project/recoveryDraftFormat';
import { loadRecoveryDocument } from '../../project/recoveryDraftStore';
import { kuraVersion } from '../../project/kuraEnvelope';
import { holesWithOwner } from '../../project/storedHoleOwner';
import type { Vec3 } from '../../types/kura';
import { captureProject, hasProjectChanged } from '../projectDocument';
import { cutVolume, runSequences } from './holeSequences';
import { addBox, byId, resetStore, store } from './storeTestUtils';

vi.mock('../../project/recoveryDraftStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../project/recoveryDraftStore')>()),
  loadRecoveryDocument: vi.fn(async () => null),
}));
vi.mock('../../project/projectRecoveryStorage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../project/projectRecoveryStorage')>()),
  moveRecoveryDraft: vi.fn(async () => true),
}));

const FULL = 40 ** 3;
const shift = (d: Vec3, ...ids: string[]) =>
  store().setObjectTransforms(new Map(ids.map((id) => [byId(id)!, { position: byId(id)!.position.map((v, i) => v + d[i]) as Vec3 }])));

/** Una pieza con su hueco puesta encima de otra: el hueco cruza las dos, igual en los dos modos. Leído sin más, sería de la de abajo. */
async function stacked() {
  const below = (await addBox(40, [0, 0, 0], { name: 'Abajo' })).id;
  const piece = (await addBox(40, [150, 0, 0], { name: 'Suya' })).id;
  const hole = (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [150, -10, 0], role: 'negative', name: 'Hueco' }))!.id;
  shift([-150, 40, 0], piece, hole);
  expect(byId(hole)!.holeOf).toBe(piece);
  return { below, piece, hole };
}
type Ids = Awaited<ReturnType<typeof stacked>>;

/** Al mover solo la de abajo en armado, el corte sigue en la suya. */
async function expectStaysWithItsOwn({ below, piece, hole }: Ids) {
  expect(byId(hole)!.holeOf).toBe(piece);
  store().setLayout('assembly');
  shift([0, 0, 90], below);
  store().setLayout('print');
  expect(await cutVolume(byId(piece)!)).toBeLessThan(FULL - 1000);
}

async function open(bytes: Uint8Array) {
  await resetStore();
  expect(await store().openProject(async () => ({ name: 'x.kura', bytes }))).toBe(true);
  expect(hasProjectChanged(store().savedProject!, store())).toBe(false);
}
const document = (): ProjectDocument => captureProject(store());
const withoutOwners = (doc: ProjectDocument): ProjectDocument => {
  const bare = <T extends Pick<ProjectDocument, 'objects'>>(s: T): T => ({ ...s, objects: s.objects.map(({ holeOf: _drop, ...o }) => o) });
  return { ...bare(doc), past: doc.past.map(bare), future: doc.future.map(bare) };
};

type Manifest = { current: { objects: Array<Record<string, unknown>> } };
const manifestOf = (image: Uint8Array): Manifest =>
  JSON.parse(new TextDecoder().decode(image.subarray(16, 16 + new DataView(image.buffer, image.byteOffset).getUint32(8, true))));
const noted = (image: Uint8Array) => manifestOf(image).current.objects.filter((o) => 'holeOf' in o).map((o) => [o.id, o.holeOf]);

beforeEach(async () => {
  await resetStore();
});

describe('cuándo se escribe', () => {
  it('si el hueco cruza dos piezas y se leería otra: solo en él, con la versión 9', async () => {
    const { piece, hole } = await stacked();
    const image = encodeProjectImage(document());
    expect(kuraVersion(image)).toBe(HOLE_OWNER_FORMAT_VERSION);
    expect(noted(image)).toEqual([[hole, piece]]);
  });

  it.each(['print', 'assembly'] as const)('si no hay duda, el archivo es idéntico byte a byte al que no sabe de quién es (%s)', async (layout) => {
    const { below, piece } = await stacked();
    // Separada de la otra ya no cruza dos. Y uno apartado de todas, aunque sea de una pieza, tampoco lo lleva.
    shift([200, 0, 0], below);
    const apart = (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [12, 30, 12], role: 'negative' }))!.id;
    shift([-90, 0, -90], apart);
    expect(byId(apart)!.holeOf).toBe(piece);
    store().setLayout(layout);
    const doc = { ...document(), past: [], future: [] };
    expect(doc.objects.some((o) => o.holeOf)).toBe(true);
    const image = encodeProjectImage(doc);
    expect(kuraVersion(image)).toBeLessThan(HOLE_OWNER_FORMAT_VERSION);
    expect(image).toEqual(encodeProjectImage(withoutOwners(doc)));
  });

  it('si cruza dos y se lee bien, tampoco se escribe', async () => {
    const piece = (await addBox(40)).id;
    const hole = (await store().createPrimitive('box', { width: 10, height: 90, depth: 10 }, { position: [0, -10, 0], role: 'negative' }))!.id;
    const above = (await addBox(40, [150, 0, 0])).id;
    shift([-150, 40, 0], above);
    expect(byId(hole)!.holeOf).toBe(piece);
    const doc = document();
    expect(encodeProjectImage(doc)).toEqual(encodeProjectImage(withoutOwners(doc)));
  });

  it('basta un paso de deshacer', async () => {
    const { below, hole } = await stacked();
    shift([200, 0, 0], below);
    const image = encodeProjectImage(document());
    expect(noted(image)).toEqual([]);
    expect(kuraVersion(image)).toBe(HOLE_OWNER_FORMAT_VERSION);
    expect(decodeProject(image).past.some((s) => s.objects.some((o) => o.id === hole && o.holeOf))).toBe(true);
  });

  it('lo decidido para un paso se recuerda, y se decide otra vez si cambia la cama o el modo', async () => {
    const { hole } = await stacked();
    const doc = document();
    const first = holesWithOwner(doc, doc);
    expect([...first]).toEqual([hole]);
    expect(holesWithOwner({ ...doc }, doc)).toBe(first);
    expect(holesWithOwner(doc, { ...doc, customBedDimensions: { width: 300, depth: 300, height: 300 } })).not.toBe(first);
    expect(holesWithOwner({ ...doc, layout: 'assembly' }, doc)).not.toBe(first);
  });

  it('abrir y volver a guardar da el mismo archivo', async () => {
    await stacked();
    const image = encodeProjectImage({ ...document(), info: undefined });
    await open(image);
    expect(encodeProjectImage({ ...document(), info: undefined })).toEqual(image);
  });
});

describe('vuelve con su pieza', () => {
  it.each(['print', 'assembly'] as const)('al abrir uno guardado en %s', async (layout) => {
    const ids = await stacked();
    store().setLayout(layout);
    await open(encodeProject(document()));
    await expectStaysWithItsOwn(ids);
  });

  it('al deshacer hasta un paso que venía en el archivo', async () => {
    const ids = await stacked();
    shift([200, 0, 0], ids.below);
    await open(encodeProject(document()));
    store().undo();
    await expectStaysWithItsOwn(ids);
  });

  it('al recuperar un borrador', async () => {
    const ids = await stacked();
    const { manifest, blocks } = await splitDocument(document());
    const doc = assembleDocument(JSON.parse(JSON.stringify(manifest)), new Map([...blocks].map(([key, b]) => [key, b.words])));
    await resetStore();
    const draft = { id: 'b', name: 'x.kura', updatedAt: 1, size: 1 } as unknown as Parameters<ReturnType<typeof store>['recoverProject']>[0];
    vi.mocked(loadRecoveryDocument).mockResolvedValueOnce({ ...draft, document: doc } as never);
    expect(await store().recoverProject(draft)).toBe(true);
    await expectStaysWithItsOwn(ids);
  });

  // Medido sin el campo: al reabrir y mover una pieza, otra que salía perforada se imprimía entera.
  it.each([['stacks', [430, 667]], ['groups', [36, 135, 247, 253, 289, 347, 489]]] as const)('en las secuencias conocidas (%s)', async (mode, seeds) => {
    for (const seed of seeds) {
      const [{ reopened }] = await runSequences(seed, seed, mode, { reopen: true });
      expect({ seed, reopened }).toEqual({ seed, reopened: [] });
    }
  }, 30_000);
});

describe('al leer se valida', () => {
  const read = async (edit: (objects: Array<Record<string, unknown>>, ids: Ids) => void, version = HOLE_OWNER_FORMAT_VERSION) => {
    const ids = await stacked();
    const image = encodeProjectImage({ ...document(), past: [], future: [] });
    return () => decodeProject(repackKura(image, version, (m) => edit((m as unknown as Manifest).current.objects, ids)));
  };
  const hole = (objects: Array<Record<string, unknown>>) => objects.find((o) => o.role === 'negative')!;

  it('el mismo archivo sin tocar abre', async () => {
    expect((await read(() => {}))().objects).toHaveLength(3);
  });

  it.each<[string, (objects: Array<Record<string, unknown>>, ids: Ids) => void]>([
    ['una pieza que no existe', (o) => { hole(o).holeOf = 'otra'; }],
    ['él mismo', (o, ids) => { hole(o).holeOf = ids.hole; }],
    ['nulo', (o) => { hole(o).holeOf = null; }],
    ['número', (o) => { hole(o).holeOf = 3; }],
    ['texto vacío', (o) => { hole(o).holeOf = ''; }],
    ['en una pieza', (o, ids) => { o.find((x) => x.id === ids.below)!.holeOf = ids.piece; }],
    ['de una referencia', (o, ids) => { o.find((x) => x.id === ids.piece)!.role = 'reference'; }],
  ])('rechaza %s', async (_name, edit) => {
    const act = await read(edit);
    expect(act).toThrow(ProjectCodecError);
  });

  it('un archivo de una versión anterior no puede traerlo', async () => {
    const act = await read(() => {}, HOLE_OWNER_FORMAT_VERSION - 1);
    expect(act).toThrow(ProjectCodecError);
  });

  it('un archivo rechazado no cambia la escena abierta', async () => {
    const ids = await stacked();
    const bad = repackKura(encodeProjectImage(document()), HOLE_OWNER_FORMAT_VERSION, (m) => { hole((m as unknown as Manifest).current.objects).holeOf = 'otra'; });
    const before = store().objects;
    expect(await store().openProject(async () => ({ name: 'x.kura', bytes: bad }))).toBe(false);
    expect(store().objects).toBe(before);
    expect(byId(ids.hole)!.holeOf).toBe(ids.piece);
  });
});
