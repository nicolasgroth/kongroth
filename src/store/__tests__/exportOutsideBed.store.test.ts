/**
 * @file src/store/__tests__/exportOutsideBed.store.test.ts
 * @description Lo que se exporta a 3MF queda dentro de su cama, o se avisa (lote 5 de correcciones): una bandeja que la
 * importación dejó corrida sale centrada también como selección o sola en la escena, con modelos reales; el aviso
 * `EXPORT_OUTSIDE_BED` nombra las piezas en la app y en el comando `export_3mf`; y `plateCount` cuenta las placas del
 * archivo. Los modelos reales no están en el repositorio: sin ellos, esas pruebas se omiten.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { unzipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exactWorldBounds } from '../../core/scene/meshBox';
import { TRAY_GROUPS, twoTrays } from '../../engine/__tests__/trayScenes';
import { trayBoxes, withoutKuraScene, type TrayBox } from '../../engine/__tests__/trayMeasure';
import { DEFAULT_PRINTER_PROFILES, type KuraCommandRequest, type SceneObject } from '../../types/kura';
import { saveFileSet } from '../../utils/platformBridge';
import { useKuraStore } from '../useKuraStore';
import { expectSameScene, sceneSnapshot } from './sceneSnapshot';
import { addBox, resetStore, store } from './storeTestUtils';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));

interface NodeFs {
  existsSync(path: string): boolean;
  readFileSync(path: string): Uint8Array;
}
const node = (globalThis as unknown as { process: { getBuiltinModule: (id: string) => NodeFs; env: Record<string, string | undefined> } }).process;
const fs = node.getBuiltinModule('node:fs');
const MODELS = (node.env.KURA_MODELS_DIR ?? 'G:/proyectos/kura3d/.eval-tmp/modelos').replace(/[\\/]+$/, '');
const BED = { widthMm: 256, depthMm: 256 };
const CODE = 'EXPORT_OUTSIDE_BED';

const saved = () => vi.mocked(saveFileSet).mock.calls.at(-1)![0][0].data as Uint8Array;
const toBuffer = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const inside = ([x0, x1, y0, y1]: TrayBox) => x0 >= -1e-3 && y0 >= -1e-3 && x1 <= BED.widthMm + 1e-3 && y1 <= BED.depthMm + 1e-3;

/** El 3MF por el comando con bytes (como lo pide MCP con la app conectada): bytes, placas y avisos. */
async function command(params: Record<string, unknown> = {}) {
  const request = { id: 'exp', command: 'export_3mf' as KuraCommandRequest['command'], params: { returnBytes: true, ...params } };
  const res = await store().executeCommand(request, 'mcp') as {
    ok: boolean; error?: string; result?: Record<string, unknown>; warnings?: Array<{ code: string; params: Record<string, unknown> }>;
  };
  expect(res.ok, res.error).toBe(true);
  return {
    bytes: Uint8Array.from(atob(String(res.result!.bytesBase64)), (c) => c.charCodeAt(0)),
    plateCount: res.result!.plateCount,
    outside: (res.warnings ?? []).filter((w) => w.code === CODE).map((w) => w.params),
  };
}
const exportApp = async (scope: 'scene' | 'selection', extra = {}) => {
  useKuraStore.setState({ toasts: [], toastHistory: [] });
  expect(await store().exportModel({ format: '3mf', scope, fileName: 'x', ...extra })).toBe(true);
  return { bytes: saved(), warned: store().toastHistory.filter((x) => /fuera de su cama/.test(x.text)).map((x) => x.text) };
};
const select = (objects: SceneObject[]) => useKuraStore.setState({ selectedIds: objects.map((o) => o.id) });

beforeEach(async () => {
  await resetStore();
  useKuraStore.setState({
    plates: [], activePlateId: null, groups: [], layout: 'print', toastHistory: [], customBedDimensions: null,
    printerProfile: DEFAULT_PRINTER_PROFILES[0],
  });
  vi.mocked(saveFileSet).mockClear();
});

describe.each([['llaveros.3mf', 2], ['NeroBlackClover_SeparatePlate.3mf', 3]] as const)('bandejas de %s', (file, count) => {
  const path = `${MODELS}/${file}`;

  it.skipIf(!fs.existsSync(path))('cada una, como selección o sola en la escena, queda en su lugar de la cama', async () => {
    const source = fs.readFileSync(path);
    expect(await store().importModelFiles([{ name: file, read: async () => toBuffer(source) }])).toBe(true);
    const whole = await exportApp('scene');
    const boxes = trayBoxes(withoutKuraScene(whole.bytes), BED);
    expect(boxes).toHaveLength(count);
    expect(whole.warned).toEqual([]);
    expect((await command()).plateCount).toBe(count);

    const { groups, objects } = store();
    for (const [i, group] of groups.entries()) {
      const mine = objects.filter((o) => o.groupRef === group.id);
      select(mine);
      const app = await exportApp('selection');
      const [box] = trayBoxes(app.bytes, BED);
      expect(inside(box), `${group.name}: ${box.join(' ')}`).toBe(true);
      box.forEach((v, k) => expect(Math.abs(v - boxes[i][k])).toBeLessThan(0.01));
      expect(app.warned).toEqual([]);
      const bus = await command({ onlySelected: true });
      expect(bus.bytes).toEqual(app.bytes);
      expect(bus).toMatchObject({ plateCount: 1, outside: [] });
    }

    // Se borran las demás bandejas: queda una sola, corrida.
    const last = groups[groups.length - 1];
    useKuraStore.setState({ groups: [last], objects: objects.filter((o) => o.groupRef === last.id), selectedIds: [] });
    const before = sceneSnapshot();
    const alone = await exportApp('scene');
    expect(inside(trayBoxes(withoutKuraScene(alone.bytes), BED)[0])).toBe(true);
    expect(alone.warned).toEqual([]);
    useKuraStore.setState({ objects: [], groups: [], selectedIds: [] });
    expect(await store().importModelFiles([{ name: 'x.3mf', read: async () => toBuffer(alone.bytes) }])).toBe(true);
    expectSameScene(sceneSnapshot(), before, 1e-3);
  }, 240_000);
});

describe.each(['sin placas', 'con dos placas reales', 'con una placa real fuera del origen'])('bandejas armadas, %s', (mode) => {
  /** Dos bandejas de `trayScenes` (cama de 256), corridas como las deja importar sobre la placa activa. */
  function scene() {
    let origin: readonly [number, number] = [0, 0];
    let plateRef: string | undefined;
    if (mode !== 'sin placas') {
      const p2 = store().createPlate()!;
      if (mode === 'con una placa real fuera del origen') {
        useKuraStore.setState({ plates: [{ ...p2, origin: [400, 60] }], activePlateId: p2.id });
        origin = [400, 60];
      }
      plateRef = store().plates[0].id;
    }
    const objects = twoTrays().map((o) => ({
      ...o, plateRef, position: [o.position[0] + origin[0] + 60, o.position[1], o.position[2] + origin[1]] as [number, number, number],
    }));
    useKuraStore.setState({ groups: [...TRAY_GROUPS], objects, selectedIds: [] });
    return objects;
  }

  it('la selección de cada bandeja y la que queda sola salen dentro de la cama y sin aviso; reabrir las deja en su lugar', async () => {
    const objects = scene();
    for (const name of ['B1', 'B2']) {
      select(objects.filter((o) => o.name.startsWith(name)));
      const app = await exportApp('selection');
      expect(inside(trayBoxes(app.bytes, BED)[0]), name).toBe(true);
      expect(app.warned).toEqual([]);
      expect((await command({ onlySelected: true })).bytes).toEqual(app.bytes);
    }
    const last = objects.filter((o) => o.name.startsWith('B2')).map((o) => ({ ...o, position: [o.position[0] + 60, o.position[1], o.position[2]] as [number, number, number] }));
    useKuraStore.setState({ objects: last, selectedIds: [] });
    const alone = await exportApp('scene');
    expect(inside(trayBoxes(withoutKuraScene(alone.bytes), BED)[0])).toBe(true);
    expect(alone.warned).toEqual([]);
    const where = () => store().objects.map((o) => [o.name, ...o.position.map((v) => Math.round(v * 1e3))]).sort();
    const before = where();
    useKuraStore.setState({ objects: [], groups: [], plates: [], activePlateId: null });
    expect(await store().importModelFiles([{ name: 'x.3mf', read: async () => toBuffer(alone.bytes) }])).toBe(true);
    expect(where()).toEqual(before);
  });
});

describe('aviso de piezas fuera de su cama', () => {
  it('un objeto suelto lejos: lo nombran la app y el comando, y el archivo sale igual', async () => {
    await addBox(20, [0, 0, 0], { name: 'Dentro' });
    const far = await addBox(20, [300, 0, 0], { name: 'Lejos' });
    const app = await exportApp('scene');
    expect(app.warned).toEqual(['Lejos queda fuera de su cama en el 3MF, que se exporta igual. Muévela dentro o elige una cama más grande y vuelve a exportar.']);
    const bus = await command();
    expect(bus.bytes).toEqual(app.bytes);
    expect(bus.outside).toEqual([{ count: 1, names: 'Lejos', ids: far.id }]);
    // Solo la que está dentro: sin aviso. Y al exportar así, el de la vez anterior se retira de pantalla.
    select(store().objects.filter((o) => o.name === 'Dentro'));
    expect((await exportApp('selection')).warned).toEqual([]);
  });

  it('cama chica, con el borde justo dentro y con giro', async () => {
    const o = await addBox(20, [90, 0, 0], { name: 'Pieza' });
    useKuraStore.setState({ customBedDimensions: { width: 200, depth: 200, height: 200 } });
    expect((await command()).outside).toEqual([]);
    useKuraStore.setState({ objects: store().objects.map((x) => ({ ...x, rotation: [0, Math.PI / 4, 0] as [number, number, number] })) });
    expect(exactWorldBounds(store().objects[0]).maxX).toBeGreaterThan(104);
    expect((await command()).outside).toEqual([{ count: 1, names: 'Pieza', ids: o.id }]);
  });

  it('con placas: la pieza asignada a otra bandeja, en un archivo o uno por placa', async () => {
    const a = await addBox(20, [0, 0, 0], { name: 'A' });
    const p2 = store().createPlate()!;
    await addBox(20, [p2.origin[0], 0, 0], { name: 'B' });
    expect((await command()).outside).toEqual([]);
    useKuraStore.setState({ objects: store().objects.map((o) => (o.id === a.id ? { ...o, plateRef: p2.id } : o)) });
    expect((await command()).outside).toEqual([{ count: 1, names: 'A', ids: a.id }]);
    await addBox(20, [0, 0, 0], { name: 'C' });
    useKuraStore.setState({ objects: store().objects.map((o) => (o.name === 'C' ? { ...o, plateRef: store().plates[0].id } : o)) });
    const zip = await exportApp('scene', { plateMode: 'perPlate' });
    expect(Object.keys(unzipSync(zip.bytes))).toHaveLength(2);
    expect(zip.warned).toHaveLength(1);
    expect(zip.warned[0]).toMatch(/^A queda/);
  });

  it('la cama propia de una placa, si es más chica que la del proyecto', async () => {
    const o = await addBox(20, [100, 0, 0], { name: 'A' });
    store().createPlate();
    expect((await command()).outside).toEqual([]);
    store().setPlateBed(store().plates[0].id, { name: 'Mini', widthMm: 180, depthMm: 180, heightMm: 180 });
    expect((await command()).outside).toEqual([{ count: 1, names: 'A', ids: o.id }]);
  });

  it('una placa con cama más grande que la del proyecto: en el archivo único cuenta la del proyecto; en el suyo, la propia', async () => {
    await addBox(20, [150, 0, 0], { name: 'A' });
    const p2 = store().createPlate()!;
    await addBox(20, [p2.origin[0], 0, 0], { name: 'B' });
    const [first] = store().plates;
    useKuraStore.setState({ objects: store().objects.map((o) => (o.name === 'A' ? { ...o, plateRef: first.id } : o)) });
    store().setPlateBed(first.id, { name: 'Grande', widthMm: 350, depthMm: 350, heightMm: 350 });
    // Cambiar la cama puede correr la placa: la pieza se deja a 150 mm de su centro.
    const x = store().plates[0].origin[0] + 150;
    useKuraStore.setState({ objects: store().objects.map((o) => (o.name === 'A' ? { ...o, position: [x, o.position[1], store().plates[0].origin[1]] as [number, number, number] } : o)) });
    expect((await exportApp('scene')).warned).toHaveLength(1);
    expect((await exportApp('scene', { plateMode: 'perPlate' })).warned).toEqual([]);
  });

  it('en «Estudio 3D Libre» no hay cama que medir', async () => {
    await addBox(20, [900, 0, 0], { name: 'Lejos' });
    expect((await command()).outside).toHaveLength(1);
    useKuraStore.setState({ printerProfile: DEFAULT_PRINTER_PROFILES.find((p) => !p.showPrintVolume)! });
    expect((await command()).outside).toEqual([]);
    expect((await exportApp('scene')).warned).toEqual([]);
  });

  it('en pantalla los nombres van resumidos, y el texto existe en los 6 idiomas', async () => {
    for (let i = 0; i < 4; i++) await addBox(10, [300 + i * 20, 0, 0], { name: `Pieza ${i + 1}` });
    expect((await exportApp('scene')).warned[0]).toMatch(/^Pieza 1 \+3 quedan fuera/);
    const texts = new Set<string>();
    for (const code of ['es', 'en', 'de', 'fr', 'hi', 'zh'] as const) {
      useKuraStore.setState({ language: code, toastHistory: [] });
      await store().exportModel({ format: '3mf', scope: 'scene', fileName: 'x' });
      const text = store().toastHistory.map((x) => x.text).find((x) => x.includes('Pieza 1 +3'))!;
      expect(text).not.toMatch(/[{}]|EXPORT_/);
      texts.add(text);
    }
    expect(texts.size).toBe(6);
  });
});
