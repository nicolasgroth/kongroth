/**
 * @file src/store/__tests__/slicerPlateBed.store.test.ts
 * @description 3MF con varias placas para el laminador. Con perfil, el paquete lleva la lista de placas, el perfil y cada
 * pieza en la celda de su placa según la cama del perfil, mida lo que mida la de Kurra Studio. Sin perfil, con camas
 * iguales o con un perfil guardado antes de leer la cama, el archivo sale byte a byte como en la versión 0.6.9 (huellas
 * tomadas de `main` en `fa969500`). Kurra Studio reabre cada archivo con sus placas, nombres, colores y posiciones.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractSlicerProjectSample } from '../../engine/io/slicerProjectSample';
import { TRAY_GROUPS, twoTrays } from '../../engine/__tests__/trayScenes';
import { saveFileSet } from '../../utils/platformBridge';
import { saveSlicerProjectSample } from '../slicerProjectPreference';
import { useKuraStore } from '../useKuraStore';
import { expectSameScene, sceneSnapshot } from './sceneSnapshot';
import { emptyScene, memoryStorage, PIECES, platesScene, PROFILE, rectangle, slicerProjectFile } from './slicerPlateScene';
import { seenBySlicer } from '../../test/slicerView';
import { store } from './storeTestUtils';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));

const BED = { widthMm: 256, depthMm: 256 };
const toBuffer = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const sha = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', toBuffer(b)))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 24);

/** Carga el perfil de un proyecto de laminador con esa cama, como el botón del diálogo. */
function loadProfile(bedMm: number) {
  const read = extractSlicerProjectSample(slicerProjectFile(rectangle(bedMm)));
  if (!read.ok) throw new Error(read.reason);
  expect(saveSlicerProjectSample(read.sample)).toBe(true);
}
async function exported(scope: 'scene' | 'selection' = 'scene') {
  if (scope === 'selection') useKuraStore.setState({ selectedIds: store().objects.map((o) => o.id) });
  expect(await store().exportModel({ format: '3mf', scope, fileName: 'x' })).toBe(true);
  return vi.mocked(saveFileSet).mock.calls.at(-1)![0][0].data as Uint8Array;
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.mocked(saveFileSet).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('con perfil del laminador', () => {
  it.each([[1, -1], [2, -1], [3, 1], [5, 2], [10, 9]])('%i placas (vacía: %i): lista, perfil y cada pieza en la celda de su placa', async (count, empty) => {
    loadProfile(256);
    await platesScene(count, { empty });
    const bytes = await exported();
    expect(Object.keys(unzipSync(bytes))).toContain('Metadata/project_settings.config');
    const seen = seenBySlicer(bytes, BED);
    expect(seen.plates).toBe(count);
    expect(seen.pieces).toHaveLength((empty < 0 ? count : count - 1) * PIECES.length);
    for (const p of seen.pieces) {
      expect(p.listed, p.name).toBe(Number(/^Placa (\d+)/.exec(p.name)![1]) - 1);
      expect(p.cell, p.name).toBe(p.listed);
    }
  });

  describe.each([180, 220, 256, 300])('cama de Kurra Studio de %i mm y perfil de 256', (bedMm) => {
    it.each([1, 2, 5, 10])('%i placas: cada pieza en su placa, a la misma distancia del centro, y se reabre igual', async (count) => {
      loadProfile(256);
      await platesScene(count, { bedMm });
      const before = sceneSnapshot();
      const placed = store().objects.map((o) => [o.name, o.plateRef]);
      const scene = await exported();
      for (const bytes of [scene, await exported('selection')]) {
        for (const p of seenBySlicer(bytes, BED).pieces) {
          const [x, z] = PIECES[Number(p.name.at(-1)) - 1].at;
          expect(p.cell, p.name).toBe(p.listed);
          expect(Math.abs(p.center[0] - x), p.name).toBeLessThan(0.01);
          expect(Math.abs(p.center[1] + z), p.name).toBeLessThan(0.01);
        }
      }
      await emptyScene(bedMm);
      expect(await store().importModelFiles([{ name: 'x.3mf', size: scene.byteLength, read: async () => toBuffer(scene) }])).toBe(true);
      expect(store().plates.map((p) => p.name)).toEqual(Array.from({ length: count }, (_, i) => `Placa ${i + 1}`));
      const nameOf = new Map(store().plates.map((p) => [p.id, p.name]));
      expect(store().objects.map((o) => [o.name, nameOf.get(o.plateRef!)])).toEqual(placed.map(([name, ref]) => [name, `Placa ${ref!.slice(1)}`]));
      expectSameScene(sceneSnapshot(), before, 0.01);
    });
  });
});

describe('byte a byte como en la 0.6.9', () => {
  /** Dos bandejas de grupos raíz sin placas reales. */
  async function traysScene() {
    await emptyScene(220);
    useKuraStore.setState({ groups: [...TRAY_GROUPS], objects: twoTrays(), selectedIds: [] });
  }
  const oldProfile = () => expect(saveSlicerProjectSample(PROFILE)).toBe(true);
  const GOLDEN: ReadonlyArray<[name: string, arrange: () => Promise<unknown> | unknown, scope: 'scene' | 'selection', hash: string]> = [
    ['sin perfil, 2 placas, cama de 256', () => platesScene(2), 'scene', '8fecf407ebf67bf60389d5be'],
    ['sin perfil, 5 placas con una vacía, cama de 180', () => platesScene(5, { bedMm: 180, empty: 2 }), 'scene', 'd277ac2e5316837502cf5029'],
    ['sin perfil, selección de 3 placas, cama de 300', () => platesScene(3, { bedMm: 300 }), 'selection', '53acdd15bf00ddc39ea64d56'],
    ['sin perfil, 1 placa', () => platesScene(1), 'scene', 'ecdd13f47591ba22ad0fa516'],
    ['sin perfil, bandejas de grupos', traysScene, 'scene', 'ced06ff3c1a26d85a4a81a94'],
    ['perfil y Kurra Studio de 256, 3 placas', () => { loadProfile(256); return platesScene(3); }, 'scene', '791a3f822f7d64800c981d6d'],
    ['perfil y Kurra Studio de 220, selección de 2 placas', () => { loadProfile(220); return platesScene(2, { bedMm: 220 }); }, 'selection', '49bdc2bd84a4b6d0e853d1bd'],
    ['perfil guardado antes de leer la cama, Kurra Studio de 180, 5 placas', () => { oldProfile(); return platesScene(5, { bedMm: 180 }); }, 'scene', 'b74d793cc19f64c7f41baf47'],
  ];
  it.each(GOLDEN)('%s', async (_name, arrange, scope, hash) => {
    await arrange();
    expect(await sha(await exported(scope))).toBe(hash);
  });
});
