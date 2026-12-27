/**
 * @file src/store/__tests__/copiesOutsideBed.store.test.ts
 * @description Copias que no caben en la cama (Patrón y duplicar): el aviso `EXPORT_OUTSIDE_BED` con motivo `copies` dice
 * cuántas y cuáles, en pantalla y en la respuesta del comando, en Imprimir y en Armado; sin ninguna fuera, o en «Estudio
 * 3D Libre», no hay aviso. La cuenta se contrasta con la pose real de cada pieza.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { exactWorldBounds } from '../../core/scene/meshBox';
import { localizeEngineWarning, engineWarning } from '../../engine/engineErrors';
import { DEFAULT_PRINTER_PROFILES, type LanguageCode } from '../../types/kura';
import { useKuraStore } from '../useKuraStore';
import { addBox, resetStore, store } from './storeTestUtils';

const BED = DEFAULT_PRINTER_PROFILES[0];
const FREE = DEFAULT_PRINTER_PROFILES.find((p) => p.showPrintVolume === false)!;

const run = async (command: string, params: Record<string, unknown>) => {
  useKuraStore.setState({ toastHistory: [] });
  const res = await store().executeCommand({ id: 'c', command, params } as never);
  expect(res.ok, res.error).toBe(true);
  return (res.warnings ?? []).filter((w) => w.code === 'EXPORT_OUTSIDE_BED');
};
/** Piezas fuera de la cama del origen, medidas en Imprimir. */
const outsideNow = () => {
  store().setLayout('print');
  return store().objects.filter((o) => {
    const b = exactWorldBounds(o)!;
    return Math.max(-b.minX, b.maxX) > BED.bedWidthMm / 2 + 0.05 || Math.max(-b.minZ, b.maxZ) > BED.bedDepthMm / 2 + 0.05;
  });
};
const toasts = () => store().toastHistory.filter((t) => /cama/i.test(t.text)).map((t) => t.text);

describe('copias que no caben en la cama', () => {
  beforeEach(async () => {
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', customBedDimensions: null, printerProfile: BED });
  });

  for (const layout of ['print', 'assembly'] as const) {
    it(`Patrón (${layout}): el aviso cuenta y nombra las que quedaron fuera`, async () => {
      const a = await addBox(100, [0, 0, 0], { name: 'A' });
      store().setLayout(layout);
      const warnings = await run('pattern_linear', { ids: [a.id], count: 7, axis: 'x', distanceMm: 110 });
      const shown = toasts();
      const outside = outsideNow();
      expect(outside.length).toBeGreaterThan(0);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].params).toMatchObject({ count: outside.length, reason: 'copies', ids: outside.map((o) => o.id).join(', ') });
      expect(shown).toHaveLength(1);
      expect(shown[0]).toContain(`${outside.length} copias no caben en la cama`);
    });

    it(`Patrón (${layout}): si todas caben no hay aviso`, async () => {
      const a = await addBox(20, [0, 0, 0], { name: 'A' });
      store().setLayout(layout);
      expect(await run('pattern_linear', { ids: [a.id], count: 4, axis: 'x', distanceMm: 25 })).toEqual([]);
      expect(toasts()).toEqual([]);
      expect(outsideNow()).toEqual([]);
    });

    it(`duplicar (${layout}): avisa solo si la copia no cabe`, async () => {
      const small = await addBox(20, [0, 0, 0], { name: 'Chica' });
      store().setLayout(layout);
      expect(await run('duplicate_object', { ids: [small.id] })).toEqual([]);
      expect(outsideNow()).toEqual([]);
      const big = await addBox(200, [0, 0, 0], { name: 'Grande' });
      store().setLayout(layout);
      const warnings = await run('duplicate_object', { ids: [big.id] });
      expect(warnings).toHaveLength(1);
      expect(warnings[0].params).toMatchObject({ count: 1, names: 'Grande (copia)' });
      expect(toasts()).toEqual(['1 copia no cabe en la cama y quedó fuera: Grande (copia). Muévela a un lugar libre o a otra placa, o elige una cama más grande.']);
      expect(outsideNow().map((o) => o.name)).toContain('Grande (copia)');
    });
  }

  it('con placas mide cada copia en la cama de su placa', async () => {
    const a = await addBox(20, [0, 0, 0], { name: 'A' });
    store().createPlate();
    const [first, second] = store().plates;
    useKuraStore.setState({ objects: store().objects.map((o) => ({ ...o, plateRef: second.id, position: [second.origin[0], 0, second.origin[1]] as [number, number, number] })) });
    expect(await run('pattern_linear', { ids: [a.id], count: 4, axis: 'y', distanceMm: 25 })).toEqual([]);
    expect(store().objects.every((o) => o.plateRef === second.id && o.plateRef !== first.id)).toBe(true);
  });

  it('«Estudio 3D Libre» no tiene cama de la que salirse', async () => {
    useKuraStore.setState({ printerProfile: FREE });
    const a = await addBox(150, [0, 0, 0], { name: 'A' });
    expect(await run('pattern_linear', { ids: [a.id], count: 5, axis: 'x', distanceMm: 160 })).toEqual([]);
    expect(await run('duplicate_object', { ids: store().objects.map((o) => o.id) })).toEqual([]);
    store().setLayout('assembly');
    expect(await run('pattern_linear', { ids: [a.id], count: 5, axis: 'z', distanceMm: 160 })).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it('el texto dice la cantidad en los 6 idiomas', () => {
    const w = engineWarning('EXPORT_OUTSIDE_BED', { count: 3, names: 'A +2', ids: 'a, b, c', reason: 'copies' });
    const texts = (['es', 'en', 'de', 'fr', 'hi', 'zh'] as LanguageCode[]).map((l) => localizeEngineWarning(l, w));
    for (const text of texts) expect(text).toMatch(/^3 .*A \+2/);
    expect(new Set(texts).size).toBe(6);
  });
});
