/**
 * @file src/store/__tests__/looseHoleInAssembly.store.test.ts
 * @description Un hueco suelto en la app: en imprimir está en el mismo lugar de su pieza que en armado (movidos juntos, solo
 * la pieza, con arrastre, con copias, en pilas) y así sale en el archivo. Ocultar, bloquear, cambiar de vista, deshacer,
 * rehacer, cancelar un arrastre y abrir no cambian de quién es. Las reglas una por una: `holeOwner.test.ts`; secuencias al
 * azar: `holeSequencesCompare.test.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { subtractContact } from '../../core/scene/subtractContact';
import { decodeProject, encodeProjectImage } from '../../project/projectCodec';
import { DEFAULT_PRINTER_PROFILES, type SceneObject, type Vec3 } from '../../types/kura';
import { saveFileSet } from '../../utils/platformBridge';
import { captureProject, hasProjectChanged } from '../projectDocument';
import { useKuraStore } from '../useKuraStore';
import { cutVolume } from './holeSequences';
import { addBox, byId, resetStore, store } from './storeTestUtils';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));

const matrixOf = (o: SceneObject) => new THREE.Matrix4().compose(
  new THREE.Vector3(...o.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rotation)), new THREE.Vector3(...o.scale));
/** Pose del hueco en el marco de la pieza. */
const placeOn = (piece: string, hole: string) => matrixOf(byId(piece)!).invert().multiply(matrixOf(byId(hole)!)).elements;
const expectPlace = (piece: string, hole: string, expected: readonly number[]) =>
  placeOn(piece, hole).forEach((v, i) => expect(v).toBeCloseTo(expected[i], 4));
const poses = () => store().objects.map((o) => [o.id, o.position, o.rotation, o.restPose]);

const shifted = (o: SceneObject, d: Vec3) => ({ position: o.position.map((v, i) => v + d[i]) as Vec3 });
const move = (d: Vec3, ...ids: string[]) =>
  store().setObjectTransforms(new Map(ids.map((id) => [byId(id)!, shifted(byId(id)!, d)])));

/** Cubo de 40 mm con un hueco suelto de 10 × 60 × 10 mm que lo atraviesa, descentrado. */
async function drilled(at: Vec3 = [0, 0, 0]) {
  const piece = (await addBox(40, at, { name: 'Pieza' })).id;
  const hole = await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [at[0] + 8, -10, at[2] - 4], role: 'negative', name: 'Hueco' });
  return { piece, hole: hole!.id };
}

const meshVolume = ({ mesh: { positions, indices }, scale }: SceneObject) => {
  const at = (i: number) => new THREE.Vector3().fromArray(positions, 3 * indices[i]);
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) volume += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
  return Math.abs(volume * scale[0] * scale[1] * scale[2]);
};

/** Volumen de la pieza que sale en el archivo tras restarle el hueco en el modo actual. */
async function exportedVolume(piece: string, hole: string, format: 'stl' | '3mf'): Promise<number> {
  const cut = await store().executeCommand({ id: 'b', command: 'boolean_operation', params: { targetId: piece, toolIds: [hole], op: 'subtract' } });
  expect(cut.ok).toBe(true);
  expect(await store().exportModel({ format, scope: 'scene', fileName: 'x' })).toBe(true);
  const file = vi.mocked(saveFileSet).mock.calls.at(-1)![0][0].data as Uint8Array;
  await resetStore();
  await store().importModelFiles([{ name: `x.${format}`, read: async () => file.slice().buffer }]);
  expect(store().objects).toHaveLength(1);
  return meshVolume(store().objects[0]);
}

describe('hueco suelto movido en armado', () => {
  beforeEach(async () => {
    await resetStore();
    useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', customBedDimensions: null, printerProfile: DEFAULT_PRINTER_PROFILES[0] });
  });

  it.each(['assembly', 'print'] as const)('en %s, un hueco que cruza dos piezas va con la que se mueve con él, aunque donde llegan perfore también a una vecina', async (layout) => {
    // El hueco cruza las dos y es de la primera, en el mismo lugar en los dos modos.
    const first = (await addBox(40, [0, 0, 0])).id;
    const second = (await addBox(40, [0, 0, 41])).id;
    const neighbour = (await addBox(40, [200, 0, 0])).id;
    const hole = (await store().createPrimitive('box', { width: 10, height: 60, depth: 30 }, { position: [0, -10, 20.5], role: 'negative' }))!.id;
    expect(byId(hole)!.holeOf).toBe(first);
    store().setLayout('assembly');
    store().setLayout(layout);
    move([200, 0, -5], second, hole);
    expect(byId(hole)!.holeOf).toBe(second);
    const place = placeOn(second, hole);
    store().setLayout(layout === 'print' ? 'assembly' : 'print');
    expectPlace(second, hole, place);
    expect(byId(neighbour)!.position).toEqual([200, 0, 0]);
  });

  it.each(['assembly', 'print'] as const)('en %s, movido con las dos piezas que perfora sigue siendo de la suya', async (layout) => {
    const pieces = [(await addBox(40, [0, 0, 0])).id, (await addBox(40, [0, 0, 41])).id];
    await addBox(40, [200, 0, 0]);
    const hole = (await store().createPrimitive('box', { width: 10, height: 60, depth: 30 }, { position: [0, -10, 20.5], role: 'negative' }))!.id;
    store().setLayout('assembly');
    // De la segunda, que no es la primera de la lista: se la apunta sacándolo y volviendo a ponerlo desde su lado.
    move([0, 0, 25], hole);
    move([0, 0, -25], hole);
    expect(byId(hole)!.holeOf).toBe(pieces[1]);
    store().setLayout(layout);
    move([200, 0, -5], ...pieces, hole);
    expect(pieces.map((p) => subtractContact(byId(p)!, byId(hole)!))).toEqual(['cuts', 'cuts']);
    expect(byId(hole)!.holeOf).toBe(pieces[1]);
  });

  const AWAY: Vec3 = [80, 0, 60];
  const ways: Array<[string, (piece: string, hole: string) => void]> = [
    ['juntos', (piece, hole) => void move(AWAY, piece, hole)],
    ['solo la pieza', (piece) => void move(AWAY, piece)],
    ['primero el hueco', (piece, hole) => { move(AWAY, hole); move(AWAY, piece); }],
    ['con un arrastre', (piece, hole) => {
      const from = [byId(piece)!, byId(hole)!];
      for (const f of [0.1, 0.5, 1]) for (const o of from) store().setObjectTransform(o.id, shifted(o, AWAY.map((v) => v * f) as Vec3));
      store().commitTransformSnapshot();
    }],
    ['con un arrastre de solo la pieza', (piece) => {
      const from = byId(piece)!;
      for (const f of [0.1, 0.5, 1]) store().setObjectTransform(piece, shifted(from, AWAY.map((v) => v * f) as Vec3));
      store().commitTransformSnapshot();
    }],
  ];
  it.each(ways)('%s: en imprimir está donde estaba y se deshace', async (_way, run) => {
    const { piece, hole } = await drilled();
    const place = placeOn(piece, hole);
    store().setLayout('assembly');
    const steps = store().past.length;
    run(piece, hole);
    const taken = store().past.length - steps;
    store().setLayout('print');
    expect(byId(piece)!.position).toEqual([0, 0, 0]);
    expectPlace(piece, hole, place);
    store().setLayout('assembly');
    expectPlace(piece, hole, place);
    expect(byId(piece)!.position).toEqual(AWAY);
    for (let i = 0; i < taken; i++) store().undo();
    store().setLayout('print');
    expect(byId(hole)!.restPose).toBeUndefined();
    expectPlace(piece, hole, place);
  });

  it('con giro, y otra vez al volver a armado', async () => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    const turn = new THREE.Matrix4().makeRotationY(0.7).setPosition(50, 5, -30);
    const turned = (o: SceneObject) => {
      const p = new THREE.Vector3(), q = new THREE.Quaternion();
      turn.clone().multiply(matrixOf(o)).decompose(p, q, new THREE.Vector3());
      const e = new THREE.Euler().setFromQuaternion(q);
      return { position: p.toArray(), rotation: [e.x, e.y, e.z] as Vec3 };
    };
    const place = placeOn(piece, hole);
    store().setObjectTransforms(new Map([piece, hole].map((id) => [byId(id)!, turned(byId(id)!)])));
    for (let visit = 0; visit < 2; visit++) {
      store().setLayout('print');
      expectPlace(piece, hole, place);
      store().setLayout('assembly');
      move([-20, 0, 12], piece, hole);
    }
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it.each([['stl', 'print'], ['3mf', 'print'], ['stl', 'assembly']] as const)('la pieza sale en %s con su hueco, restado en %s', async (format, layout) => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    store().setLayout(layout);
    expect(await exportedVolume(piece, hole, format)).toBeCloseTo(40 ** 3 - 40 * 10 * 10, 0);
  });

  it('escalar la pieza y su hueco con un arrastre deja el hueco donde lo pone la escala', async () => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    useKuraStore.setState({ selectedIds: [piece, hole] });
    const baseline = [byId(piece)!, byId(hole)!];
    for (const scale of [1.2, 1.5]) store().transformSelectionRigid({ scale }, { baseline, pivot: [100, 0, 0] });
    store().commitTransformSnapshot();
    expect(byId(piece)!.position).toEqual([-50, 0, 0]);
    expect(byId(hole)!.position).toEqual([-38, -15, -6]);
  });

  it('un hueco que sobresale de su pieza reserva su lugar: sus copias no perforan a la de al lado', async () => {
    const piece = (await addBox(40)).id;
    const hole = (await store().createPrimitive('box', { width: 100, height: 10, depth: 10 }, { position: [55, 5, 0], role: 'negative' }))!.id;
    store().setLayout('assembly');
    for (let i = 1; i <= 3; i++) {
      const copies = store().duplicateObjects([piece, hole]).map((o) => o.id);
      move([-byId(copies[0])!.position[0], 60 * i, -byId(copies[0])!.position[2]], ...copies);
    }
    store().setLayout('print');
    const solids = store().objects.filter((o) => o.role === 'solid');
    for (const h of store().objects.filter((o) => o.role === 'negative')) {
      expect(solids.filter((p) => subtractContact(p, h) === 'cuts').map((p) => p.id)).toEqual([h.holeOf]);
    }
  });

  it.each([false, true])('Dividir en armado una pieza con su hueco (bloqueado: %s): sigue en la parte que perfora, al moverla y al imprimir', async (locked) => {
    const long = (await store().createPrimitive('box', { width: 300, height: 40, depth: 40 }, { position: [0, 0, 0] }))!.id;
    const hole = (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [60, -10, 5], role: 'negative' }))!.id;
    store().updateObjectMeta(hole, { locked });
    store().setLayout('assembly');
    await store().splitObjectForBed(long, { bed: { widthMm: 220, depthMm: 220, heightMm: 250 }, plan: {}, execute: {}, dryRun: false });
    const parts = store().objects.filter((o) => o.role === 'solid').map((o) => o.id);
    expect(parts).toHaveLength(2);
    expect(parts).toContain(byId(hole)!.holeOf);
    move([0, 0, 80], ...parts);
    for (const layout of ['assembly', 'print'] as const) {
      store().setLayout(layout);
      expect(parts.filter((id) => subtractContact(byId(id)!, byId(hole)!) === 'cuts')).toEqual([byId(hole)!.holeOf]);
    }
  });

  it('alinear la pieza y su hueco por el borde donde el hueco sobresale los deja alineados', async () => {
    const piece = (await addBox(40, [0, 0, 0])).id;
    const hole = (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [18, -10, 0], role: 'negative' }))!.id;
    store().setLayout('assembly');
    const xs = () => [byId(piece)!, byId(hole)!].map((o) => Math.round(o.position[0]));
    const align = () => store().executeCommand({ id: 'a', command: 'align_objects', params: { objectIds: [piece, hole], mode: 'maxX' } });
    for (let i = 0; i < 2; i++) {
      expect(await align()).toMatchObject({ ok: true });
      expect(xs()).toEqual([3, 18]);
    }
  });

  it('reflejar en armado solo la pieza se lleva su hueco, y también se ve al imprimir', async () => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move([20, 0, 30], piece);
    const cut = await cutVolume(byId(piece)!);
    expect(cut).toBeLessThan(63_900);
    expect(await store().applyPattern({ kind: 'mirror', ids: [piece], union: false, spec: { axis: 'x', base: 'bed', offsetMm: 60, keepOriginal: false } })).not.toBeNull();
    expect(byId(piece)!.position[0]).toBeCloseTo(100, 3);
    expect(byId(hole)!.position[0]).toBeCloseTo(92, 3);
    for (const layout of ['assembly', 'print'] as const) {
      store().setLayout(layout);
      expect(await cutVolume(byId(piece)!)).toBeCloseTo(cut, 1);
    }
  });

  it('corregir solo el hueco en armado se ve igual en imprimir', async () => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    move([-6, 0, 3], hole);
    const place = placeOn(piece, hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it('un hueco puesto en armado sobre una pieza movida la acompaña', async () => {
    const piece = (await addBox(40)).id;
    store().setLayout('assembly');
    move(AWAY, piece);
    const hole = (await addBox(10, [82, 0, 55], { role: 'negative' })).id;
    const place = placeOn(piece, hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it.each([1, 2])('Patrón y Duplicar llevan el hueco de cada copia (%i placas)', async (plates) => {
    for (let i = 1; i < plates; i++) store().createPlate();
    const { piece, hole } = await drilled();
    const place = placeOn(piece, hole);
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    const copies = store().duplicateObjects([piece, hole]).map((o) => o.id);
    const reply = await store().executeCommand({ id: 'p', command: 'pattern_linear', params: { ids: [piece, hole], count: 3, axis: 'y', distanceMm: 45 } });
    copies.push(...(reply.result as { createdIds: string[] }).createdIds);
    expect(copies).toHaveLength(6);
    store().setLayout('print');
    for (let i = 0; i < copies.length; i += 2) expectPlace(copies[i], copies[i + 1], place);
    expectPlace(piece, hole, place);
  });

  it.each([
    ['pattern_linear', { count: 3, axis: 'x', distanceMm: 18 }],
    ['mirror_object', { plane: 'yz', at: 'bed', offsetMm: 80, keepOriginal: true }],
  ] as const)('las copias de solo el hueco (%s) siguen a la pieza que perforan', async (command, params) => {
    const piece = (await addBox(60, [0, 0, 0])).id;
    store().setLayout('assembly');
    move(AWAY, piece);
    const hole = (await addBox(10, [62, 0, 60], { role: 'negative' })).id;
    const reply = await store().executeCommand({ id: 'p', command, params: { ids: [hole], ...params } });
    expect(reply.ok).toBe(true);
    const holes = store().objects.filter((o) => o.role === 'negative').map((o) => o.id);
    expect(holes.length).toBeGreaterThan(1);
    const places = holes.map((id) => placeOn(piece, id));
    store().setLayout('print');
    holes.forEach((id, i) => expectPlace(piece, id, places[i]));
  });

  it('una malla densa que el hueco no toca no le impide seguir a su pieza', async () => {
    const { piece, hole } = await drilled();
    const dense = (await addBox(40, [100, 0, 100])).id;
    const { attributes, index } = new THREE.SphereGeometry(60, 256, 130);
    const mesh = { positions: new Float32Array(attributes.position.array), indices: new Uint32Array(index!.array) };
    expect(mesh.indices.length / 3).toBeGreaterThan(50_000);
    useKuraStore.setState({ objects: store().objects.map((o) => (o.id === dense ? { ...o, mesh: { ...o.mesh, ...mesh } } : o)) });
    const place = placeOn(piece, hole);
    store().setLayout('assembly');
    move([45, 45, 45], piece, hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it('movido antes que su pieza a un lugar que en imprimir ocupa otra, vuelve con la suya', async () => {
    const { piece, hole } = await drilled();
    const other = (await addBox(40, [80, 0, 0], { name: 'Otra' })).id;
    const place = placeOn(piece, hole);
    store().setLayout('assembly');
    move([0, 0, 200], other);
    move([80, 0, 0], hole);
    move([80, 0, 0], piece);
    expectPlace(piece, hole, place);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it.each([
    ['restar', 'subtract', 40 ** 3 - 40 * 6 * 6], ['unir', 'union', 2 * 40 ** 3], ['combinar', null, 2 * 40 ** 3],
  ] as const)('%s en armado con otro hueco pendiente: ese hueco sigue en la pieza y sale con ella', async (_name, op, solid) => {
    const { piece, hole } = await drilled();
    const other = op === 'subtract'
      ? (await store().createPrimitive('box', { width: 6, height: 60, depth: 6 }, { position: [-10, -10, 8], role: 'negative' }))!.id
      : (await addBox(40, [-60, 0, 0])).id;
    store().setLayout('assembly');
    if (op !== 'subtract') move([20, 0, 0], other);
    move(AWAY, piece, hole, other);
    const reply = await store().executeCommand(op
      ? { id: 'b', command: 'boolean_operation', params: { targetId: piece, toolIds: [other], op } }
      : { id: 'b', command: 'combine_objects', params: { ids: [piece, other] } });
    expect(reply.error).toBeUndefined();
    store().setLayout('print');
    const result = store().objects.find((o) => o.role === 'solid')!.id;
    expect(await exportedVolume(result, hole, 'stl')).toBeCloseTo(solid - 40 * 10 * 10, 0);
  });

  it('el original de un Patrón conserva su hueco, y también tras restarle otro en armado', async () => {
    const { piece, hole } = await drilled();
    const other = (await store().createPrimitive('box', { width: 6, height: 60, depth: 6 }, { position: [-10, -10, 8], role: 'negative' }))!.id;
    const place = placeOn(piece, hole);
    store().setLayout('assembly');
    move(AWAY, piece, hole, other);
    await store().executeCommand({ id: 'p', command: 'pattern_linear', params: { ids: [piece, hole], count: 4, axis: 'x', distanceMm: 60 } });
    store().setLayout('print');
    expectPlace(piece, hole, place);
    store().setLayout('assembly');
    const before = new Set(store().objects.map((o) => o.id));
    const reply = await store().executeCommand({ id: 'b', command: 'boolean_operation', params: { targetId: piece, toolIds: [other], op: 'subtract' } });
    expect(reply.error).toBeUndefined();
    store().setLayout('print');
    const result = store().objects.find((o) => o.role === 'solid' && !before.has(o.id))!.id;
    expectPlace(result, hole, place);
  });

  it.each(['parche', 'arrastre'])('llevado por el aire a la unión de dos piezas queda donde se dejó (%s)', async (way) => {
    await addBox(40);
    const other = (await addBox(40, [100, 0, 0])).id;
    store().setLayout('assembly');
    move([-60, 0, 0], other);
    const hole = (await addBox(10, [0, 0, 150], { role: 'negative' })).id;
    if (way === 'parche') move([20, 0, -150], hole);
    else {
      store().setObjectTransform(hole, { position: [10, 0, 90] });
      store().setObjectTransform(hole, { position: [20, 0, 0] });
      store().commitTransformSnapshot();
    }
    store().setLayout('print');
    expect(byId(hole)!.position).toEqual([20, 0, 0]);
  });

  it('corrido hasta tocar también la pieza vecina sigue con la suya', async () => {
    const { piece, hole } = await drilled();
    const other = (await addBox(40, [200, 0, 0])).id;
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    move([-80, 0, 60], other);
    move([12, 0, 0], hole);
    const place = placeOn(piece, hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it.each([['el hueco', false], ['una copia', true]])('%s sacado de su pieza queda en imprimir igual de lejos de ella', async (_name, copied) => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    const out = copied ? store().duplicateObjects([hole])[0].id : hole;
    move([0, 0, -120], out);
    const place = placeOn(piece, out);
    store().setLayout('print');
    expectPlace(piece, out, place);
  });

  it.each([
    ['agrupar después de correr la pieza', true, 0, 8],
    ['correr además el hueco dentro del grupo', true, -17, -9],
    ['agrupar un hueco creado en armado', false, 0, 0],
  ] as const)('%s: el hueco queda en imprimir como en armado', async (_name, together, slide, x) => {
    const made = together ? await drilled() : { piece: (await addBox(40)).id, hole: '' };
    store().setLayout('assembly');
    move(AWAY, ...[made.piece, made.hole].filter(Boolean));
    const hole = made.hole || (await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [80, -10, 56], role: 'negative' }))!.id;
    move([5, 0, 0], made.piece);
    store().groupObjects([made.piece, hole]);
    move([slide, 0, 0], hole);
    const apart = () => byId(hole)!.position[0] - byId(made.piece)!.position[0];
    expect(apart()).toBeCloseTo(x, 6);
    store().setLayout('print');
    expect(apart()).toBeCloseTo(x, 6);
  });

  it('agrupado con otra pieza sigue a la que perfora, y el proyecto se guarda y se abre igual', async () => {
    const { piece, hole } = await drilled();
    const other = (await addBox(40, [200, 0, 0])).id;
    store().setLayout('assembly');
    move(AWAY, other);
    store().groupObjects([other, hole]);
    const place = placeOn(piece, hole);
    const settled = poses();
    const bytes = encodeProjectImage(captureProject(store()));
    await resetStore();
    expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes }))).toBe(true);
    expect(poses()).toEqual(settled);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  const lock = (id: string) => store().updateObjectMeta(id, { locked: true });
  it('bloquear en armado un hueco que llevaba su grupo no le quita su lugar en la pieza', async () => {
    const { piece, hole } = await drilled();
    store().groupObjects([piece, hole]);
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    const place = placeOn(piece, hole);
    lock(hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it('un hueco agrupado y bloqueado no se mueve en imprimir aunque su pieza se vaya', async () => {
    const { piece, hole } = await drilled();
    const at = byId(hole)!.position;
    store().groupObjects([piece, hole]);
    lock(hole);
    store().setLayout('assembly');
    move(AWAY, piece);
    move([0, 0, 20], piece);
    // El candado protege su lugar en la pieza: en armado va con ella.
    expect(byId(hole)!.position).toEqual([at[0] + 80, at[1], at[2] + 80]);
    store().setLayout('print');
    expect(byId(hole)!.position).toEqual(at);
  });

  it('duplicar una pieza espejada con su hueco lleva el hueco de la copia', async () => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    const reply = await store().executeCommand({ id: 'e', command: 'mirror_object', params: { ids: [piece, hole], plane: 'yz', at: 'bed', offsetMm: 60, keepOriginal: true } });
    expect(reply.ok).toBe(true);
    const [copy, copiedHole] = store().duplicateObjects([piece, hole]).map((o) => o.id);
    const place = placeOn(copy, copiedHole);
    store().setLayout('print');
    expectPlace(copy, copiedHole, place);
  });

  it('entre dos piezas, conserva la pose que le dio Patrón', async () => {
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    const reply = await store().executeCommand({ id: 'p', command: 'pattern_linear', params: { ids: [piece, hole], count: 2, axis: 'x', distanceMm: 12 } });
    const [copy, copiedHole] = (reply.result as { createdIds: string[] }).createdIds;
    const place = placeOn(copy, copiedHole);
    store().setLayout('print');
    expectPlace(copy, copiedHole, place);
  });

  it('si su pieza se va sola, la sigue a ella y no a otra que se había movido igual', async () => {
    const other = (await addBox(40, [-100, 0, 0])).id;
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, other, piece, hole);
    move([0, 0, 80], piece);
    const place = placeOn(piece, hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it('llevado de su pieza a dos que en imprimir están separadas, queda junto a una de ellas', async () => {
    const { piece, hole } = await drilled();
    const [first, second] = [(await addBox(40, [200, 0, 0])).id, (await addBox(40, [0, 0, 200])).id];
    store().setLayout('assembly');
    move(AWAY, piece, hole);
    move([-20, 0, 100], first);
    move([190, 0, -100], second);
    move([97, 0, 44], hole);
    const place = placeOn(first, hole);
    store().setLayout('print');
    expectPlace(first, hole, place);
  });

  it('sin su pieza no pasa a otra que se había movido con ellos: queda igual en los dos modos', async () => {
    const other = (await addBox(40, [-100, 0, 0])).id;
    const { piece, hole } = await drilled();
    store().setLayout('assembly');
    move(AWAY, other, piece, hole);
    store().deleteObjects([piece]);
    const at = byId(hole)!.position;
    store().setLayout('print');
    expect(byId(hole)!.position).toEqual(at);
  });

  it('una pieza convertida en hueco conserva su lugar en imprimir', async () => {
    const piece = (await addBox(40)).id;
    store().setLayout('assembly');
    move(AWAY, piece);
    store().updateObjectMeta(piece, { role: 'negative' });
    store().setLayout('print');
    expect(byId(piece)!.position).toEqual([0, 0, 0]);
  });

  it('un proyecto viejo guardado en armado, con el hueco lejos de su pieza al imprimir, se abre con él en su lugar', async () => {
    const { piece, hole } = await drilled();
    const place = placeOn(piece, hole);
    store().setLayout('assembly');
    // Un archivo hecho antes de este cambio: no dice de qué pieza es el hueco, que tiene otra pose de impresión que la que tendría hoy.
    useKuraStore.setState({ objects: store().objects.map((o) => (o.id === hole ? { ...o, holeOf: undefined, restPose: { position: [70, 0, 70], rotation: [0, 0, 0] } } : o)) });
    const seen = store().objects.map((o) => o.position);
    const bytes = encodeProjectImage(captureProject(store()));
    await resetStore();
    expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes }))).toBe(true);
    expect(store().objects.map((o) => o.position)).toEqual(seen);
    expect(hasProjectChanged(store().savedProject!, store())).toBe(false);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  it('entre su pieza y un agregado en el mismo lugar, sigue a su pieza', async () => {
    const patch = { metadata: { addon: true } };
    const other = (await addBox(40, [200, 0, 0])).id;
    const piece = (await addBox(40)).id;
    store().setLayout('assembly');
    move([-120, 0, 60], other);
    useKuraStore.setState({ objects: store().objects.map((o) => (o.id === other ? { ...o, ...patch } as unknown as SceneObject : o)) });
    move(AWAY, piece);
    const hole = (await addBox(10, [82, 0, 55], { role: 'negative' })).id;
    const place = placeOn(piece, hole);
    store().setLayout('print');
    expectPlace(piece, hole, place);
  });

  describe('lo que queda como estaba', () => {
    it('mover solo la pieza no cambia nada en imprimir, aunque siga perforada o llegue otra al hueco', async () => {
      const { piece, hole } = await drilled();
      const other = (await addBox(40, [100, 0, 0], { name: 'Otra' })).id;
      const before = byId(hole)!.position;
      store().setLayout('assembly');
      move([5, 0, 5], piece);
      move(AWAY, piece);
      move([-100, 0, 0], other);
      store().setLayout('print');
      expect(byId(hole)!.position).toEqual(before);
      expect(byId(piece)!.position).toEqual([0, 0, 0]);
    });

    it('un hueco que nadie llevaba está igual en los dos modos', async () => {
      const { hole } = await drilled();
      store().setLayout('assembly');
      move([90, 0, 0], hole);
      const { position, rotation } = byId(hole)!;
      store().setLayout('print');
      expect(byId(hole)!).toMatchObject({ position, rotation });
    });

    it('al borrar en armado la pieza que perforaba, el hueco queda igual en los dos modos', async () => {
      const { piece, hole } = await drilled();
      store().setLayout('assembly');
      move(AWAY, piece, hole);
      const at = byId(hole)!.position;
      store().deleteObjects([piece]);
      store().setLayout('print');
      expect(byId(hole)!.position).toEqual(at);
    });

    it('un hueco puesto en el aire en armado y movido después en imprimir se mueve en los dos modos', async () => {
      const { hole } = await drilled();
      store().setLayout('assembly');
      move([90, 0, 0], hole);
      store().setLayout('print');
      move([0, 0, 30], hole);
      const at = byId(hole)!.position;
      store().setLayout('assembly');
      expect(byId(hole)!.position).toEqual(at);
    });

    it('un hueco que alcanza a otra pieza sigue en la suya, que no se movió', async () => {
      const { piece, hole } = await drilled();
      const other = (await addBox(40, [100, 0, 0], { name: 'Otra' })).id;
      store().setLayout('assembly');
      move([-70, 0, 0], other);
      move([0, 0, 5], hole);
      const at = byId(hole)!.position;
      store().setLayout('print');
      expect(byId(hole)!.position).toEqual(at);
      expect(byId(piece)!.position).toEqual([0, 0, 0]);
    });

    it('apoyado justo sobre otra pieza sigue a la que perfora', async () => {
      const piece = (await addBox(40, [0, 0, 0])).id;
      const table = (await addBox(40, [100, 0, 0])).id;
      const hole = (await store().createPrimitive('box', { width: 10, height: 40, depth: 10 }, { position: [5, 0, 5], role: 'negative' }))!.id;
      const place = placeOn(piece, hole);
      store().setLayout('assembly');
      move([100, 40, 0], piece, hole);
      expect(byId(table)!.position).toEqual([100, 0, 0]);
      store().setLayout('print');
      expectPlace(piece, hole, place);
    });

    it('cancelar un arrastre, deshacer, rehacer y abrir reponen las mismas poses', async () => {
      const { piece, hole } = await drilled();
      store().setLayout('assembly');
      move(AWAY, piece, hole);
      move([5, 0, 5], piece);
      const settled = poses();
      for (const id of [hole, piece]) store().setObjectTransform(id, shifted(byId(id)!, [3, 0, 3]));
      store().cancelTransformSnapshot();
      expect(poses()).toEqual(settled);
      move([12, 0, 0], hole);
      const moved = poses();
      store().undo();
      expect(poses()).toEqual(settled);
      store().redo();
      expect(poses()).toEqual(moved);
      const file = decodeProject(encodeProjectImage(captureProject(store())));
      expect(file.objects.map((o) => [o.id, o.position, o.rotation, o.restPose])).toEqual(moved);
    });
  });

  describe('de quién es', () => {
    const owner = (hole: string) => byId(hole)!.holeOf;
    /** Dos piezas que se cruzan en armado y están lejos al imprimir; el hueco nació en la primera y cruza las dos. */
    async function shared() {
      const { piece, hole } = await drilled();
      const other = (await addBox(40, [150, 0, 0])).id;
      store().setLayout('assembly');
      move([-125, 0, 0], other);
      return { piece, hole, other };
    }
    const unchanged: Array<[string, (ids: { piece: string; hole: string; other: string }) => void]> = [
      ['ocultar la pieza', ({ piece }) => store().updateObjectMeta(piece, { visible: false })],
      ['ocultar el hueco', ({ hole }) => store().updateObjectMeta(hole, { visible: false })],
      ['bloquear la pieza', ({ piece }) => store().updateObjectMeta(piece, { locked: true })],
      ['bloquear el hueco', ({ hole }) => store().updateObjectMeta(hole, { locked: true })],
      ['agruparlo con la otra', ({ hole, other }) => void store().groupObjects([hole, other])],
      ['cambiar de vista', () => { store().setLayout('print'); store().setLayout('assembly'); }],
      ['deshacer y rehacer', ({ other }) => { move([0, 0, 90], other); store().undo(); store().redo(); store().undo(); }],
      ['cancelar un arrastre', ({ hole }) => { store().setObjectTransform(hole, { position: [40, -10, 0] }); store().cancelTransformSnapshot(); }],
    ];
    it.each(unchanged)('%s no lo cambia, ni su lugar al imprimir', async (_name, act) => {
      const ids = await shared();
      const [seen, rest] = [byId(ids.hole)!.position, byId(ids.hole)!.restPose];
      expect(owner(ids.hole)).toBe(ids.piece);
      act(ids);
      expect(owner(ids.hole)).toBe(ids.piece);
      expect(byId(ids.hole)).toMatchObject({ position: seen });
      expect(byId(ids.hole)!.restPose).toEqual(rest);
      // Tampoco con el cambio siguiente, aunque siga cruzando las dos.
      if (!byId(ids.hole)!.locked) move([1, 0, 1], ids.hole);
      else move([0, 0, 1], ids.other);
      expect(owner(ids.hole)).toBe(ids.piece);
    });

    it('deshacer o cancelar un movimiento que trajo la pieza hasta su hueco apartado no lo arrastra', async () => {
      const { piece, hole } = await drilled();
      store().setLayout('assembly');
      move([0, 0, 100], hole);
      const apart = poses();
      move([0, 0, 100], piece);
      store().undo();
      expect(poses()).toEqual(apart);
      store().redo();
      store().undo();
      expect(poses()).toEqual(apart);
      store().setObjectTransform(piece, { position: [0, 0, 100] });
      store().cancelTransformSnapshot();
      expect(poses()).toEqual(apart);
      expect(owner(hole)).toBe(piece);
    });

    it('cambiar de vista no le da pieza al que no tenía', async () => {
      const piece = (await addBox(40)).id;
      const hole = (await addBox(10, [100, 5, 0], { role: 'negative' })).id;
      store().setLayout('assembly');
      useKuraStore.setState({ objects: store().objects.map((o) => (o.id === piece ? { ...o, restPose: { position: [100, 0, 0], rotation: [0, 0, 0] } } : o)) });
      expect(owner(hole)).toBeNull();
      store().setLayout('print');
      expect(subtractContact(byId(piece)!, byId(hole)!)).toBe('cuts');
      for (const patch of [{ name: 'otra' }, { visible: false }, { locked: true }]) {
        store().updateObjectMeta(piece, patch);
        expect(owner(hole)).toBeNull();
      }
      store().setLayout('assembly');
      expect(byId(hole)!.position).toEqual([100, 5, 0]);
    });

    it('en un arrastre el hueco acompaña cuadro a cuadro a su pieza, y lo que cruza en el camino no se lo lleva', async () => {
      const { piece, hole, other } = await shared();
      const place = placeOn(piece, hole);
      for (const z of [10, 25, 80]) {
        store().setObjectTransform(piece, { position: [0, 0, z] });
        expectPlace(piece, hole, place);
      }
      store().commitTransformSnapshot();
      expect(owner(hole)).toBe(piece);
      store().setObjectTransform(other, { position: [8, 0, 80] });
      store().setObjectTransform(other, { position: [150, 0, 80] });
      store().commitTransformSnapshot();
      expect(owner(hole)).toBe(piece);
    });

    it('un arrastre que lo deja en otra pieza se la da al soltar, y se deshace en un paso', async () => {
      const { piece, hole } = await drilled();
      const other = (await addBox(40, [150, 0, 0])).id;
      store().setLayout('assembly');
      move([0, 0, 60], other);
      const before = poses();
      store().setObjectTransform(hole, { position: [150, -10, 40] });
      store().setObjectTransform(hole, { position: [150, -10, 60] });
      expect(owner(hole)).toBe(piece);
      store().commitTransformSnapshot();
      expect(owner(hole)).toBe(other);
      store().setLayout('print');
      expect(byId(hole)!.position).toEqual([150, -10, 0]);
      store().undo();
      expect(poses()).toEqual(before);
      expect(owner(hole)).toBe(piece);
    });

    it('un paso del historial que venía en el archivo recupera la pieza al deshacer hasta él', async () => {
      const { piece, hole } = await drilled();
      const place = placeOn(piece, hole);
      store().setLayout('assembly');
      move(AWAY, piece);
      const settled = poses();
      move([0, 0, 40], piece);
      const bytes = encodeProjectImage(captureProject(store()));
      await resetStore();
      expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes }))).toBe(true);
      expect(owner(hole)).toBe(piece);
      store().undo();
      expect(poses()).toEqual(settled);
      expect(owner(hole)).toBe(piece);
      move(AWAY, piece);
      store().setLayout('print');
      expectPlace(piece, hole, place);
    });

    it('deshacer y rehacer tras abrir un archivo no lo deja como modificado', async () => {
      const { piece } = await drilled();
      store().setLayout('assembly');
      move(AWAY, piece);
      move([0, 0, 40], piece);
      const bytes = encodeProjectImage(captureProject(store()));
      await resetStore();
      expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes }))).toBe(true);
      const dirty = () => hasProjectChanged(store().savedProject!, store());
      expect(dirty()).toBe(false);
      store().undo();
      expect(dirty()).toBe(true);
      store().redo();
      expect(dirty()).toBe(false);
    });
  });

  describe('pilas de copias', () => {
    const ways = (['Patrón', 'Duplicar'] as const).flatMap((by) => [2, 3, 4].flatMap((n) => [false, true].flatMap((grouped) => [false, true].map((remove) => [by, n, grouped, remove] as const))));
    it.each(ways)('%s, de %i (agrupada: %s, sin la de abajo: %s): cada pieza se imprime con su hueco', async (by, count, grouped, remove) => {
      const { piece, hole } = await drilled();
      const pairs = [[piece, hole]];
      if (grouped) store().groupObjects(pairs[0]);
      store().setLayout('assembly');
      if (by === 'Patrón') {
        const reply = await store().executeCommand({ id: 'p', command: 'pattern_linear', params: { ids: [piece, hole], count, axis: 'z', distanceMm: 40 } });
        const ids = (reply.result as { createdIds: string[] }).createdIds;
        while (ids.length > 0) pairs.push(ids.splice(0, 2));
      }
      while (pairs.length < count) {
        const copies = store().duplicateObjects(pairs.at(-1)!).map((o) => o.id);
        const [below, copy] = [byId(pairs.at(-1)![0])!, byId(copies[0])!];
        move(copy.position.map((v, i) => below.position[i] + (i === 1 ? 40 : 0) - v) as Vec3, ...copies);
        pairs.push(copies);
      }
      expect(pairs.map(([p]) => byId(p)!.position[1])).toEqual(pairs.map((_, i) => 40 * i));
      if (remove) store().deleteObjects([pairs.shift()![0]]);
      store().setLayout('print');
      for (const [p] of pairs) expect(await cutVolume(byId(p)!)).toBeCloseTo(40 ** 3 - 40 * 10 * 10, 0);
    });
  });
});
