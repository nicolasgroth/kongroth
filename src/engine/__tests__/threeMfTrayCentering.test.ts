/**
 * @file src/engine/__tests__/threeMfTrayCentering.test.ts
 * @description Bandejas centradas al exportar a 3MF (`docs/diseno/CENTRAR_BANDEJAS_3MF.md`): cuando las placas del
 * laminador salen de los grupos raíz, cada bandeja va centrada en su cama según la caja de lo que imprime; todo lo del
 * grupo (también ocultos, negativos y subgrupos) se mueve junto y el corrimiento viaja como `plateOffset` en
 * `Metadata/kura_scene.json`, así que al reabrir cada objeto vuelve a su lugar de mundo. Y las bandejas corridas (lote 5
 * de correcciones): una sola bandeja, o las de una selección, se centran solo si algo quedó fuera de la cama; y una pieza
 * con una parte sin grupo no se desarma.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../../brand';
import { parseKuraSceneMeta, type KuraSceneObjectMeta } from '../io/kuraSceneMeta';
import { exportSceneTo3MF } from '../io/threeMfExport';
import { trayBoxes, withoutKuraScene } from './trayMeasure';
import { part } from './piecesExportScenes';
import { oneTray, TRAY_BED, TRAY_GROUPS, twoTrays } from './trayScenes';
import { read3MF } from '../io/threeMfImport';
import { slicerPlatesOf } from '../io/threeMfPlateAssign';
import { partBounds } from '../io/partGeometry';
import type { SceneObject } from '../../types/kura';

const write = (piecesAsObjects?: false, unit: 'mm' | 'cm' = 'mm', objects: SceneObject[] = twoTrays()) =>
  exportSceneTo3MF(objects, unit, undefined, BRAND, { groups: TRAY_GROUPS }, undefined, undefined, { bed: TRAY_BED, ...(piecesAsObjects === false ? { piecesAsObjects } : {}) });
const sceneMeta = (bytes: Uint8Array) => parseKuraSceneMeta(strFromU8(unzipSync(bytes)['Metadata/kura_scene.json']), 100)!;
/** Posición de mundo guardada: la escrita más el corrimiento restado (como `kuraWorldPosition` de la app). */
const worldOf = (k: KuraSceneObjectMeta) => [k.position[0] + (k.plateOffset?.[0] ?? 0), k.position[1], k.position[2] + (k.plateOffset?.[1] ?? 0)];
const near = (a: readonly number[], b: readonly number[], tol = 1e-4) => a.forEach((v, k) => expect(Math.abs(v - b[k])).toBeLessThan(tol));

describe('bandejas de grupos raíz centradas en su cama', () => {
  it.each([[undefined], [false as const]])('piecesAsObjects %s: cada bandeja centrada, con su tamaño, dentro de la cama', (flag) => {
    const boxes = trayBoxes(withoutKuraScene(write(flag)), TRAY_BED);
    expect(boxes).toHaveLength(2);
    // Bandeja 1: lo impreso mide 120 × 60 (la oculta no cuenta); bandeja 2: 100 × 40 (el negativo no cuenta).
    near(boxes[0], [68, 188, 98, 158]);
    near(boxes[1], [78, 178, 108, 148]);
  });

  it('el corrimiento viaja como plateOffset y cada objeto vuelve a su lugar de mundo (ocultos y negativos incluidos)', () => {
    const meta = sceneMeta(write());
    const original = twoTrays();
    expect(meta.objects).toHaveLength(original.length);
    const byName = new Map(meta.objects.map((o) => [o.name, o]));
    for (const o of original) {
      const saved = byName.get(o.name)!;
      near(worldOf(saved), o.position, 1e-9);
      expect(saved.visible).toBe(o.visible);
      expect(saved.isHole).toBe(o.role === 'negative');
    }
    // Centro de lo impreso de cada bandeja en el mundo [X, Z]: bandeja 1 (−70, 0), bandeja 2 (50, 16).
    const offsetOf = (name: string) => byName.get(name)!.plateOffset;
    for (const name of ['B1 base', 'B1 logo', 'B1 suelta', 'B1 oculta']) expect(offsetOf(name)).toEqual([-70, 0]);
    for (const name of ['B2 base', 'B2 logo', 'B2 suelta', 'B2 hueco']) expect(offsetOf(name)).toEqual([50, 16]);
  });

  it('en otra unidad cada bandeja queda en el mismo lugar de su cama', () => {
    const boxes = trayBoxes(withoutKuraScene(write(undefined, 'cm')), TRAY_BED);
    near(boxes[0], [68, 188, 98, 158]);
    near(boxes[1], [78, 178, 108, 148]);
  });

  it('con objetos girados y escalados, la caja es la de sus vértices en mundo', () => {
    // La base de la bandeja 1 (caja de 20) escalada ×2 en X y girada 45° en Y: media huella de (20 + 10)·cos 45° por eje.
    const half = 30 * Math.SQRT1_2;
    const objects = twoTrays().map((o) => (o.name === 'B1 base' ? { ...o, rotation: [0, Math.PI / 4, 0] as [number, number, number], scale: [2, 1, 1] as [number, number, number] } : o));
    const [tray] = trayBoxes(withoutKuraScene(write(undefined, 'mm', objects)), TRAY_BED);
    // Lo impreso de la bandeja 1 va de X −120−half a −10 y de Z −20−half a 30 (Y del archivo = −Z).
    const width = 110 + half, depth = 50 + half;
    near(tray, [128 - width / 2, 128 + width / 2, 128 - depth / 2, 128 + depth / 2], 1e-3);
  });

  it('lo impreso sin grupo va en la placa 1 sin moverse ni contar para el centro de la bandeja', () => {
    const objects = [...twoTrays(), part('Suelto', 10, '#123456', [-100, 0, 100])];
    const bytes = write(undefined, 'mm', objects);
    // El cubo queda en X 23..33 e Y 23..33 de la cama 1 (su lugar respecto del centro de la cama); la bandeja 1 sigue
    // centrada por lo suyo (hasta X 188 e Y 158) y la 2 no cambia.
    const boxes = trayBoxes(withoutKuraScene(bytes), TRAY_BED);
    near(boxes[0], [23, 188, 23, 158]);
    near(boxes[1], [78, 178, 108, 148]);
    const loose = sceneMeta(bytes).objects.find((o) => o.name === 'Suelto')!;
    expect(loose.plateOffset).toBeUndefined();
    expect(loose.position).toEqual([-100, 0, 100]);
  });

  it('con un solo grupo raíz y lo demás sin grupo, una placa implícita como antes', () => {
    const objects = twoTrays().map((o) => (o.groupRef === 'b1' ? o : { ...o, groupRef: undefined }));
    const bytes = write(undefined, 'mm', objects);
    expect(trayBoxes(withoutKuraScene(bytes), TRAY_BED)).toHaveLength(1);
    expect(sceneMeta(bytes).objects.every((o) => o.plateOffset === undefined)).toBe(true);
  });
});

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const inBed = (boxes: ReturnType<typeof trayBoxes>, bed = TRAY_BED) =>
  boxes.every(([x0, x1, y0, y1]) => x0 >= -1e-3 && y0 >= -1e-3 && x1 <= bed.widthMm + 1e-3 && y1 <= bed.depthMm + 1e-3);
/** 3MF de una parte de la escena (selección u objetos pedidos), con los grupos o, sin ellos, como antes. */
const writeSelection = (objects: SceneObject[], trays: typeof TRAY_GROUPS | null = TRAY_GROUPS, bed = TRAY_BED) =>
  exportSceneTo3MF(objects, 'mm', undefined, BRAND, undefined, undefined, undefined, { bed, ...(trays ? { trays } : {}) });
const moved = (objects: SceneObject[], dx: number) => objects.map((o) => ({ ...o, position: [o.position[0] + dx, o.position[1], o.position[2]] as [number, number, number] }));
const trayTwo = () => twoTrays().filter((o) => o.name.startsWith('B2'));

describe('una bandeja corrida', () => {
  it('sola en la escena completa: centrada en su cama, y al reabrir vuelve a su lugar', () => {
    const { objects, groups } = oneTray(70);
    const bytes = exportSceneTo3MF(objects, 'mm', undefined, BRAND, { groups }, undefined, undefined, { bed: TRAY_BED });
    const boxes = trayBoxes(withoutKuraScene(bytes), TRAY_BED);
    // Lo impreso mide 230 × 66 (X −130..100, Z −30..36).
    expect(boxes).toHaveLength(1);
    near(boxes[0], [13, 243, 95, 161]);
    const byName = new Map(sceneMeta(bytes).objects.map((o) => [o.name, o]));
    for (const o of objects) near(worldOf(byName.get(o.name)!), o.position, 1e-9);
  });

  it('exportada como selección: queda dentro de su cama; antes salía donde la dejó la importación', () => {
    const objects = moved(trayTwo(), 200);
    expect(inBed(trayBoxes(writeSelection(objects, null), TRAY_BED))).toBe(false);
    const boxes = trayBoxes(writeSelection(objects), TRAY_BED);
    expect(boxes).toHaveLength(1);
    near(boxes[0], [78, 178, 108, 148]);
  });

  it('dos bandejas en la selección: una placa por bandeja, como en la escena completa', () => {
    const boxes = trayBoxes(writeSelection(twoTrays()), TRAY_BED);
    expect(boxes).toHaveLength(2);
    near(boxes[0], [68, 188, 98, 158]);
    near(boxes[1], [78, 178, 108, 148]);
  });

  it('si todo está dentro de la cama, el archivo es el mismo de antes', () => {
    expect(same(writeSelection(trayTwo()), writeSelection(trayTwo(), null))).toBe(true);
    const inside = moved(twoTrays(), 20);
    expect(same(writeSelection(inside), writeSelection(inside, null))).toBe(true);
  });

  it('dos bandejas y una pieza suelta, o una que no cabe: la selección no cambia', () => {
    const loose = part('Suelto', 10, '#123456', [0, 0, 0]);
    // Centrar la primera la dejaría encima de la suelta.
    expect(same(writeSelection([...twoTrays(), loose]), writeSelection([...twoTrays(), loose], null))).toBe(true);
    // La suelta es lo único que está fuera.
    const farLoose = [...moved(twoTrays(), 20), { ...loose, position: [0, 0, 300] as [number, number, number] }];
    expect(same(writeSelection(farLoose), writeSelection(farLoose, null))).toBe(true);
    // Placa 1 mide 120 × 60 y Placa 2, 100 × 40: en una cama de 110 solo cabe la segunda.
    const small = { widthMm: 110, depthMm: 110 };
    expect(same(writeSelection(twoTrays(), TRAY_GROUPS, small), writeSelection(twoTrays(), null, small))).toBe(true);
  });

  it('en una placa real que no está en el origen: queda en su cama y al reabrir vuelve a su lugar', () => {
    const { objects, groups } = oneTray(70);
    // Como llega de la app: cada objeto respecto de su placa (origen 300, 40) y el corrimiento aparte.
    const relative = objects.map((o) => ({ ...o, position: [o.position[0] - 300, o.position[1], o.position[2] - 40] as [number, number, number] }));
    const offsets = Object.fromEntries(objects.map((o) => [o.id, [300, 40] as [number, number]]));
    const bytes = exportSceneTo3MF(relative, 'mm', undefined, BRAND, { groups }, { plates: [], offsets }, undefined, { bed: TRAY_BED });
    expect(inBed(trayBoxes(withoutKuraScene(bytes), TRAY_BED))).toBe(true);
    const byName = new Map(sceneMeta(bytes).objects.map((o) => [o.name, o]));
    for (const o of objects) near(worldOf(byName.get(o.name)!), o.position, 1e-9);
  });

  it('con una pieza fuera de la bandeja, o si no cabe en la cama, no se mueve nada', () => {
    const withLoose = [...moved(trayTwo(), 200), part('Suelto', 10, '#123456', [0, 0, 0])];
    expect(same(writeSelection(withLoose), writeSelection(withLoose, null))).toBe(true);
    const small = { widthMm: 90, depthMm: 90 };
    expect(same(writeSelection(trayTwo(), TRAY_GROUPS, small), writeSelection(trayTwo(), null, small))).toBe(true);
  });
});

describe('pieza vinculada con una parte sin grupo', () => {
  /** Centro de la caja de una pieza del archivo reabierto. */
  const centerOf = (model: ReturnType<typeof read3MF>, name: string) => {
    const b = partBounds(model.parts.find((p) => p.name === name)!);
    return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
  };
  const read = (bytes: Uint8Array) => {
    const b = withoutKuraScene(bytes);
    return read3MF(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'a.3mf');
  };

  it.each(['B1 logo', 'B2 logo', 'B2 base'])('%s fuera del grupo raíz: las partes conservan su posición relativa', (loose) => {
    const objects = twoTrays().map((o) => (o.name === loose ? { ...o, groupRef: undefined } : o));
    const model = read(write(undefined, 'mm', objects));
    for (const tray of ['B1', 'B2']) {
      const base = centerOf(model, `${tray} base`);
      const logo = centerOf(model, `${tray} logo`);
      // El logo (6 mm) va centrado sobre la base (20 mm) y hundido 3 mm.
      near([logo[0] - base[0], logo[1] - base[1], logo[2] - base[2]], [0, 10, 0], 1e-3);
      const groups = ['base', 'logo'].map((k) => model.parts.find((p) => p.name === `${tray} ${k}`)!.group);
      expect(groups[0]).toBe(groups[1]);
    }
    expect(inBed(trayBoxes(withoutKuraScene(write(undefined, 'mm', objects)), TRAY_BED))).toBe(true);
  });

  it('si la pieza tiene partes en dos bandejas, la suelta no se suma a ninguna', () => {
    const objects = twoTrays().map((o) => (o.pieceRef !== undefined ? { ...o, pieceRef: 'una' } : o));
    const loose = { ...objects[0], id: 'lejos', name: 'Lejos', groupRef: undefined, position: [0, 0, 400] as [number, number, number] };
    const boxes = trayBoxes(withoutKuraScene(write(undefined, 'mm', objects)), TRAY_BED);
    const { plates, centered } = slicerPlatesOf([...objects, loose], { groups: TRAY_GROUPS, bed: TRAY_BED });
    expect(plates).toHaveLength(2);
    expect(centered!(loose)).toBeUndefined();
    expect(inBed(boxes)).toBe(true);
  });

  it('en una sola bandeja corrida, tampoco se desarma', () => {
    const { objects, groups } = oneTray(70);
    const loose = objects.map((o) => (o.name === 'B2 logo' ? { ...o, groupRef: undefined } : o));
    const model = read(exportSceneTo3MF(loose, 'mm', undefined, BRAND, { groups }, undefined, undefined, { bed: TRAY_BED }));
    const [base, logo] = [centerOf(model, 'B2 base'), centerOf(model, 'B2 logo')];
    near([logo[0] - base[0], logo[2] - base[2]], [0, 0], 1e-3);
  });
});
