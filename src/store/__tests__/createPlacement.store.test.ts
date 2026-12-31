/**
 * @file src/store/__tests__/createPlacement.store.test.ts
 * @description Una pieza creada por comando o por MCP sin posición queda donde la pone el panel, con el mismo aviso si no
 * cabe: escena vacía, ocupada, llena, con piezas giradas, escaladas, altas, fuera del origen y en la segunda placa. La
 * primera pieza importada queda centrada aunque sea más grande que la cama; la segunda va junto a ella y avisa.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { overlapXZ } from '../../core/scene/footprints';
import { footprintOf } from '../../core/scene/freeSpot';
import { t } from '../../i18n';
import { rotationFromUser, scaleFromUser } from '../../core/scene/userAxesContract';
import type { SceneObject, Vec3 } from '../../types/kura';
import { modelXml, pack3mf, translate } from '../../engine/__tests__/ioFixtures';
import { exportSceneTo3MF } from '../../engine/ioFormats';
import { useKuraStore } from '../useKuraStore';
import { resetStore, store } from './storeTestUtils';

const LIMIT = 30_000;
const NOTICE = t('es', 'toast.placedOutsideBed');

interface Headless {
  createPrimitive(input: Record<string, unknown>): Promise<{ id: string }>;
  getObject(id: string): SceneObject;
  takeWarnings(): Array<{ code: string }>;
}
const HEADLESS_PATH = ['..', '..', '..', 'mcp-server', 'src', 'headlessEngine'].join('/');
const newHeadless = async (): Promise<Headless> => new ((await import(/* @vite-ignore */ HEADLESS_PATH)) as { KuraHeadlessEngine: new () => Headless }).KuraHeadlessEngine();

type Size = [width: number, depth: number, height: number];
interface Put { size: Size; at: Vec3; turn?: number; scale?: Vec3 }
const BASE = { type: 'box', placement: 'origin' };

const run = (params: Record<string, unknown>) => store().executeCommand({ id: 'c', command: 'create_primitive', params }, 'mcp');
/** Puestas a mano, en ejes del usuario (Z = altura). */
const putAll = async (puts: readonly Put[]) => {
  for (const { size: [width, depth, height], at, turn = 0, scale = [1, 1, 1] } of puts) await run({ ...BASE, width, depth, height, position: at, rotation: [0, 0, turn], scale });
};
const reset = async () => {
  await resetStore();
  useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', importPlacementMode: 'bed', toasts: [], toastHistory: [], language: 'es' });
};
const noticed = () => store().toastHistory.filter((n) => n.text === NOTICE).length;
const round = (v: Vec3) => v.map((n) => Math.round(n * 1000) / 1000);
const last = () => store().objects.at(-1)!;
const box = (o: SceneObject) => footprintOf(o.mesh, o.position, o.rotation, o.scale)!;

const FULL: Put[] = [-85, 0, 85].flatMap((x) => [-85, 0, 85].map((y): Put => ({ size: [80, 80, 10], at: [x, y, 0] })));
const SCENES: Array<[name: string, puts: Put[]]> = [
  ['vacía', []],
  ['con una pieza al centro', [{ size: [40, 40, 40], at: [0, 0, 0] }]],
  ['llena', FULL],
  ['con piezas giradas, escaladas, altas y fuera del origen', [
    { size: [60, 20, 10], at: [0, 0, 0], turn: 37 },
    { size: [20, 20, 120], at: [-70, 40, 0], scale: [1.5, 0.5, 1] },
    { size: [15, 90, 200], at: [80, -20, 0], turn: 12, scale: [1, 1, 0.8] },
  ]],
];
const PIECES: Array<[name: string, size: Size, rotation?: Vec3, scale?: Vec3]> = [
  ['chica', [30, 30, 30]],
  ['más alta que ancha y girada', [20, 45, 160], [0, 0, 30]],
  ['escalada', [20, 20, 20], [0, 0, 0], [3, 0.5, 1]],
  ['más grande que la cama', [400, 40, 20]],
];

beforeEach(reset);

describe('crear sin posición: panel, comando y MCP dejan la pieza en el mismo lugar', () => {
  for (const [scene, puts] of SCENES) {
    it.each(PIECES)(`escena ${scene}, pieza %s`, async (_name, [width, depth, height], rotation = [0, 0, 0], scale = [1, 1, 1]) => {
      const params = { width, depth, height };
      const pose = { rotation, scale };

      await putAll(puts);
      const command = await run({ type: 'box', ...params, ...pose });
      const byCommand = { at: round(last().position), notices: noticed() };
      // Apoyada en la cama y sin pisar a nadie.
      expect(Math.min(...last().mesh.positions.filter((_, i) => i % 3 === 1)) * last().scale[1] + last().position[1]).toBeCloseTo(0, 5);
      const own = box(last());
      expect(store().objects.slice(0, -1).filter((o) => overlapXZ(own, box(o)))).toEqual([]);

      await reset();
      await putAll(puts);
      await store().createPrimitive('box', params, { placement: 'free', rotation: rotationFromUser(rotation), scale: scaleFromUser(scale) });
      expect(byCommand).toEqual({ at: round(last().position), notices: noticed() });

      const headless = await newHeadless();
      for (const p of puts) await headless.createPrimitive({ primitiveType: 'box', params: { width: p.size[0], depth: p.size[1], height: p.size[2] }, position: p.at, rotation: [0, 0, p.turn ?? 0], scale: p.scale });
      headless.takeWarnings();
      const { id } = await headless.createPrimitive({ primitiveType: 'box', params, ...pose });
      expect(round(headless.getObject(id).position)).toEqual(byCommand.at);
      const codes = headless.takeWarnings().map((w) => w.code);
      expect(codes).toEqual(byCommand.notices ? ['EXPORT_OUTSIDE_BED'] : []);
      expect((command.warnings ?? []).map((w) => w.code)).toEqual(codes);
      if (byCommand.notices) expect(command.warnings![0].message).toBe(t('en', 'toast.placedOutsideBed'));
    }, LIMIT);
  }

  it('con la segunda placa activa y ocupada, queda en ella sin pisar a nadie, igual que por el panel', async () => {
    const scene = async () => {
      await putAll([{ size: [40, 40, 40], at: [0, 0, 0] }]);
      const plate = store().createPlate()!;
      await run({ type: 'box', width: 50, depth: 50, height: 90 });
      return plate;
    };
    const plate = await scene();
    await run({ type: 'box', width: 30, depth: 30, height: 30 });
    const byCommand = round(last().position);
    expect(last().plateRef).toBe(plate.id);
    expect(store().objects.slice(0, -1).some((o) => overlapXZ(box(last()), box(o)))).toBe(false);
    await reset();
    await scene();
    await store().createPrimitive('box', { width: 30, depth: 30, height: 30 }, { placement: 'free' });
    expect(round(last().position)).toEqual(byCommand);
  }, LIMIT);

  it('con posición explícita o «origin» queda donde se pidió, aunque pise a otra', async () => {
    await putAll([{ size: [40, 40, 40], at: [0, 0, 0] }]);
    await run({ type: 'box', width: 10, position: [5, 7, 0] });
    expect(round(last().position)).toEqual([5, 0, -7]);
    await run({ type: 'box', width: 10, placement: 'origin' });
    expect(round(last().position)).toEqual([0, 0, 0]);
  }, LIMIT);
});

describe('importar', () => {
  /** Caja OBJ (Z arriba) de `width` × `depth` × `height`. */
  const obj = (name: string, [w, d, h]: Size) => {
    const text = [`# Y-up`, `o ${name}`, `v 0 0 0`, `v ${w} 0 0`, `v ${w} ${d} 0`, `v 0 ${d} 0`, `v 0 0 ${h}`, `v ${w} 0 ${h}`, `v ${w} ${d} ${h}`, `v 0 ${d} ${h}`,
      ...['1 4 3 2', '5 6 7 8', '1 2 6 5', '2 3 7 6', '3 4 8 7', '4 1 5 8'].map((f) => `f ${f}`), ''].join('\n');
    return { name: `${name}.obj`, size: text.length, read: async () => new TextEncoder().encode(text).buffer as ArrayBuffer };
  };
  const importOne = (name: string, size: Size) => store().importModelFiles([obj(name, size)]);

  /** Avisos de que lo primero que se importa no cabe en la cama. */
  const tooBig = () => store().toastHistory.filter((n) => n.kind === 'warning' && n.text.includes('sobresale'));

  it('más grande que la cama: la primera queda centrada, con un aviso; la segunda, junto a la cama, con el suyo y sin pisarla', async () => {
    await importOne('viga', [400, 40, 20]);
    const first = box(last());
    expect(first.minX + first.maxX).toBeCloseTo(0);
    expect(first.minZ + first.maxZ).toBeCloseTo(0);
    expect(tooBig().map((n) => n.text)).toEqual(['Lo importado mide 400 × 20 mm y no cabe en la cama (256 × 256 mm): sobresale por los bordes.']);
    expect(noticed()).toBe(0);
    await importOne('viga2', [400, 40, 20]);
    expect(noticed()).toBe(1);
    expect(tooBig()).toHaveLength(1);
    expect(overlapXZ(first, box(last()))).toBe(false);
  }, LIMIT);

  it('la primera que cabe justo no avisa, y varias que juntas no caben avisan una sola vez', async () => {
    await importOne('justa', [256, 20, 256]);
    expect(tooBig()).toEqual([]);
    await reset();
    await store().importModelFiles([obj('a', [200, 5, 200]), obj('b', [200, 5, 200])]);
    expect(tooBig()).toHaveLength(1);
  }, LIMIT);

  it('no avisa una referencia, ni sin una cama que medir, ni con la posición del archivo', async () => {
    await store().importModelFiles([obj('viga', [400, 40, 20])], { asReference: true });
    await reset();
    await store().importModelFiles([obj('viga', [400, 40, 20])], { placement: 'original' });
    await reset();
    const { printerProfile } = store();
    store().setPrinterProfile('free-studio');
    await importOne('viga', [4000, 40, 20]);
    useKuraStore.setState({ printerProfile });
    expect(tooBig()).toEqual([]);
  }, LIMIT);

  it('un archivo con placas del laminador que juntas no caben lo dice una sola vez, en el aviso de sus placas', async () => {
    const mesh = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="200" y="0" z="0"/><vertex x="0" y="200" z="0"/><vertex x="0" y="0" z="200"/></vertices>' +
      '<triangles><triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="3" v3="2"/><triangle v1="1" v2="2" v3="3"/></triangles></mesh>';
    const plate = (n: number) => `<plate><metadata key="plater_id" value="${n}"/><model_instance><metadata key="object_id" value="${n}"/><metadata key="instance_id" value="0"/></model_instance></plate>`;
    const file = pack3mf({
      '3D/3dmodel.model': modelXml([1, 2].map((id) => `<object id="${id}" type="model">${mesh}</object>`).join(''),
        [1, 2].map((id) => `<item objectid="${id}" transform="${translate(id * 300, 0, 0)}"/>`).join('')),
      'Metadata/model_settings.config': `<?xml version="1.0"?><config>${plate(1)}${plate(2)}</config>`,
    });
    await store().importModelFiles([{ name: 'placas.3mf', read: async () => file }]);
    expect(store().toastHistory.filter((n) => /no cabe/.test(n.text)).map((n) => n.text)).toEqual([expect.stringContaining('2 placas del laminador')]);
  }, LIMIT);

  it('un modelo y una escena a la vez: solo se mide el que queda centrado, no lo que buscó hueco y ya avisó', async () => {
    await importOne('escena', [200, 5, 200]);
    const bytes = exportSceneTo3MF(store().objects, 'mm', undefined, undefined, { groups: [] }).slice().buffer as ArrayBuffer;
    const scene = { name: 'escena.3mf', read: async () => bytes };
    await reset();
    await store().importModelFiles([obj('a', [200, 5, 200]), scene]);
    expect(store().objects).toHaveLength(2);
    expect(noticed()).toBe(1);
    expect(tooBig()).toEqual([]);
    await reset();
    await store().importModelFiles([obj('viga', [400, 5, 200]), scene]);
    expect(tooBig().map((n) => n.text)).toEqual([expect.stringContaining('400 × 200 mm')]);
  }, LIMIT);

  it('una escena sola más grande que la cama también avisa', async () => {
    await importOne('escena', [400, 5, 200]);
    const bytes = exportSceneTo3MF(store().objects, 'mm', undefined, undefined, { groups: [] }).slice().buffer as ArrayBuffer;
    await reset();
    await store().importModelFiles([{ name: 'escena.3mf', read: async () => bytes }]);
    expect(tooBig()).toHaveLength(1);
  }, LIMIT);

  it('al deshacer la importación, su aviso se va de Mensajes', async () => {
    await importOne('viga', [400, 40, 20]);
    store().undo();
    expect(tooBig()).toEqual([]);
  }, LIMIT);

  /** Tamaños y orden repetibles (generador congruencial con semilla fija). */
  const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  it('20 casos con semilla fija que sí caben: panel e importación quedan donde en la versión 0.6.5', async () => {
    const next = random(20261228);
    const size = (): Size => [10 + next() * 50, 10 + next() * 50, 5 + next() * 100].map((n) => Math.round(n)) as Size;
    const places: string[] = [];
    for (let i = 0; i < 20; i++) {
      if (i % 5 === 0) await reset();
      const [width, depth, height] = size();
      if (next() < 0.5) await store().createPrimitive('box', { width, depth, height }, { placement: 'free', rotation: [0, Math.round(next() * 90) / 60, 0] });
      else await importOne(`p${i}`, [width, depth, height]);
      places.push(round(last().position).join(' '));
    }
    expect(noticed()).toBe(0);
    expect(places).toMatchInlineSnapshot(`
      [
        "0 0 0",
        "49.935 0 0",
        "-39.435 0 0",
        "-77.574 0 0",
        "95.935 0 0",
        "0 0 0",
        "41.5 0 0",
        "-59 0 0",
        "81.135 0 0",
        "-70.512 0 -56.818",
        "0 0 0",
        "51.682 0 0",
        "-54.266 0 0",
        "96.411 0 0",
        "-5.866 0 -33.229",
        "0 0 0",
        "56.628 0 0",
        "-57.868 0 0",
        "98.931 0 0",
        "-3.675 0 -49.32",
      ]
    `);
  }, 60_000);
});
