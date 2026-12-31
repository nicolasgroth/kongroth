/**
 * @file src/project/__tests__/longPlateNote.test.ts
 * @description Un `.kongroth` o un borrador con una nota de placa de más de 500 caracteres abre: la nota queda recortada entre
 * caracteres completos, con un aviso que nombra la placa, y no se pierde nada más (piezas, placas, historial). Lo que se
 * guarda después nunca pasa de 500. En `main` el mismo archivo se rechazaba entero («no es válido o está dañado»).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { clipPlateNote, MAX_PLATE_DESCRIPTION } from '../../core/scene/plates';
import { useKuraStore } from '../../store/useKuraStore';
import { addBox, resetStore, store } from '../../store/__tests__/storeTestUtils';
import { captureProject } from '../../store/projectDocument';
import type { ScenePlate } from '../../types/plates';
import { decodeProject, encodeProject, encodeProjectImage } from '../projectCodec';
import { assembleDocument, splitDocument } from '../recoveryDraftFormat';
import { repackKura } from './legacyKura';

const FAMILY = '👨‍👩‍👧‍👦';
const LONG = 'n'.repeat(MAX_PLATE_DESCRIPTION - 4) + FAMILY + ' y mucho más texto'.repeat(10);
type Stored = { plates: ScenePlate[] };

/** Proyecto con dos placas y una pieza en cada una, y un paso de historial; `edit` cambia el manifiesto guardado. */
async function twoPlates() {
  await addBox(20, [0, 0, 0], { name: 'A' });
  store().createPlate();
  store().editPlateDetails(store().plates[1].id, 'Cabeza', 'corta');
  const origin = store().plates[1].origin;
  await addBox(10, [origin[0], 0, origin[1]], { name: 'B' });
  return captureProject(store());
}
const withLongNote = (image: Uint8Array) => repackKura(image, 8, (m) => {
  for (const scene of [m.current, ...m.past] as unknown as Stored[]) {
    for (const p of scene.plates ?? []) if (p.name === 'Cabeza') p.description = LONG;
  }
});

describe('nota de placa de más de 500 caracteres en un proyecto guardado', () => {
  beforeEach(async () => {
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', toastHistory: [] });
  });

  it('el proyecto abre con la nota recortada, un aviso que nombra la placa y todo lo demás igual', async () => {
    const doc = await twoPlates();
    const bytes = withLongNote(encodeProjectImage(doc));
    useKuraStore.setState({ toastHistory: [] });
    expect(await store().openProject(async () => ({ bytes, name: 'larga.kongroth' }) as never)).toBe(true);

    expect(store().plates[1].description).toBe('n'.repeat(MAX_PLATE_DESCRIPTION - 4));
    expect(store().plates.map(({ description: _d, ...p }) => p)).toEqual(doc.plates!.map(({ description: _d, ...p }) => p));
    expect(store().objects.map((o) => [o.name, o.position, o.plateRef])).toEqual(doc.objects.map((o) => [o.name, o.position, o.plateRef]));
    expect(store().past.length).toBe(doc.past.length);
    const notice = store().toastHistory.filter((t) => t.text.includes('Cabeza') && t.text.includes('500'));
    expect(notice).toHaveLength(1);
    expect(store()).not.toHaveProperty('clippedPlateNotes');

    const saved = decodeProject(encodeProject(captureProject(store())));
    for (const scene of [saved, ...saved.past]) for (const p of scene.plates ?? []) expect((p.description ?? '').length).toBeLessThanOrEqual(MAX_PLATE_DESCRIPTION);
    expect(saved).not.toHaveProperty('clippedPlateNotes');
  });

  it('una nota dentro del máximo abre igual que siempre y sin aviso', async () => {
    const doc = await twoPlates();
    const exact = 'x'.repeat(MAX_PLATE_DESCRIPTION);
    const bytes = repackKura(encodeProjectImage(doc), 8, (m) => { (m.current as unknown as Stored).plates[1].description = exact; });
    useKuraStore.setState({ toastHistory: [] });
    expect(await store().openProject(async () => ({ bytes, name: 'justa.kongroth' }) as never)).toBe(true);
    expect(store().plates[1].description).toBe(exact);
    expect(store().toastHistory.some((t) => t.text.includes('500'))).toBe(false);
  });

  it('el borrador de recuperación se recorta y se avisa igual', async () => {
    const { manifest, blocks } = await splitDocument(await twoPlates());
    const edited = JSON.parse(JSON.stringify(manifest)) as { current: Stored };
    edited.current.plates[1].description = LONG;
    const back = assembleDocument(edited, new Map([...blocks].map(([key, b]) => [key, b.words])));
    expect(back.plates![1].description).toBe(clipPlateNote(LONG));
    expect(back.clippedPlateNotes).toEqual(['Cabeza']);
    expect(back.objects.map((o) => o.name)).toEqual(['A', 'B']);
  });

  it('guardar nunca escribe una nota de más de 500, aunque llegue una', async () => {
    const doc = await twoPlates();
    const saved = decodeProject(encodeProject({ ...doc, plates: doc.plates!.map((p) => ({ ...p, description: LONG })) }));
    expect(saved.plates!.map((p) => p.description)).toEqual([clipPlateNote(LONG), clipPlateNote(LONG)]);
    expect(saved.clippedPlateNotes).toBeUndefined();
  });
});
