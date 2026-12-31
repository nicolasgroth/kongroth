/**
 * @file src/store/__tests__/importBedNotice.store.test.ts
 * @description Aviso de cama al importar cuando hay placas: cada pieza se mide contra la cama de su placa, tanto si las
 * placas vienen en la escena guardada como si el proyecto ya las tenía, y se avisa una sola vez. Con y sin placas la
 * respuesta es la misma: una pieza girada se mide por sus vértices y un hueco no cuenta. Además, las medidas del aviso
 * nunca se contradicen por redondeo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cubeMeshXml, modelXml, pack3mf, translate } from '../../engine/__tests__/ioFixtures';
import { saveFileSet } from '../../utils/platformBridge';
import { DEFAULT_PRINTER_PROFILES } from '../../types/kura';
import { useKuraStore } from '../useKuraStore';
import { addBox, resetStore, store } from './storeTestUtils';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));

const reset = async () => {
  await resetStore();
  useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', toastHistory: [], customBedDimensions: null, printerProfile: DEFAULT_PRINTER_PROFILES[0] });
};
beforeEach(reset);

const importFile = (name: string, data: ArrayBuffer) => store().importModelFiles([{ name, read: async () => data }]);
/** Avisos, del tipo que sean, que hablan de algo fuera de la cama o que no cabe. */
const bedNotices = () => store().toastHistory.map((n) => n.text).filter((text) => /no cabe|fuera de|se sale|junto a/.test(text));

/** 3MF de la escena de ahora, con sus placas, como lo guarda la app. */
async function sceneFile(): Promise<ArrayBuffer> {
  expect(await store().exportModel({ format: '3mf', scope: 'scene', fileName: 'x' })).toBe(true);
  const bytes = vi.mocked(saveFileSet).mock.calls.at(-1)![0][0].data as Uint8Array;
  return bytes.slice().buffer as ArrayBuffer;
}

/** 3MF de laminador con una caja de `side` mm en cada bandeja, separadas `pitch` mm. */
function traysFile(side: number, pitch: number): ArrayBuffer {
  const plate = (n: number) => `<plate><metadata key="plater_id" value="${n}"/><model_instance><metadata key="object_id" value="${n}"/><metadata key="instance_id" value="0"/></model_instance></plate>`;
  return pack3mf({
    '3D/3dmodel.model': modelXml([1, 2].map((id) => `<object id="${id}" type="model">${cubeMeshXml(side)}</object>`).join(''),
      [1, 2].map((id) => `<item objectid="${id}" transform="${translate(id * pitch, 0, 0)}"/>`).join('')),
    'Metadata/model_settings.config': `<?xml version="1.0"?><config>${plate(1)}${plate(2)}</config>`,
  });
}

describe('escena guardada con placas', () => {
  it('una pieza que no cabe en la cama de su placa avisa una vez, por su nombre', async () => {
    await addBox(20, [0, 0, 0], { name: 'Chica' });
    const second = store().createPlate()!;
    await addBox(300, [second.origin[0], 0, second.origin[1]], { name: 'Viga' });
    const file = await sceneFile();
    await reset();
    await importFile('escena.3mf', file);
    expect(store().plates).toHaveLength(2);
    expect(bedNotices()).toEqual(['Viga se sale de la cama de su placa.']);
  });

  it('cada pieza en la cama propia de su placa: no avisa, aunque la del proyecto sea más chica', async () => {
    await addBox(20, [0, 0, 0], { name: 'Chica' });
    const second = store().createPlate()!;
    store().setPlateBed(second.id, { profileId: 'grande', name: 'Grande', widthMm: 400, depthMm: 400, heightMm: 400 });
    const { origin } = store().plates[1];
    await addBox(300, [origin[0], 0, origin[1]], { name: 'Viga' });
    const file = await sceneFile();
    await reset();
    await importFile('escena.3mf', file);
    expect(store().plates).toHaveLength(2);
    expect(bedNotices()).toEqual([]);
  });
});

describe('proyecto sin piezas que ya tiene placas', () => {
  it('una escena con cada pieza bien puesta en su placa no avisa', async () => {
    await addBox(200, [0, 0, 0], { name: 'A' });
    const { origin } = store().createPlate()!;
    await addBox(200, [origin[0], 0, origin[1]], { name: 'B' });
    const file = await sceneFile();
    useKuraStore.setState({ objects: [], selectedIds: [], toastHistory: [] });
    expect(store().plates).toHaveLength(2);
    await importFile('escena.3mf', file);
    expect(store().objects.map((o) => store().plates.findIndex((p) => p.id === o.plateRef))).toEqual([0, 1]);
    expect(bedNotices()).toEqual([]);
  });

  it('un modelo de una pieza más grande que la cama de su placa avisa una vez', async () => {
    store().createPlate();
    useKuraStore.setState({ toastHistory: [] });
    await importFile('viga.3mf', pack3mf({ '3D/3dmodel.model': modelXml(`<object id="1" name="Viga" type="model">${cubeMeshXml(300)}</object>`, '<item objectid="1"/>') }));
    expect(bedNotices()).toEqual(['Viga se sale de la cama de su placa.']);
  });
});

describe('medidas del aviso', () => {
  it('por unas décimas, no dice que 256 no cabe en 256', async () => {
    await importFile('placas.3mf', traysFile(125.65, 300));
    const [text, ...more] = bedNotices();
    expect(more).toEqual([]);
    const [, w, bed] = /miden ([\d.,]+) × [\d.,]+ mm y no caben en la cama \(([\d.,]+) ×/.exec(text)!;
    expect(w).not.toBe(bed);
  });
});

describe.each([['sin placas', false], ['con placas', true]])('la misma respuesta %s', (_, withPlates) => {
  /** Importa el archivo en un proyecto sin piezas, con o sin placas de la misma cama. */
  async function importAlone(file: ArrayBuffer): Promise<string[]> {
    await reset();
    if (withPlates) store().createPlate();
    useKuraStore.setState({ toastHistory: [] });
    await importFile('escena.3mf', file);
    expect(store().plates.length > 0).toBe(withPlates);
    return bedNotices();
  }
  const reimport = async () => importAlone(await sceneFile());
  const expected = (withoutPlates: string, plated: string) => [withPlates ? plated : withoutPlates];
  const turn45 = (id: string) => store().setObjectTransform(id, { rotation: [0, Math.PI / 4, 0] });

  it('un disco de 200 mm girado 45° cabe en la cama de 256 y no avisa', async () => {
    const disc = (await store().createPrimitive('cylinder', { radius: 100, height: 10, segments: 128 }, { name: 'Disco' }))!;
    turn45(disc.id);
    expect(await reimport()).toEqual([]);
    expect(store().objects[0].rotation[1]).toBeCloseTo(Math.PI / 4);
  });

  it('un cubo de 200 mm girado 45° no cabe y avisa con sus medidas reales', async () => {
    turn45((await addBox(200, [0, 0, 0], { name: 'Cubo' })).id);
    expect(await reimport()).toEqual(expected(
      'Lo importado mide 282,84 × 282,84 mm y no cabe en la cama (256 × 256 mm).', 'Cubo se sale de la cama de su placa.'));
  });

  it('un hueco solo, más grande que la cama, no avisa', async () => {
    const file = pack3mf({
      '3D/3dmodel.model': modelXml(`<object id="1" type="model">${cubeMeshXml(300)}</object><object id="2" type="model"><components><component objectid="1"/></components></object>`, '<item objectid="2"/>'),
      'Metadata/model_settings.config': '<?xml version="1.0"?><config><object id="2"><part id="1" subtype="negative_part"/></object></config>',
    });
    expect(await importAlone(file)).toEqual([]);
    expect(store().objects.map((o) => o.role)).toEqual(['negative']);
  });

  it('un hueco más grande que la cama no agranda la pieza que lo acompaña', async () => {
    await addBox(50, [0, 0, 0], { name: 'Pieza' });
    await addBox(300, [0, 0, 0], { role: 'negative', name: 'Hueco' });
    expect(await reimport()).toEqual([]);
  });

  it('si la pieza tampoco cabe, avisa con la medida de la pieza y no la del hueco', async () => {
    await addBox(280, [0, 0, 0], { name: 'Viga' });
    await addBox(300, [0, 0, 0], { role: 'negative', name: 'Hueco' });
    expect(await reimport()).toEqual(expected(
      'Lo importado mide 280 × 280 mm y no cabe en la cama (256 × 256 mm).', 'Viga se sale de la cama de su placa.'));
  });
});
