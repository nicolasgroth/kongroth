/**
 * @file src/store/__tests__/patternInAssembly.store.test.ts
 * @description Patrón hecho en Armado: cada copia recibe su propia pose de impresión (apoyada, sin encimarse y dentro de la
 * cama de la placa de su original si cabe), el original no se mueve y la figura armada queda como estaba. Mide la pose de
 * cada pieza en la escena, por la acción y por el comando, y el paso único de deshacer.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { exactWorldBounds } from '../../core/scene/meshBox';
import { DEFAULT_PRINTER_PROFILES, type SceneObject, type Vec3 } from '../../types/kura';
import { useKuraStore } from '../useKuraStore';
import { addBox, byId, resetStore, store } from './storeTestUtils';

const BED = DEFAULT_PRINTER_PROFILES[0];
const EPS = 0.01;

const run = async (command: string, params: Record<string, unknown>) => {
  const res = await store().executeCommand({ id: 'p', command, params } as never);
  expect(res.ok, res.error).toBe(true);
  return res.result as { createdIds: string[] };
};
const armadoOf = () => new Map(store().objects.map((o) => [o.id, { position: o.position, rotation: o.rotation }]));
const setPose = (id: string, position: Vec3, rotation: Vec3 = [0, 0, 0]) =>
  useKuraStore.setState({ objects: store().objects.map((o) => (o.id === id ? { ...o, position, rotation } : o)) });

function expectClear(objects: readonly SceneObject[]) {
  const boxes = objects.map((o) => ({ o, b: exactWorldBounds(o)! }));
  boxes.forEach(({ o, b }, i) => boxes.slice(i + 1).forEach(({ o: other, b: c }) => {
    const over = b.minX < c.maxX - EPS && b.maxX > c.minX + EPS && b.minZ < c.maxZ - EPS && b.maxZ > c.minZ + EPS;
    expect(over, `${o.name} / ${other.name}`).toBe(false);
  }));
}
function expectOnBed(objects: readonly SceneObject[]) {
  for (const o of objects) {
    const [ox, oz] = store().plates.find((p) => p.id === o.plateRef)?.origin ?? [0, 0];
    const b = exactWorldBounds(o)!;
    expect(b.minY, `${o.name} apoyada`).toBeCloseTo(0, 3);
    expect(b.minX, `${o.name} X`).toBeGreaterThanOrEqual(ox - BED.bedWidthMm / 2 - EPS);
    expect(b.maxX, `${o.name} X`).toBeLessThanOrEqual(ox + BED.bedWidthMm / 2 + EPS);
    expect(b.minZ, `${o.name} Z`).toBeGreaterThanOrEqual(oz - BED.bedDepthMm / 2 - EPS);
    expect(b.maxZ, `${o.name} Z`).toBeLessThanOrEqual(oz + BED.bedDepthMm / 2 + EPS);
  }
}

describe('Patrón en Armado', () => {
  beforeEach(async () => {
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', customBedDimensions: null, printerProfile: BED });
  });

  for (const axis of ['x', 'y', 'z'] as const) {
    it(`fila de 4 en ${axis}: cada copia queda apoyada, dentro de la cama y sin encimarse`, async () => {
      const a = await addBox(30, [40, 0, 0], { name: 'A' });
      store().setLayout('assembly');
      setPose(a.id, [40, 50, 0], [0.5, 0, 0.7]);
      const { createdIds } = await run('pattern_linear', { ids: [a.id], count: 4, axis, distanceMm: 40 });
      expect(createdIds).toHaveLength(3);
      const armado = armadoOf();
      const steps = { x: [40, 0, 0], y: [0, 0, -40], z: [0, 40, 0] }[axis];
      createdIds.forEach((id, i) => byId(id)!.position.forEach((v, k) => expect(v).toBeCloseTo([40, 50, 0][k] + (i + 1) * steps[k], 6)));

      store().setLayout('print');
      expect(byId(a.id)!.position).toEqual(a.position);
      expect(byId(a.id)!.rotation).toEqual(a.rotation);
      for (const id of createdIds) expect(byId(id)!.rotation).toEqual(a.rotation);
      expectOnBed(store().objects);
      expectClear(store().objects);

      store().setLayout('assembly');
      expect(armadoOf()).toEqual(armado);
    });
  }

  it('circular con giro: la copia gira en Armado y conserva la orientación de impresión', async () => {
    const a = await addBox(20, [50, 0, 0], { name: 'A' });
    store().setLayout('assembly');
    const { createdIds } = await run('pattern_circular', { ids: [a.id], count: 4, axis: 'z', center: 'bed' });
    expect(byId(createdIds[0])!.rotation).not.toEqual(a.rotation);
    store().setLayout('print');
    for (const id of createdIds) expect(byId(id)!.rotation).toEqual(a.rotation);
    expectOnBed(store().objects);
    expectClear(store().objects);
  });

  it('espejo con copia de una pieza girada en Armado: el reflejo se apoya igual que su original', async () => {
    const a = await addBox(20, [0, 0, 0], { name: 'A' });
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, scale: [1, 2, 0.5] as Vec3 })) });
    setPose(a.id, [0, 0, 0]);
    store().setLayout('assembly');
    setPose(a.id, [40, 50, 10], [0.5, 0.3, 0.7]);
    const { createdIds } = await run('mirror_object', { ids: [a.id], axis: 'x', at: 'bed', keepOriginal: true });
    store().setLayout('print');
    const [source, copy] = [exactWorldBounds(byId(a.id)!)!, exactWorldBounds(byId(createdIds[0])!)!];
    expect(copy.minY).toBeCloseTo(source.minY, 3);
    for (const [lo, hi] of [['minX', 'maxX'], ['minY', 'maxY'], ['minZ', 'maxZ']] as const) {
      expect(copy[hi] - copy[lo]).toBeCloseTo(source[hi] - source[lo], 3);
    }
    expectClear(store().objects);
  });

  it('espejo con copia de tres piezas giradas en Armado: los reflejos caben en la cama, sin pisarse ni aviso', async () => {
    const parts = [];
    for (const [i, name] of ['Brazo', 'Pierna', 'Mano'].entries()) parts.push(await addBox(40, [i * 50 - 50, 0, 0], { name }));
    store().setLayout('assembly');
    parts.forEach((p, i) => setPose(p.id, [30, 20 + i * 45, 0], [0.52, 0.3, 0.7]));
    const { createdIds } = await run('mirror_object', { ids: parts.map((p) => p.id), axis: 'x', at: 'bed', keepOriginal: true });
    store().setLayout('print');
    const { bedWidthMm, bedDepthMm } = store().printerProfile;
    for (const id of createdIds) {
      const b = exactWorldBounds(byId(id)!)!;
      expect(Math.max(-b.minX, b.maxX)).toBeLessThanOrEqual(bedWidthMm / 2);
      expect(Math.max(-b.minZ, b.maxZ)).toBeLessThanOrEqual(bedDepthMm / 2);
      expect(b.minY).toBeCloseTo(0, 3);
    }
    const placed = store().objects.map((o) => exactWorldBounds(o)!);
    placed.forEach((p, i) => placed.slice(i + 1).forEach((q) => {
      expect(p.minX < q.maxX - 1e-3 && q.minX < p.maxX - 1e-3 && p.minZ < q.maxZ - 1e-3 && q.minZ < p.maxZ - 1e-3).toBe(false);
    }));
  });

  it('deshacer es un solo paso y deja la escena como estaba, sin poses de más', async () => {
    const a = await addBox(30, [0, 0, 0], { name: 'A' });
    store().setLayout('assembly');
    const before = store().objects;
    const steps = store().past.length;
    await run('pattern_linear', { ids: [a.id], count: 4, axis: 'x', distanceMm: 40 });
    expect(store().past.length).toBe(steps + 1);
    store().undo();
    expect(store().objects).toEqual(before);
    store().redo();
    store().setLayout('print');
    expectClear(store().objects);
  });

  it('un grupo con piezas en dos placas: cada copia queda en la placa de su original', async () => {
    const a = await addBox(20, [0, 0, 0], { name: 'A' });
    store().createPlate();
    const [first, second] = store().plates;
    const b = await addBox(20, [second.origin[0], 0, second.origin[1]], { name: 'B' });
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, plateRef: o.id === a.id ? first.id : second.id })) });
    store().groupObjects([a.id, b.id], 'Grupo');
    store().setLayout('assembly');
    await run('pattern_linear', { ids: [a.id, b.id], count: 4, axis: 'z', distanceMm: 40 });
    store().setLayout('print');
    const inPlate = (id: string) => store().objects.filter((o) => o.plateRef === id).map((o) => o.name[0]).join('');
    expect([inPlate(first.id), inPlate(second.id)]).toEqual(['AAAA', 'BBBB']);
    expectOnBed(store().objects);
    expectClear(store().objects);
  });

  it('un hueco agrupado con su pieza conserva su lugar en la pieza, también en cada copia', async () => {
    const a = await addBox(30, [40, 0, 0], { name: 'A' });
    const hole = await addBox(6, [45, 0, 5], { name: 'H', role: 'negative' });
    store().groupObjects([a.id, hole.id], 'Con hueco');
    store().setLayout('assembly');
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, position: [o.position[0] - 60, o.position[1] + 20, o.position[2]] as Vec3 })) });
    const { createdIds } = await run('pattern_linear', { ids: [a.id, hole.id], count: 3, axis: 'x', distanceMm: 40 });
    store().setLayout('print');
    expect(byId(hole.id)!.position).toEqual(hole.position);
    for (let i = 0; i < createdIds.length; i += 2) {
      const [piece, cut] = [byId(createdIds[i])!, byId(createdIds[i + 1])!];
      cut.position.forEach((v, k) => expect(v - piece.position[k]).toBeCloseTo(hole.position[k] - a.position[k], 6));
    }
    expectClear(store().objects.filter((o) => o.role === 'solid'));
  });

  it('en Imprimir el patrón no guarda poses de otro modo', async () => {
    const a = await addBox(20, [0, 0, 0], { name: 'A' });
    const { createdIds } = await run('pattern_linear', { ids: [a.id], count: 3, axis: 'x', distanceMm: 30 });
    expect(createdIds.map((id) => byId(id)!.position[0])).toEqual([30, 60]);
    expect(store().objects.some((o) => o.restPose)).toBe(false);
  });
});
