/**
 * @file src/store/__tests__/importTraysPlates.store.test.ts
 * @description Importar un 3MF de varias bandejas en un proyecto con placas: cada bandeja queda entera en una sola placa,
 * dentro de su cama y sin separar sus piezas; la que no cabe se avisa por su nombre. Sin placas, con posiciones originales
 * o si el conjunto ya cabía, el resultado es el de siempre. Los dos archivos reales se saltan si no existen
 * (`KURA_MODELS_DIR` apunta a la carpeta desde un worktree).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { cubeMeshXml, modelXml, pack3mf, translate } from '../../engine/__tests__/ioFixtures';
import { exactWorldBounds } from '../../core/scene/meshBox';
import { DEFAULT_PRINTER_PROFILES, type SceneObject } from '../../types/kura';
import { printPosedObjects } from '../sceneLayout';
import { useKuraStore } from '../useKuraStore';
import { addBox, resetStore, store } from './storeTestUtils';

interface NodeFs { existsSync(path: string): boolean; readFileSync(path: string): Uint8Array }
const proc = (globalThis as unknown as { process: { getBuiltinModule: (id: string) => NodeFs; env: Record<string, string | undefined> } }).process;
const fs = proc.getBuiltinModule('node:fs');
const MODELS = (proc.env.KURA_MODELS_DIR ?? '.eval-tmp/modelos').replace(/[\\/]+$/, '');

const plateXml = (id: number, objects: number[]) => `<plate><metadata key="plater_id" value="${id}"/>${objects.map((o) => `<model_instance><metadata key="object_id" value="${o}"/><metadata key="instance_id" value="0"/></model_instance>`).join('')}</plate>`;
/** `trays` bandejas de cuatro cubos en las esquinas de un cuadrado de `side` mm, separadas como en el laminador. */
function traysFile(trays: number, side: number) {
  const objects: string[] = [], items: string[] = [], plates: string[] = [];
  for (let t = 0; t < trays; t++) {
    const mine = [0, 1, 2, 3].map((i) => {
      const id = t * 4 + i + 1;
      objects.push(`<object id="${id}" name="T${t + 1}-${i}">${cubeMeshXml(20)}</object>`);
      items.push(`<item objectid="${id}" transform="${translate(20 + t * 307 + (i % 2) * (side - 20), 20 + Math.floor(i / 2) * (side - 20), 0)}"/>`);
      return id;
    });
    plates.push(plateXml(t + 1, mine));
  }
  return pack3mf({ '3D/3dmodel.model': modelXml(objects.join(''), items.join('')), 'Metadata/model_settings.config': `<?xml version="1.0"?><config>${plates.join('')}</config>` });
}
const importTrays = (trays: number, side: number, options = {}) => store().importModelFiles([{ name: 'b.3mf', read: async () => traysFile(trays, side) }], options);

const tray = (t: number, objects: SceneObject[] = store().objects) => objects.filter((o) => o.name.startsWith(`T${t}-`));
const platesOf = (objects: SceneObject[]) => [...new Set(objects.map((o) => store().plates.findIndex((p) => p.id === o.plateRef) + 1))];
/** Piezas fuera de la cama (la de su placa) en su pose de impresión. */
const outside = (objects: SceneObject[]) => objects.filter((o) => {
  const plate = store().plates.find((p) => p.id === o.plateRef);
  const { bedWidthMm: widthMm, bedDepthMm: depthMm } = store().printerProfile;
  const [x, z] = plate?.origin ?? [0, 0];
  const b = exactWorldBounds(o);
  return b.minX < x - widthMm / 2 - 0.05 || b.maxX > x + widthMm / 2 + 0.05 || b.minZ < z - depthMm / 2 - 0.05 || b.maxZ > z + depthMm / 2 + 0.05;
});
/** Posiciones relativas a la primera pieza: iguales si la bandeja se movió entera. */
const shape = (objects: SceneObject[]) => objects.map((o) => o.position.map((v, k) => Math.round((v - objects[0].position[k]) * 1000) / 1000));
const notices = () => store().toastHistory.map((t) => t.text);

beforeEach(async () => {
  await resetStore();
  useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', toastHistory: [], customBedDimensions: null, printerProfile: DEFAULT_PRINTER_PROFILES[0] });
});

describe('bandejas de un 3MF en un proyecto con placas', () => {
  it.each([1, 2])('con la placa %i activa, cada bandeja va entera a una placa y ninguna pieza queda fuera', async (active) => {
    store().createPlate();
    store().setActivePlate(store().plates[active - 1].id);
    const steps = store().past.length;
    expect(await importTrays(2, 200)).toBe(true);

    expect(platesOf(tray(1))).toEqual([active]);
    expect(platesOf(tray(2))).toEqual([3 - active]);
    expect(outside(store().objects)).toEqual([]);
    expect(shape(tray(1))).toEqual(shape(tray(2)));
    expect(store().past.length).toBe(steps + 1);
    expect(notices().some((t) => /[Nn]o caben? en/.test(t))).toBe(false);
  });

  it('la bandeja que no cabe en ninguna placa se avisa por su nombre, entera y sin pisar otra cama', async () => {
    store().createPlate();
    store().setActivePlate(store().plates[0].id);
    await importTrays(3, 200);
    expect([platesOf(tray(1)), platesOf(tray(2)), platesOf(tray(3))]).toEqual([[1], [2], [1]]);
    expect(outside(store().objects).map((o) => o.name)).toEqual(tray(3).map((o) => o.name));
    const beds = store().plates.map((p) => p.origin[0] + store().printerProfile.bedWidthMm / 2);
    for (const o of tray(3)) expect(exactWorldBounds(o).minX).toBeGreaterThan(Math.max(...beds));
    expect(notices().filter((t) => t.includes('No caben en las placas del proyecto: Placa 3.'))).toHaveLength(1);
  });

  it('usa el espacio libre junto a lo que ya había, y no toca una placa bloqueada', async () => {
    const own = await addBox(40, [0, 0, 0], { name: 'Propia' });
    store().createPlate();
    store().createPlate();
    useKuraStore.setState({ plates: store().plates.map((p, i) => (i === 1 ? { ...p, locked: true } : p)), activePlateId: store().plates[0].id });
    await importTrays(2, 200);
    expect([platesOf(tray(1)), platesOf(tray(2))]).toEqual([[3], [1]]);
    expect(store().objects.find((o) => o.id === own.id)!.position).toEqual(own.position);
    expect(outside(store().objects)).toEqual(tray(2));
  });

  it('si el conjunto ya cabía en la placa, queda donde siempre', async () => {
    await importTrays(2, 60);
    const before = store().objects.map((o) => o.position);
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [], printerProfile: { ...DEFAULT_PRINTER_PROFILES[0], bedWidthMm: 600, bedDepthMm: 600 } });
    store().createPlate();
    store().setActivePlate(store().plates[0].id);
    await importTrays(2, 60);
    expect(store().objects.map((o) => o.position)).toEqual(before);
    expect(platesOf(store().objects)).toEqual([1]);
  });

  it('con «posición original» no se mueve nada', async () => {
    await importTrays(2, 200, { placement: 'original' });
    const before = store().objects.map((o) => o.position);
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [] });
    store().createPlate();
    await importTrays(2, 200, { placement: 'original' });
    expect(store().objects.map((o) => o.position)).toEqual(before);
  });

  it('en Armado las piezas quedan juntas y lo que se reparte es su pose de impresión', async () => {
    await addBox(20, [-115, 0, -115], { name: 'Propia' });
    store().createPlate();
    store().setActivePlate(store().plates[1].id);
    store().setLayout('assembly');
    await importTrays(2, 200);
    expect(tray(2)[0].position[0] - tray(1)[0].position[0]).toBeGreaterThan(0);
    const posed = printPosedObjects(store());
    expect([platesOf(tray(1, posed)), platesOf(tray(2, posed))]).toEqual([[2], [1]]);
    expect(outside(posed)).toEqual([]);
    expect(shape(tray(1, posed))).toEqual(shape(tray(1)));
  });
});

describe.skipIf(!fs.existsSync(`${MODELS}/llaveros.3mf`) || !fs.existsSync(`${MODELS}/NeroBlackClover_SeparatePlate.3mf`))('archivos reales', () => {
  const importReal = async (name: string, active: number, plates: number) => {
    for (let i = 1; i < plates; i++) store().createPlate();
    store().setActivePlate(store().plates[active - 1].id);
    const buf = fs.readFileSync(`${MODELS}/${name}`);
    expect(await store().importModelFiles([{ name, read: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer }])).toBe(true);
    return store().groups.filter((g) => !g.parentId).map((g) => platesOf(store().objects.filter((o) => o.groupRef === g.id)));
  };

  it('llaveros con la placa 1 activa: dos bandejas, dos placas y las 95 piezas dentro', async () => {
    expect(await importReal('llaveros.3mf', 1, 2)).toEqual([[1], [2]]);
    expect(store().objects).toHaveLength(95);
    expect(outside(store().objects)).toEqual([]);
  });

  it('Nero con la placa 2 activa: con tres placas caben sus tres bandejas', async () => {
    expect(await importReal('NeroBlackClover_SeparatePlate.3mf', 2, 3)).toEqual([[2], [1], [3]]);
    expect(outside(store().objects)).toEqual([]);
  });
});
