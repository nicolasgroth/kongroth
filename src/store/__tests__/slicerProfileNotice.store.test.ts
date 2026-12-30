/**
 * @file src/store/__tests__/slicerProfileNotice.store.test.ts
 * @description Avisos del 3MF con varias placas al terminar de exportar, en la app y en `export_3mf` (con bytes y sin
 * ellos): sin perfil del laminador dice que abrirá todo en una sola placa; con una placa, con perfil o con un archivo por
 * placa, nada. Fuera de la cama se mide contra la del perfil. El perfil de un proyecto importado queda ofrecido en
 * memoria, solo con sus nombres y su cama, y no se usa ni se guarda. Las muestras para el autor llevan perfil.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractSlicerProjectSample, SLICER_PROJECT_SETTINGS_PATH, type SlicerProjectSample } from '../../engine/io/slicerProjectSample';
import { TRAY_GROUPS, twoTrays } from '../../engine/__tests__/trayScenes';
import { authorSampleProblem, writeAuthorSample } from '../../test/authorSample';
import type { KuraCommandRequest } from '../../types/kura';
import { saveFileSet } from '../../utils/platformBridge';
import { saveSlicerProjectSample, STORAGE_SLICER_PROJECT_KEY } from '../slicerProjectPreference';
import { useKuraStore } from '../useKuraStore';
import { emptyScene, memoryStorage, platesScene, PROFILE, rectangle, slicerProjectFile } from './slicerPlateScene';
import { seenBySlicer } from '../../test/slicerView';
import { store } from './storeTestUtils';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));

const NEED = 'EXPORT_PLATES_NEED_PROFILE';
const saved = () => vi.mocked(saveFileSet).mock.calls.at(-1)![0][0].data as Uint8Array;
const toBuffer = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const save = (bed?: SlicerProjectSample['bed']) => expect(saveSlicerProjectSample({ ...PROFILE, ...(bed === undefined ? {} : { bed }) })).toBe(true);
const toasts = () => store().toastHistory.map((x) => x.text);
const onePlate = () => toasts().filter((x) => x.startsWith('El laminador abrirá todo en una sola placa'));

async function app(extra: Record<string, unknown> = {}) {
  useKuraStore.setState({ toasts: [], toastHistory: [] });
  expect(await store().exportModel({ format: '3mf', scope: 'scene', fileName: 'x', ...extra })).toBe(true);
}
async function command(params: Record<string, unknown> = { returnBytes: true }) {
  const request = { id: 'exp', command: 'export_3mf' as KuraCommandRequest['command'], params };
  const res = await store().executeCommand(request, 'mcp') as { ok: boolean; error?: string; warnings?: Array<{ code: string; params: Record<string, unknown> }> };
  expect(res.ok, res.error).toBe(true);
  return res.warnings ?? [];
}

let storage: ReturnType<typeof memoryStorage>;
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal('localStorage', storage);
  vi.mocked(saveFileSet).mockClear();
  vi.mocked(saveFileSet).mockImplementation(async () => true);
});
afterEach(() => vi.unstubAllGlobals());

describe('varias placas sin perfil', () => {
  it('se avisa al terminar, después de «Exportado», y el comando lo devuelve con bytes y sin ellos', async () => {
    await platesScene(3);
    await app();
    expect(onePlate()).toHaveLength(1);
    expect(onePlate()[0]).toContain('3 placas');
    expect(toasts().findIndex((x) => /x\.3mf/.test(x))).toBeLessThan(toasts().indexOf(onePlate()[0]));
    expect(store().toasts.find((x) => x.text === onePlate()[0])!.kind).toBe('warning');
    expect(await command()).toEqual([expect.objectContaining({ code: NEED, params: { count: 3 } })]);
    expect((await command({})).map((w) => w.code)).toEqual([NEED]);
  });

  it('exportar otra vez con perfil quita el aviso anterior de la pantalla', async () => {
    await platesScene(2);
    await app();
    const shown = () => store().toasts.filter((x) => x.text.startsWith('El laminador abrirá')).length;
    expect(shown()).toBe(1);
    save({ widthMm: 256, depthMm: 256 });
    expect(await store().exportModel({ format: '3mf', scope: 'scene', fileName: 'x' })).toBe(true);
    expect(shown()).toBe(0);
  });

  it('si no se guarda el archivo, no se avisa', async () => {
    await platesScene(2);
    vi.mocked(saveFileSet).mockImplementation(async () => false);
    useKuraStore.setState({ toasts: [], toastHistory: [] });
    expect(await store().exportModel({ format: '3mf', scope: 'scene', fileName: 'x' })).toBe(false);
    expect(onePlate()).toEqual([]);
  });

  it('también con las placas de un 3MF importado que siguen en grupos', async () => {
    await emptyScene();
    useKuraStore.setState({ groups: [...TRAY_GROUPS], objects: twoTrays(), selectedIds: [] });
    await app();
    expect(onePlate()).toHaveLength(1);
    expect((await command()).map((w) => w.code)).toContain(NEED);
  });

  it.each([
    ['una placa', async () => void await platesScene(1), {}],
    ['las piezas de una sola placa', async () => void await platesScene(3), { plateId: 'p2' }],
    ['perfil', async () => { save({ widthMm: 256, depthMm: 256 }); await platesScene(3); }, {}],
    ['perfil guardado sin cama y una placa', async () => { save(); await platesScene(1); }, {}],
  ])('con %s no se avisa', async (_name, arrange, extra) => {
    await arrange();
    await app(extra);
    expect(onePlate()).toEqual([]);
    expect(await command({ returnBytes: true, ...extra })).toEqual([]);
  });

  it('con un archivo por placa no se avisa', async () => {
    await platesScene(3);
    await app({ plateMode: 'perPlate' });
    expect(onePlate()).toEqual([]);
  });
});

describe('cama del perfil en los avisos', () => {
  it('«fuera de la cama» mide contra la del perfil y nombra su impresora', async () => {
    save({ widthMm: 150, depthMm: 150 });
    await platesScene(2, { bedMm: 256 });
    await app();
    const outside = toasts().filter((x) => x.includes('fuera de la cama'));
    expect(outside).toHaveLength(1);
    expect(outside[0]).toContain(`fuera de la cama de ${PROFILE.printerSettingsId} (150 × 150 mm)`);
    const [warning] = await command();
    expect(warning).toMatchObject({ code: 'EXPORT_OUTSIDE_BED', params: { count: 4, reason: 'profile', w: 150, d: 150 } });
  });

  it('una pieza que solo se sale de la cama de Kurra Studio cabe en la del perfil: sin aviso', async () => {
    save({ widthMm: 256, depthMm: 256 });
    await platesScene(2, { bedMm: 160 });
    expect(await command()).toEqual([]);
    storage.data.clear();
    expect((await command()).map((w) => w.code)).toEqual(['EXPORT_OUTSIDE_BED', NEED]);
  });

  it('un perfil que no dice su cama se usa y, con varias placas, se avisa con qué cama se ubicaron', async () => {
    save();
    await platesScene(2, { bedMm: 180 });
    await app();
    expect(onePlate()).toEqual([]);
    expect(toasts().filter((x) => x.startsWith(`El perfil de ${PROFILE.printerSettingsId} no dice cuánto mide su cama`))).toHaveLength(1);
    expect(await command()).toEqual([expect.objectContaining({ code: 'EXPORT_PROFILE_BED_UNUSED', params: { printer: PROFILE.printerSettingsId, w: 180, d: 180, reason: 'unknown' } })]);
  });

  it('una cama que no sirve no se usa y se avisa con la que se usó', async () => {
    save(null);
    await platesScene(2, { bedMm: 220 });
    await app();
    expect(toasts().filter((x) => x.startsWith(`La cama del perfil de ${PROFILE.printerSettingsId} no es un rectángulo`))).toHaveLength(1);
    expect(await command()).toEqual([expect.objectContaining({ code: 'EXPORT_PROFILE_BED_UNUSED', params: { printer: PROFILE.printerSettingsId, w: 220, d: 220 } })]);
  });
});

describe('perfil de un proyecto importado', () => {
  /** El 3MF de la escena actual con un perfil de laminador completo dentro, como lo guardaría él. */
  async function projectWithProfile() {
    await platesScene(2);
    await app();
    const settings = unzipSync(slicerProjectFile(rectangle(256), { print_host: '10.0.0.2', printhost_apikey: 'SECRETO', layer_height: '0.2' }))[SLICER_PROJECT_SETTINGS_PATH];
    return zipSync({ ...unzipSync(saved()), [SLICER_PROJECT_SETTINGS_PATH]: settings });
  }

  it('queda ofrecido solo con sus nombres y su cama; exportar sin aceptarlo no lo usa ni lo guarda', async () => {
    const bytes = await projectWithProfile();
    await emptyScene();
    useKuraStore.setState({ importedSlicerProfile: null });
    expect(await store().importModelFiles([{ name: 'proyecto.3mf', read: async () => toBuffer(bytes) }])).toBe(true);
    expect(store().importedSlicerProfile).toEqual({ fileName: 'proyecto.3mf', profile: { ...PROFILE, bed: { widthMm: 256, depthMm: 256 } } });
    await app();
    expect(Object.keys(unzipSync(saved()))).not.toContain(SLICER_PROJECT_SETTINGS_PATH);
    expect(onePlate()).toHaveLength(1);
    expect(storage.data.has(STORAGE_SLICER_PROJECT_KEY)).toBe(false);
    expect([...storage.data.values()].join()).not.toMatch(/SECRETO|10\.0\.0\.2|Impresora de prueba/);

    // Un archivo sin perfil no borra el ofrecido; abrir otro proyecto, sí.
    expect(await store().importModelFiles([{ name: 'plano.obj', read: async () => toBuffer(new TextEncoder().encode('v 0 0 0\nv 3 0 0\nv 0 3 0\nf 1 2 3\n')) }])).toBe(true);
    expect(store().importedSlicerProfile?.fileName).toBe('proyecto.3mf');
    store().newProject();
    expect(store().importedSlicerProfile).toBeNull();
  });

  it('un 3MF exportado por la app no dice la cama de su perfil: no se ofrece', async () => {
    save({ widthMm: 256, depthMm: 256 });
    await platesScene(2, { bedMm: 180 });
    await app();
    const own = saved();
    expect(Object.keys(unzipSync(own))).toContain(SLICER_PROJECT_SETTINGS_PATH);
    await emptyScene(180);
    useKuraStore.setState({ importedSlicerProfile: null });
    expect(await store().importModelFiles([{ name: 'propio.3mf', read: async () => toBuffer(own) }])).toBe(true);
    expect(store().importedSlicerProfile).toBeNull();
  });

  it('al aceptarlo, el archivo lo lleva sin ninguna clave de conexión ni de impresión', async () => {
    const read = extractSlicerProjectSample(await projectWithProfile());
    if (!read.ok) throw new Error(read.reason);
    expect(saveSlicerProjectSample(read.sample)).toBe(true);
    await app();
    const text = new TextDecoder().decode(unzipSync(saved())[SLICER_PROJECT_SETTINGS_PATH]);
    expect(text).toContain(PROFILE.printerSettingsId);
    expect(text).not.toMatch(/SECRETO|10\.0\.0\.2|print_host|layer_height|printable_area/);
    expect(onePlate()).toEqual([]);
  });
});

describe('llaveros.3mf (proyecto real del laminador)', () => {
  interface NodeFs { existsSync(path: string): boolean; readFileSync(path: string): Uint8Array }
  const node = (globalThis as unknown as { process: { getBuiltinModule: (id: string) => NodeFs; env: Record<string, string | undefined> } }).process;
  const fs = node.getBuiltinModule('node:fs');
  const path = `${(node.env.KURA_MODELS_DIR ?? '.eval-tmp/modelos').replace(/[\\/]+$/, '')}/llaveros.3mf`;

  it.skipIf(!fs.existsSync(path))('al importarlo se ofrece su perfil; aceptado, sus dos placas salen con él y cada pieza en la suya', async () => {
    await emptyScene();
    const source = fs.readFileSync(path);
    expect(await store().importModelFiles([{ name: 'llaveros.3mf', read: async () => toBuffer(source) }])).toBe(true);
    const offer = store().importedSlicerProfile!;
    expect(offer.fileName).toBe('llaveros.3mf');
    expect(offer.profile).toMatchObject({ printerSettingsId: 'Elegoo Centauri Carbon 2 0.4 nozzle', bed: { widthMm: 256, depthMm: 256 } });
    expect(Object.keys(offer.profile)).toHaveLength(7);
    expect(storage.data.has(STORAGE_SLICER_PROJECT_KEY)).toBe(false);
    store().convertGroupsToPlates();
    expect(store().plates).toHaveLength(2);
    await app();
    expect(onePlate()).toHaveLength(1);
    expect(saveSlicerProjectSample(offer.profile)).toBe(true);
    await app();
    expect(onePlate()).toEqual([]);
    const seen = seenBySlicer(saved(), { widthMm: 256, depthMm: 256 });
    expect(seen.plates).toBe(2);
    expect(seen.pieces.filter((p) => p.cell < 0)).toEqual([]);
  }, 120_000);
});

describe('muestras para abrir en un laminador', () => {
  it('con varias placas y sin perfil no se escriben; con perfil, o de una placa, sirven', async () => {
    await platesScene(2);
    await app();
    const withoutProfile = saved();
    expect(authorSampleProblem(withoutProfile)).toContain('2 placas');
    expect(() => writeAuthorSample('no-se-crea', 'x.3mf', withoutProfile)).toThrow(/no el perfil/);
    save({ widthMm: 256, depthMm: 256 });
    await app();
    expect(authorSampleProblem(saved())).toBeNull();
    storage.data.clear();
    await platesScene(1);
    await app();
    expect(authorSampleProblem(saved())).toBeNull();
  });
});
