/**
 * @file src/store/__tests__/looseHoleDrag.store.test.ts
 * @description Un hueco suelto en un arrastre en armado que pasa por su punto de partida o termina en él: la pieza y su hueco
 * vuelven juntos, y así sale al imprimir. También que cancelar, deshacer y rehacer reponen lo que un proyecto viejo traía.
 * Lo demás de los huecos en la app: `looseHoleInAssembly.store.test.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { decodeProject, encodeProjectImage } from '../../project/projectCodec';
import { DEFAULT_PRINTER_PROFILES, type SceneObject, type Vec3 } from '../../types/kura';
import { captureProject } from '../projectDocument';
import { useKuraStore } from '../useKuraStore';
import { addBox, byId, resetStore, store } from './storeTestUtils';

type Pose = Pick<SceneObject, 'position' | 'rotation' | 'scale'>;
const poseOf = ({ position, rotation, scale }: SceneObject): Pose => ({ position: [...position], rotation: [...rotation], scale: [...scale] });
const poses = () => store().objects.map((o) => [o.id, o.position, o.rotation, o.scale, o.restPose, o.holeOf]);
const shift = (id: string, d: Vec3) => store().setObjectTransforms(new Map([[byId(id)!, { position: byId(id)!.position.map((v, i) => v + d[i]) as Vec3 }]]));

beforeEach(async () => {
  await resetStore();
  useKuraStore.setState({ plates: [], activePlateId: null, groups: [], layout: 'print', customBedDimensions: null, printerProfile: DEFAULT_PRINTER_PROFILES[0] });
});

/** Cubo de 40 mm en `x` con un hueco suelto que lo atraviesa. */
async function drilled(x = 0) {
  const piece = (await addBox(40, [x, 0, 0])).id;
  const hole = await store().createPrimitive('box', { width: 10, height: 60, depth: 10 }, { position: [x + 8, -10, -4], role: 'negative' });
  return [piece, hole!.id];
}

describe('un arrastre que vuelve a su punto de partida', () => {
  /** Un cuadro del manipulador: escribe la pose completa de cada objeto que lleva, uno por uno. */
  const frame = (from: ReadonlyMap<string, Pose>, d: Vec3, turn = 0) => from.forEach((p, id) => store().setObjectTransform(id, {
    position: p.position.map((v, i) => v + d[i]) as Vec3, rotation: [p.rotation[0], p.rotation[1] + turn, p.rotation[2]], scale: [...p.scale],
  }));
  const baseline = (ids: string[]) => new Map(ids.map((id) => [id, poseOf(byId(id)!)]));

  const carried: Array<[string, (piece: string, hole: string) => string[]]> = [
    ['solo la pieza', (piece) => [piece]],
    ['la pieza y luego su hueco', (piece, hole) => [piece, hole]],
    ['el hueco y luego su pieza', (piece, hole) => [hole, piece]],
  ];
  const setups: Array<[string, (piece: string, hole: string) => void]> = [
    ['recién hecha', () => {}],
    ['ya movida en armado', (piece) => void shift(piece, [35, 0, 60])],
    ['con el hueco bloqueado', (_piece, hole) => store().updateObjectMeta(hole, { locked: true })],
    ['agrupada con su hueco', (piece, hole) => void store().groupObjects([piece, hole])],
    ['girada y fuera del origen', (piece, hole) => {
      const turned = { rotation: [0.3, 0.7, -0.2] as Vec3 };
      store().setObjectTransforms(new Map([[byId(piece)!, { ...turned, position: [-35, 12, 48] as Vec3 }]]));
      expect(byId(hole)!.position).not.toEqual([8, -10, -4]);
    }],
  ];
  describe.each(setups)('%s', (_setup, prepare) => {
    it.each(carried)('llevando %s, todo queda como al empezar', async (_what, idsOf) => {
      const [piece, hole] = await drilled();
      store().setLayout('assembly');
      prepare(piece, hole);
      const start = poses();
      for (const [d, turn] of [[[30, 0, 0], 0], [[0, 0, 0], 0.5], [[-20, 10, 15], 1]] as Array<[Vec3, number]>) {
        const from = baseline(idsOf(piece, hole));
        frame(from, d, turn);
        frame(from, [0, 0, 0]);
        expect(poses()).toEqual(start);
        // Otro cambio con el arrastre abierto no lo saca de ahí.
        store().updateObjectMeta(piece, { name: 'Pieza' });
        expect(poses()).toEqual(start);
        store().commitTransformSnapshot();
        expect(poses()).toEqual(start);
      }
      store().setLayout('print');
      expect(byId(piece)!.position).toEqual([0, 0, 0]);
      byId(hole)!.position.forEach((v, i) => expect(v).toBeCloseTo([8, -10, -4][i], 9));
    });
  });

  it('varias idas y vueltas en un mismo arrastre, y después deshacer, rehacer y cancelar otro', async () => {
    const [piece, hole] = await drilled();
    store().setLayout('assembly');
    const start = poses();
    const from = baseline([piece]);
    for (const x of [30, 0, -12, 0, 45, 0]) frame(from, [x, 0, 0], x / 50);
    expect(poses()).toEqual(start);
    store().commitTransformSnapshot();
    shift(piece, [0, 0, 70]);
    const moved = poses();
    store().undo();
    expect(poses()).toEqual(start);
    store().undo();
    expect(poses()).toEqual(start);
    store().redo();
    store().redo();
    expect(poses()).toEqual(moved);
    const again = baseline([piece]);
    for (const x of [30, 0, 15]) frame(again, [x, 0, 0]);
    store().cancelTransformSnapshot();
    expect(poses()).toEqual(moved);
    expect(byId(hole)!.position).toEqual([8, -10, 66]);
  });

  it.each(carried)('escalar llevando %s y volver al tamaño del inicio deja todo como estaba', async (_what, idsOf) => {
    const [piece, hole] = await drilled();
    store().setLayout('assembly');
    shift(piece, [20, 0, 30]);
    const start = poses();
    const from = baseline(idsOf(piece, hole));
    for (const k of [1.5, 0.6, 1]) {
      from.forEach((p, id) => store().setObjectTransform(id, { position: p.position.map((v) => v * k) as Vec3, scale: p.scale.map((v) => v * k) as Vec3 }));
    }
    expect(poses()).toEqual(start);
    store().commitTransformSnapshot();
    expect(poses()).toEqual(start);
  });

  it('pasar por el inicio y seguir no lo deja atrás', async () => {
    const [piece, hole] = await drilled();
    store().setLayout('assembly');
    const from = baseline([piece]);
    for (const x of [12, 0, -25]) frame(from, [x, 0, 0]);
    store().commitTransformSnapshot();
    expect(byId(hole)!.position).toEqual([-17, -10, -4]);
  });

  it('con dos piezas, cada hueco vuelve con la suya', async () => {
    const ids = [...await drilled(), ...await drilled(90)];
    store().setLayout('assembly');
    const start = poses();
    const from = baseline([ids[0], ids[2]]);
    frame(from, [0, 0, 50]);
    frame(from, [0, 0, 0]);
    store().commitTransformSnapshot();
    expect(poses()).toEqual(start);
  });

  it('arrastrar solo el hueco lo deja donde se suelta: su pieza no se movió', async () => {
    const [piece, hole] = await drilled();
    store().setLayout('assembly');
    const from = baseline([hole]);
    frame(from, [3, 0, 0]);
    store().updateObjectMeta(piece, { name: 'Pieza' });
    expect(byId(hole)!.position).toEqual([11, -10, -4]);
    store().commitTransformSnapshot();
    expect(byId(hole)!.position).toEqual([11, -10, -4]);
  });

  it('en imprimir la pieza va y vuelve sin tocar su hueco', async () => {
    const [piece, hole] = await drilled();
    const from = baseline([piece]);
    frame(from, [30, 0, 0]);
    expect(byId(hole)!.position).toEqual([8, -10, -4]);
    frame(from, [0, 0, 0]);
    store().commitTransformSnapshot();
    expect(byId(hole)!.position).toEqual([8, -10, -4]);
  });
});

it('cancelar, deshacer y rehacer reponen el lugar que un proyecto viejo traía al imprimir', async () => {
  const [piece, hole] = await drilled();
  store().setLayout('assembly');
  // Un archivo anterior: al imprimir el hueco perfora su pieza y en armado quedó lejos de ella.
  useKuraStore.setState({ objects: store().objects.map((o) => (o.id === hole ? { ...o, position: [8, -10, 100] as Vec3, restPose: { position: [8, -10, -4], rotation: [0, 0, 0] } } : o)) });
  const bytes = encodeProjectImage(captureProject(store()));
  expect(decodeProject(bytes).objects).toHaveLength(2);
  await resetStore();
  expect(await store().openProject(async () => ({ name: 'x.kongroth', bytes }))).toBe(true);
  const opened = poses();
  expect(byId(hole)!.restPose?.position).toEqual([8, -10, -4]);
  // La pieza llega a su hueco: desde ahí se imprimen como se ven juntos.
  store().setObjectTransform(piece, { position: [0, 0, 100] });
  expect(byId(hole)!.restPose?.position).not.toEqual([8, -10, -4]);
  store().cancelTransformSnapshot();
  expect(poses()).toEqual(opened);
  shift(piece, [0, 0, 100]);
  const joined = poses();
  store().undo();
  expect(poses()).toEqual(opened);
  store().redo();
  expect(poses()).toEqual(joined);
});
