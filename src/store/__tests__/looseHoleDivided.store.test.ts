/**
 * @file src/store/__tests__/looseHoleDivided.store.test.ts
 * @description Una pieza dividida en Armado con un hueco en una de sus partes: al imprimir, el hueco sale en esa parte aunque
 * antes se creen, borren o cambien las placas. La parte aún no tiene lugar guardado al imprimir: se calcula según las placas, y
 * el de su hueco también. Se repite tras guardar y abrir.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, expect, it } from 'vitest';
import { subtractContact } from '../../core/scene/subtractContact';
import { DEFAULT_PRINTER_PROFILES } from '../../types/kura';
import { reopenLosses } from './holeReopen';
import { cutVolume } from './holeSequences';
import { byId, resetStore, store } from './storeTestUtils';

const BED = { name: 'x', widthMm: 150, depthMm: 150, heightMm: 200 };
const firstPlate = () => store().plates[0].id;

/** Qué se hace después de dividir y si antes ya había placas. */
const CHANGES: Record<string, { plates: boolean; act: () => void }> = {
  'sin tocar las placas': { plates: false, act: () => undefined },
  'crear una placa': { plates: false, act: () => { store().createPlate(); } },
  'ir a Imprimir, volver y crear una placa': { plates: false, act: () => { store().setLayout('print'); store().setLayout('assembly'); store().createPlate(); } },
  'borrar una placa': { plates: true, act: () => { store().deletePlate(firstPlate()); } },
  'cambiar la cama de una placa': { plates: true, act: () => { store().setPlateBed(firstPlate(), BED); } },
  'cambiar de impresora': { plates: false, act: () => { store().setPrinterProfile(DEFAULT_PRINTER_PROFILES.find((p) => p.bedWidthMm === 400)!.id); } },
};

/** Una caja de 60 mm dividida en Armado en tres, con un hueco que atraviesa la última parte. */
async function divided({ plates, grouped }: { plates: boolean; grouped: boolean }) {
  const { id } = (await store().createPrimitive('box', { width: 60, height: 24, depth: 40 }, { position: [0, 0, 0] }))!;
  if (plates) for (let i = 0; i < 3; i++) store().createPlate();
  store().setLayout('assembly');
  await store().splitObjectForBed(id, { bed: { widthMm: 35, depthMm: 35, heightMm: 100 }, plan: {}, execute: {}, dryRun: false });
  const parts = store().objects.filter((o) => o.role === 'solid').map((o) => o.id);
  const [x, , z] = byId(parts.at(-1)!)!.position;
  const hole = (await store().createPrimitive('box', { width: 6, height: 60, depth: 6 }, { position: [x, -10, z], role: 'negative' }))!.id;
  if (grouped) store().groupObjects([parts.at(-1)!, hole]);
  return { parts, hole };
}

beforeEach(async () => {
  await resetStore();
  store().setPrinterProfile(DEFAULT_PRINTER_PROFILES[0].id);
});

it.each(Object.keys(CHANGES).flatMap((name) => [[name, false], [name, true]] as const))('%s (agrupado: %s)', async (name, grouped) => {
  const { plates, act } = CHANGES[name];
  const { parts, hole } = await divided({ plates, grouped });
  const inAssembly = await Promise.all(parts.map((p) => cutVolume(byId(p)!)));
  act();
  expect(await reopenLosses()).toEqual([]);
  store().setLayout('print');
  expect(parts.filter((p) => subtractContact(byId(p)!, byId(hole)!) === 'cuts')).toEqual([parts.at(-1)]);
  const printed = await Promise.all(parts.map((p) => cutVolume(byId(p)!)));
  printed.forEach((v, i) => expect(v).toBeCloseTo(inAssembly[i], 0));
});
