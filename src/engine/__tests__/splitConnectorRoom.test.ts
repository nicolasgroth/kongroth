/**
 * @file src/engine/__tests__/splitConnectorRoom.test.ts
 * @description Registro global de conectores (`ConnectorRoom`) y cierre seguro del armado
 * (`settleAssembly`) de "dividir para imprimir": un conector no se acepta si deja menos de la pared
 * mínima contra los de otras uniones o contra el exterior; con firmeza activa el cubo de 440 sigue
 * reforzado pero sin choques; y `fix.applied` solo es verdadero si el informe final queda armable.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { initManifoldEngine, manifoldToMeshData } from '../manifoldKernel';
import { normalizeMeshToBed } from '../primitives';
import { executeBedSplitGeometry, planBedSplit, type SplitConnectorOptions } from '../split';
import { connectorClashes } from '../split/assemblyConnectors';
import type { SplitBody } from '../split/splitBodies';
import { ConnectorRoom } from '../split/splitConnectorRoom';
import { TiltRooms } from '../split/splitTiltedJoint';
import { makeObject } from './geometryTestUtils';

let w: ManifoldToplevel;
beforeAll(async () => {
  w = await initManifoldEngine();
});

const body = (id: number, m: ReturnType<ManifoldToplevel['Manifold']['cube']>): SplitBody =>
  ({ id, cell: [0, 0, 0], code: `P${id}`, m, adds: [], subs: [], labels: [] });

const cube440 = () => {
  const m = w.Manifold.cube([440, 440, 440], true);
  const obj = makeObject('cubo', normalizeMeshToBed(manifoldToMeshData(m)), { position: [0, -220, 0] });
  m.delete();
  return obj;
};

describe('ConnectorRoom', () => {
  const dowel: SplitConnectorOptions = { type: 'dowel', size: 4, depth: 10, tolerance: 0.2, count: 1 };

  it('rechaza un conector que pisa uno de otra unión y acepta uno lejano o de la misma unión', () => {
    const low = body(0, w.Manifold.cube([200, 100, 200], true).translate([0, 50, 0]));
    const high = body(1, w.Manifold.cube([200, 100, 200], true).translate([0, 150, 0]));
    const room = new ConnectorRoom();
    const first = room.capsulesFor('1', 'y', 100, dowel, [[0, 100, 0]], low, high);
    expect(room.check(first, low, high)).toEqual([true]);
    room.add(first);
    // A 6 mm de eje a eje: dos radios de 4,2 se pisan
    const near = room.capsulesFor('2', 'y', 100, dowel, [[6, 100, 0]], low, high);
    expect(room.check(near, low, high)).toEqual([false]);
    // La misma unión no se compara consigo (su separación la da la ubicación)
    const same = room.capsulesFor('1', 'y', 100, dowel, [[6, 100, 0]], low, high);
    expect(room.check(same, low, high)).toEqual([true]);
    const far = room.capsulesFor('2', 'y', 100, dowel, [[40, 100, 0]], low, high);
    expect(room.check(far, low, high)).toEqual([true]);
    low.m.delete();
    high.m.delete();
  });

  it('dos marcos sobre la misma lista: el girado ve lo que puso el recto, y al revés', () => {
    const low = body(0, w.Manifold.cube([200, 100, 200], true).translate([0, 50, 0]));
    const high = body(1, w.Manifold.cube([200, 100, 200], true).translate([0, 150, 0]));
    const room = new ConnectorRoom();
    // Un cuarto de vuelta sobre Y: el punto (x, y, z) del mundo es (z, y, −x) en el marco; los dos cubos quedan iguales
    const turned = new ConnectorRoom(undefined, room.placed, [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]);
    room.add(room.capsulesFor('1', 'y', 100, dowel, [[40, 100, 0]], low, high));
    const at = (x: number, z: number) => turned.capsulesFor('2', 'y', 100, dowel, [[x, 100, z]], low, high);
    expect(turned.check(at(0, -40), low, high)).toEqual([false]);
    expect(turned.check(at(40, 0), low, high)).toEqual([true]);
    turned.add(at(40, 0));
    // En el mundo quedó en (0, 100, 40)
    expect(room.check(room.capsulesFor('3', 'y', 100, dowel, [[0, 100, 40]], low, high), low, high)).toEqual([false]);
    low.m.delete();
    high.m.delete();
  });

  it('dos planos casi paralelos no comparten el registro: cada uno guarda las piezas en su propio giro', () => {
    const rooms = new TiltRooms();
    const [s, c] = [Math.sin(0.001), Math.cos(0.001)];
    const flat = rooms.for([0, 1, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    expect(rooms.for([s, c, 0], [[c, -s, 0], [s, c, 0], [0, 0, 1]])).not.toBe(flat);
    expect(rooms.for([0, 1, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]])).toBe(flat);
  });

  it('rechaza un conector cuya pared al exterior queda bajo el mínimo', () => {
    const low = body(0, w.Manifold.cube([200, 100, 200], true).translate([0, 50, 0]));
    const high = body(1, w.Manifold.cube([200, 100, 200], true).translate([0, 150, 0]));
    const room = new ConnectorRoom();
    // Borde en x = 100: radio 4,2 a 4,6 mm del borde deja 0,4 mm de pared
    const edge = room.capsulesFor('1', 'y', 100, dowel, [[95.4, 100, 0]], low, high);
    expect(room.check(edge, low, high)).toEqual([false]);
    const inside = room.capsulesFor('1', 'y', 100, dowel, [[90, 100, 0]], low, high);
    expect(room.check(inside, low, high)).toEqual([true]);
    low.m.delete();
    high.m.delete();
  });
});

describe('división con firmeza activa y armado final', () => {
  it('cubo 440 / tarugo suelto Ø4: sigue reforzando donde cabe y ningún par de conectores choca', async () => {
    const obj = cube440();
    const conn: SplitConnectorOptions = { type: 'loose-dowel', size: 4, depth: 10, tolerance: 0.2, count: 2 };
    const plan = await planBedSplit(obj, { widthMm: 250, depthMm: 250, heightMm: 250 }, { maxPieces: 'auto', connector: conn });
    const res = await executeBedSplitGeometry(obj, plan, { reinforceWeakJoints: true });
    const a = res.assembly!;
    expect(a.clashes).toEqual([]);
    expect(a.blocked).toEqual([]);
    expect(a.fix.applied).toBe(true);
    // Medida independiente de las cápsulas (sin exterior): ninguna pareja bajo 0,8 mm
    expect(connectorClashes(res.joints, null, [], 0.8)).toEqual([]);
    expect(res.joints.some((j) => j.connector && j.connector.size > conn.size + 1e-6)).toBe(true);
    expect(res.joints.every((j) => j.kind === 'glue' || j.connectorCenters.length > 0)).toBe(true);
  }, 120_000);

  it('una unión que el armado pasa a pegar entera no dice que solo unas partes van pegadas', async () => {
    const box = (lo: [number, number, number], hi: [number, number, number]) => w.Manifold.cube([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]).translate(lo);
    // Bloque con una aleta de 2 mm aparte: en cada corte el solape va en el bloque y la aleta queda para pegar
    const m = w.Manifold.union([box([-40, 0, 0], [40, 40, 80]), box([-40, 50, 0], [40, 52, 80]), box([-40, 0, 0], [40, 52, 6]), box([-40, 0, 74], [40, 52, 80])]);
    const conn: SplitConnectorOptions = { type: 'lap', size: 4, depth: 6, tolerance: 0.2, count: 1 };
    const manualCuts = [{ axis: 'x' as const, positionMm: 0 }, { axis: 'z' as const, positionMm: 40 }];
    const obj = makeObject('aleta', manifoldToMeshData(m));
    const res = await executeBedSplitGeometry(obj, await planBedSplit(obj, { widthMm: 250, depthMm: 250, heightMm: 250 }, { connector: conn, manualCuts }), { connector: conn });
    const partial = res.warnings.filter((x) => x.code === 'SPLIT_JOINT_PARTIAL_GLUE').map((x) => x.params.label);
    const kindOf = new Map(res.joints.map((j) => [j.label, j.kind]));
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.filter((l) => kindOf.get(String(l)) === 'glue')).toEqual([]);
    expect(res.warnings.some((x) => x.code === 'ASSEMBLY_JOINT_GLUED_FOR_ORDER')).toBe(true);
  }, 120_000);

  it('cubo 440 / solape sin arreglo automático: informa el bloqueo y no lo da por arreglado', async () => {
    const obj = cube440();
    const conn: SplitConnectorOptions = { type: 'lap', size: 4, depth: 6, tolerance: 0.2, count: 1, lapHeightMm: 6 };
    const plan = await planBedSplit(obj, { widthMm: 250, depthMm: 250, heightMm: 250 }, { maxPieces: 'auto', connector: conn });
    const raw = await executeBedSplitGeometry(obj, plan, { assemblyAutoFix: false });
    expect(raw.assembly!.blocked.length).toBeGreaterThan(0);
    expect(raw.assembly!.fix.applied).toBe(false);
    expect(raw.joints.every((j) => j.kind === 'lap')).toBe(true);
    const fixed = await executeBedSplitGeometry(obj, plan, {});
    expect(fixed.assembly!.blocked).toEqual([]);
    expect(fixed.assembly!.fix.applied).toBe(true);
    // Lo pegado se avisa por unión y ofrece la alternativa de cambio de tipo
    const glued = fixed.joints.filter((j) => j.kind === 'glue').map((j) => j.label);
    expect(glued.length).toBeGreaterThan(0);
    expect(fixed.assembly!.fix.glueJoints).toEqual(expect.arrayContaining(glued));
    for (const l of glued) expect(fixed.warnings.some((x) => x.code === 'ASSEMBLY_JOINT_GLUED_FOR_ORDER' && x.params.label === l)).toBe(true);
    expect(fixed.assembly!.suggestions.some((s) => s.options.some((o) => o.startsWith('change-type:')))).toBe(true);
  }, 120_000);
});
