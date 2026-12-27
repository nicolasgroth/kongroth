/**
 * @file src/store/__tests__/copiesKeepHoles.store.test.ts
 * @description Los huecos e imanes de una copia siguen dentro de ella cuando el proyecto tiene placas (un hueco no lleva
 * placa): Patrón en Armado y duplicar en Imprimir, quepa o no la copia, con cualquiera de las placas activa. También que
 * al duplicar piezas de dos placas vecinas cada copia quede en la cama de la suya.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { footprintOf } from '../../core/scene/freeSpot';
import { DEFAULT_PRINTER_PROFILES, type SceneObject } from '../../types/kura';
import { useKuraStore } from '../useKuraStore';
import { addBox, byId, resetStore, store } from './storeTestUtils';

const BED = DEFAULT_PRINTER_PROFILES[0];
const center = (o: SceneObject) => {
  const b = footprintOf(o.mesh, o.position, o.rotation, o.scale)!;
  return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
};
/** Corrimiento del hueco respecto de su pieza: el mismo en la copia que en el original. */
const offset = (solid: SceneObject, hole: SceneObject) => center(hole).map((v, i) => v - center(solid)[i]);

/** Cubo con un hueco descentrado en la placa 2, con la placa `active` activa. */
async function drilledBox(size: number, active: 0 | 1) {
  store().createPlate();
  const [, second] = store().plates;
  store().setActivePlate(second.id);
  const solid = await addBox(size, [second.origin[0], 0, second.origin[1]], { name: 'Pieza' });
  const hole = await addBox(10, [second.origin[0] + 8, 0, second.origin[1] - 4], { name: 'Hueco', role: 'negative' });
  store().groupObjects([solid.id, hole.id], 'Conjunto');
  store().setActivePlate(store().plates[active].id);
  return { solid, hole };
}

const expectTogether = (copies: SceneObject[], solid: SceneObject, hole: SceneObject) => {
  const expected = offset(byId(solid.id)!, byId(hole.id)!);
  for (let i = 0; i < copies.length; i += 2) {
    offset(byId(copies[i].id)!, byId(copies[i + 1].id)!).forEach((v, k) => expect(v).toBeCloseTo(expected[k], 4));
  }
};

describe('huecos e imanes de las copias con placas', () => {
  beforeEach(async () => {
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', customBedDimensions: null, printerProfile: BED });
  });

  describe.each([0, 1] as const)('placa %i activa', (active) => {
    it.each([40, 200])('duplicar en Imprimir una pieza de %i mm', async (size) => {
      const { solid, hole } = await drilledBox(size, active);
      const copies = store().duplicateObjects([solid.id, hole.id]);
      expect(copies).toHaveLength(2);
      expectTogether(copies, solid, hole);
    });

    it('Patrón en Armado: cada copia lleva su hueco, en la placa del original', async () => {
      const { solid, hole } = await drilledBox(40, active);
      store().setLayout('assembly');
      const reply = await store().executeCommand({ id: 'p', command: 'pattern_linear', params: { ids: [solid.id, hole.id], count: 3, axis: 'z', distanceMm: 45 } });
      const ids = (reply.result as { createdIds: string[] }).createdIds;
      store().setLayout('print');
      const copies = ids.map((id) => byId(id)!);
      expect(copies).toHaveLength(4);
      expectTogether(copies, solid, hole);
      const [ox] = store().plates[1].origin;
      for (const o of copies) expect(Math.abs(center(o)[0] - ox)).toBeLessThan(BED.bedWidthMm / 2);
    });
  });

  it('Patrón en Armado con un imán: queda en su cara también en Imprimir', async () => {
    store().createPlate();
    const [first, second] = store().plates;
    store().setActivePlate(second.id);
    const host = await addBox(40, [second.origin[0], 0, second.origin[1]], { name: 'Pieza' });
    expect((await store().executeCommand({ id: 'm', command: 'add_magnet_pocket', params: { hostId: host.id, face: 'top' } })).ok).toBe(true);
    const magnet = store().objects.find((o) => o.id !== host.id)!;
    store().setActivePlate(first.id);
    store().setLayout('assembly');
    const reply = await store().executeCommand({ id: 'p', command: 'pattern_linear', params: { ids: [host.id, magnet.id], count: 3, axis: 'z', distanceMm: 45 } });
    store().setLayout('print');
    const copies = (reply.result as { createdIds: string[] }).createdIds.map((id) => byId(id)!);
    expect(copies).toHaveLength(4);
    expectTogether(copies, host, magnet);
  });

  it('duplicar piezas de los bordes de dos placas vecinas: cada copia queda en la cama de su placa', async () => {
    store().createPlate();
    const [first, second] = store().plates;
    const half = BED.bedWidthMm / 2;
    const a = await addBox(20, [half - 12, 0, 0], { name: 'A' });
    const b = await addBox(20, [second.origin[0] - half + 12, 0, 0], { name: 'B' });
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, plateRef: o.id === a.id ? first.id : second.id })) });
    const copies = store().duplicateObjects([a.id, b.id]).map((c) => byId(c.id)!);
    expect(copies.map((c) => c.plateRef)).toEqual([first.id, second.id]);
    copies.forEach((c, i) => expect(Math.abs(center(c)[0] - store().plates[i].origin[0])).toBeLessThanOrEqual(half - 10));
  });
});
