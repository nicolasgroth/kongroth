/**
 * @file src/store/__tests__/holeOwnerFile.store.test.ts
 * @description La pieza de un hueco en el archivo (`holeOf`, versión 9): se escribe siempre que ya se decidió, también que no es
 * de ninguna. Cerrar y abrir no cambia nada de lo que sigue: verlo en los dos modos, mover una pieza, deshacer. Un valor
 * inválido no se escribe, y al leerlo, o en una versión anterior, se rechaza.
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
import type { Vec3 } from '../../types/kura';
import { captureProject, hasProjectChanged } from '../projectDocument';
import { cutVolume, runSequences } from './holeSequences';
import type { SequenceMode } from './holeSequenceSteps';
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

const holeAt = async (position: Vec3) =>
  (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position, role: 'negative', name: 'Hueco' }))!.id;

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
  expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes }))).toBe(true);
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
  it('siempre que ya se decidió: su pieza, o null si no es de ninguna, con la versión 9', async () => {
    const { piece, hole } = await stacked();
    const alone = (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [-90, 0, -90], role: 'negative' }))!.id;
    const image = encodeProjectImage(document());
    expect(kuraVersion(image)).toBe(HOLE_OWNER_FORMAT_VERSION);
    expect(noted(image)).toEqual([[hole, piece], [alone, null]]);
  });

  it('sin huecos sueltos, el archivo sigue en la versión de antes', async () => {
    await addBox(40);
    const image = encodeProjectImage(document());
    expect(kuraVersion(image)).toBeLessThan(HOLE_OWNER_FORMAT_VERSION);
    expect(noted(image)).toEqual([]);
  });

  it('también en cada paso de deshacer y rehacer, aunque la escena ya no tenga huecos', async () => {
    const { piece, hole } = await stacked();
    store().deleteObjects([hole]);
    const image = encodeProjectImage(document());
    expect(noted(image)).toEqual([]);
    expect(kuraVersion(image)).toBe(HOLE_OWNER_FORMAT_VERSION);
    const ownerIn = (s: Pick<ProjectDocument, 'objects'>) => s.objects.find((o) => o.id === hole)?.holeOf;
    expect(decodeProject(image).past.map(ownerIn)).toEqual(document().past.map(ownerIn));
    expect(ownerIn(decodeProject(image).past.at(-1)!)).toBe(piece);
  });

  it('un hueco que aún no se decide va sin el dato y en la versión de antes, y abre', async () => {
    await stacked();
    const doc = withoutOwners(document());
    expect(noted(encodeProjectImage(doc))).toEqual([]);
    expect(kuraVersion(encodeProjectImage(doc))).toBeLessThan(HOLE_OWNER_FORMAT_VERSION);
    expect(decodeProject(encodeProjectImage(doc)).objects).toHaveLength(3);
  });

  it('una pieza que no está en ese paso, o un dato fuera de un hueco, se omite: el archivo abre', async () => {
    const { below, piece, hole } = await stacked();
    const doc = document();
    const wrong = (s: Pick<ProjectDocument, 'objects'>) => s.objects.map((o) =>
      (o.id === hole ? { ...o, holeOf: 'borrada' } : o.id === below ? { ...o, holeOf: piece } : o));
    const image = encodeProjectImage({ ...doc, objects: wrong(doc), past: doc.past.map((s) => ({ ...s, objects: wrong(s) })) });
    expect(noted(image)).toEqual([]);
    expect(kuraVersion(image)).toBeLessThan(HOLE_OWNER_FORMAT_VERSION);
    expect(decodeProject(image).past).toHaveLength(doc.past.length);
  });

  it('con un objeto dañado, el error es el de un proyecto dañado', async () => {
    await stacked();
    const doc = document();
    expect(() => encodeProjectImage({ ...doc, objects: [...doc.objects, null as never] })).toThrow(ProjectCodecError);
  });

  it('un hueco que un espejo llevó más allá del límite queda en el borde, y el proyecto se guarda', async () => {
    await addBox(40, [-99_960, 0, 0]);
    const hole = await holeAt([-99_990, -10, 0]);
    expect((await store().executeCommand({ id: 'e', command: 'mirror_object', params: { ids: [hole], plane: 'yz', at: 'bed', offsetMm: 60, keepOriginal: true } })).ok).toBe(true);
    const doc = document();
    expect(doc.objects.map((o) => o.position[0])).toEqual([-99_960, -99_990, 100_000]);
    expect(() => encodeProjectImage(doc)).not.toThrow();
  });

  it.each([1, -1])('una pieza llevada casi al límite de coordenadas (%s) deja su hueco en el borde, y el proyecto se guarda y abre', async (side) => {
    const piece = (await addBox(40)).id;
    const hole = await holeAt([12 * side, -10, 0]);
    store().setLayout('assembly');
    shift([99_995 * side, 0, 0], piece);
    expect(byId(hole)!.position).toEqual([100_000 * side, -10, 0]);
    const places = () => store().objects.map((o) => [o.position, o.restPose]);
    const before = places();
    await open(encodeProject(document()));
    expect(places()).toEqual(before);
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

  it('al deshacer en un proyecto de una versión anterior: el hueco es de la pieza que perfora al imprimir', async () => {
    const piece = (await addBox(40)).id;
    const hole = await holeAt([8, -10, 0]);
    shift([0, 0, 300], piece, hole);
    await open(encodeProject(withoutOwners(document())));
    store().undo();
    expect(byId(hole)!.holeOf).toBe(piece);
    store().setLayout('assembly');
    shift([90, 0, 0], piece);
    store().setLayout('print');
    expect(await cutVolume(byId(piece)!)).toBeLessThan(FULL - 1000);
  });

  it('al recuperar un borrador', async () => {
    const ids = await stacked();
    const { manifest, blocks } = await splitDocument(document());
    const doc = assembleDocument(JSON.parse(JSON.stringify(manifest)), new Map([...blocks].map(([key, b]) => [key, b.words])));
    await resetStore();
    const draft = { id: 'b', name: 'x.kongroth', updatedAt: 1, size: 1 } as unknown as Parameters<ReturnType<typeof store>['recoverProject']>[0];
    vi.mocked(loadRecoveryDocument).mockResolvedValueOnce({ ...draft, document: doc } as never);
    expect(await store().recoverProject(draft)).toBe(true);
    await expectStaysWithItsOwn(ids);
  });

  it('un hueco apartado de su pieza vuelve con ella: al moverla en armado sigue igual que sin cerrar', async () => {
    const piece = (await addBox(40)).id;
    const hole = await holeAt([0, -10, 0]);
    shift([90, 0, 0], hole);
    expect(byId(hole)!.holeOf).toBe(piece);
    const end = () => {
      store().setLayout('assembly');
      shift([90, 0, 0], piece);
      store().setLayout('print');
      return store().objects.map((o) => o.position);
    };
    const bytes = encodeProject(document());
    const unclosed = end();
    await open(bytes);
    expect(byId(hole)!.holeOf).toBe(piece);
    expect(end()).toEqual(unclosed);
  });

  it('un hueco sin pieza que en armado se ve cortando un cubo sigue sin pieza', async () => {
    const piece = (await addBox(40)).id;
    const hole = await holeAt([80, -10, 50]);
    store().setLayout('assembly');
    shift([80, 0, 0], piece);
    store().setLayout('print');
    shift([0, 0, -50], hole);
    store().setLayout('assembly');
    expect(byId(hole)!.holeOf).toBeNull();
    const bytes = encodeProject(document());
    store().setLayout('print');
    const volume = await cutVolume(byId(piece)!);
    await open(bytes);
    expect(byId(hole)!.holeOf).toBeNull();
    store().setLayout('print');
    expect(volume).toBeCloseTo(FULL, 0);
    expect(await cutVolume(byId(piece)!)).toBeCloseTo(volume, 0);
  });

  it.each(['borrada', 'borrada y repuesta', 'borrada, repuesta y borrada'])('con su pieza %s antes de guardar, abre igual', async (how) => {
    const { piece, hole } = await stacked();
    store().deleteObjects([piece]);
    if (how !== 'borrada') store().undo();
    if (how === 'borrada, repuesta y borrada') store().redo();
    const steps = () => [store(), ...store().past, ...store().future].map((s) => ('objects' in s ? s.objects.find((o) => o.id === hole)?.holeOf : 'pintura'));
    const before = steps();
    await open(encodeProject(document()));
    expect(steps()).toEqual(before);
  });

  // Medido cuando el dato se guardaba solo si había duda: cada una cambiaba algo al reabrir y mover una pieza, o quedaba entera.
  it.each<[SequenceMode, number[]]>([
    ['base', [19, 90, 568]], ['stacks', [7, 353, 429, 430, 642, 667]], ['groups', [36, 135, 246, 289, 416, 489]],
    ['far', [57, 133, 405, 561, 961, 1343, 1407]], ['edits', [107, 237, 416, 587, 644]],
  ])('en las secuencias conocidas (%s)', async (mode, seeds) => {
    for (const seed of seeds) {
      const [{ reopened }] = await runSequences(seed, seed, mode, { reopen: true });
      expect({ seed, reopened }).toEqual({ seed, reopened: [] });
    }
  }, 60_000);
});

describe('al leer se valida', () => {
  const read = async (edit: (objects: Array<Record<string, unknown>>, ids: Ids) => void, version = HOLE_OWNER_FORMAT_VERSION) => {
    const ids = await stacked();
    const image = encodeProjectImage({ ...document(), past: [], future: [] });
    return () => decodeProject(repackKura(image, version, (m) => edit((m as unknown as Manifest).current.objects, ids)));
  };
  const hole = (objects: Array<Record<string, unknown>>) => objects.find((o) => o.role === 'negative')!;

  it('que no es de ninguna (nulo) abre así', async () => {
    expect(hole((await read((o) => { hole(o).holeOf = null; }))().objects as unknown as Array<Record<string, unknown>>).holeOf).toBeNull();
  });

  it('el mismo archivo sin tocar abre', async () => {
    expect((await read(() => {}))().objects).toHaveLength(3);
  });

  it.each<[string, (objects: Array<Record<string, unknown>>, ids: Ids) => void]>([
    ['una pieza que no existe', (o) => { hole(o).holeOf = 'otra'; }],
    ['él mismo', (o, ids) => { hole(o).holeOf = ids.hole; }],
    ['nulo en una pieza', (o, ids) => { o.find((x) => x.id === ids.below)!.holeOf = null; }],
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
    expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes: bad }))).toBe(false);
    expect(store().objects).toBe(before);
    expect(byId(ids.hole)!.holeOf).toBe(ids.piece);
  });
});
