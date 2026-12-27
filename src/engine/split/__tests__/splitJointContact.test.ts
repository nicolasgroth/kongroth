/**
 * @file src/engine/split/__tests__/splitJointContact.test.ts
 * @description La unión de "dividir" se calcula sobre el contacto real de las dos piezas (lote 6, 26-dic-2026):
 * - Contacto en L (la pieza absorbió dos tiras de 2 mm): los conectores van lejos de la celda que la pareja no ocupa y su
 *   hueco no sale de ella, con corte recto e inclinado y con todos los tipos. Sin fragmentos absorbidos dos piezas se
 *   tocan en una sola celda por plano, así que la L por celdas no existe; la L por forma ya la recorta el contacto.
 * - Contacto rectangular: mismas posiciones que antes del cambio (medidas en `main` f4a7425b).
 * - Un fragmento que solo toca lo que otra pieza absorbió queda como pieza propia, y su unión dice por qué no lleva conector.
 * - La malla de cada pieza entregada es cerrada y tiene el volumen que se informa.
 * - Cortes inclinados cruzados: ningún conector choca, sale ni invade otra pieza, y no queda para pegar por choque.
 * - El motivo de una unión sin conector es el real.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../types/kura';
import { makeObject } from '../../__tests__/geometryTestUtils';
import { initManifoldEngine, manifoldToMeshData, meshDataToManifold } from '../../manifoldKernel';
import { signedVolumeMm3 } from '../../meshOrientation';
import { computeMeshStats } from '../../meshStats';
import { ASSEMBLY_LIMITS } from '../../operationLimits';
import { executeBedSplitGeometry, planBedSplit, type BedSplitResult, type SplitConnectorOptions, type SplitManualCut } from '..';
import { capsules, connectorRadius, segmentDistance } from '../assemblyConnectors';
import { worldPositions } from '../assemblyVoxels';
import { magnetConnector } from '../splitMagnet';

let w: ManifoldToplevel;
beforeAll(async () => {
  w = await initManifoldEngine();
});

const BED = { widthMm: 250, depthMm: 250, heightMm: 250 };
const DOWEL: SplitConnectorOptions = { type: 'dowel', size: 3, depth: 6, tolerance: 0.25, count: 1 };
const AUTO: SplitConnectorOptions = { ...DOWEL, size: 4, count: 2, sizeAuto: true };
const MAGNET = magnetConnector({ shape: 'round', sizeMm: 5, heightMm: 2, clearanceMm: 0.2, depthClearanceMm: 0.2, hidden: false }, 2);
const TYPES: Array<[string, SplitConnectorOptions]> = [
  ['espiga', DOWEL], ['tamaño automático', AUTO], ['tarugo suelto', { ...DOWEL, type: 'loose-dowel' }], ['cola de milano', { ...DOWEL, type: 'dovetail' }], ['imán', MAGNET],
];

const box = (lo: Vec3, hi: Vec3) => w.Manifold.cube([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]).translate(lo);
const cut = (axis: SplitManualCut['axis'], positionMm: number, tiltDeg?: [number, number]): SplitManualCut => ({ axis, positionMm, ...(tiltDeg ? { tiltDeg } : {}) });

async function split(m: Manifold, manualCuts: SplitManualCut[], connector: SplitConnectorOptions): Promise<BedSplitResult> {
  const obj = makeObject('pieza', manifoldToMeshData(m));
  const plan = await planBedSplit(obj, BED, { connector, manualCuts });
  return executeBedSplitGeometry(obj, plan, { connector });
}

/** Cuerpo de 24 × 24 con dos tiras de 2 mm al otro lado de X0 y de Y0: al absorberlas, la cara de Z30 es una L. */
const ell = () => w.Manifold.union([box([-24, -24, 0], [0, 0, 60]), box([0, -24, 0], [2, 0, 60]), box([-24, 0, 0], [0, 2, 60])]);
const cube = () => box([-40, -40, 0], [40, 40, 80]);
const tube = (wall = 12) => cube().subtract(box([wall - 40, wall - 40, -1], [40 - wall, 40 - wall, 81]));

/** Alojamiento de un conector como cilindro en el mundo, engrosado `grow` (el imán y el tarugo suelto van a los dos lados). */
function pocket(j: BedSplitResult['joints'][number], center: Vec3, grow = 0): Manifold {
  const n = j.normal ?? ([0, 1, 2].map((i) => ('xyz'[i] === j.axis ? 1 : 0)) as Vec3);
  const c = j.connector!;
  const back = (c.type === 'magnet' || c.type === 'loose-dowel' ? c.depth : 0) + grow;
  const r = connectorRadius(c) + grow;
  const deg = 180 / Math.PI;
  return w.Manifold.cylinder(back + c.depth + grow, r, r, 48).translate([0, 0, -back])
    .rotate([0, Math.acos(n[2]) * deg, 0]).rotate([0, 0, Math.atan2(n[1], n[0]) * deg]).translate(center);
}

const worldParts = (res: BedSplitResult) => res.parts.map((p) =>
  meshDataToManifold(w, { ...p.mesh, positions: Float32Array.from(worldPositions(p.mesh, p.assembly.position, p.assembly.rotation)) }));

/** Lo que está mal en las uniones: choques bajo la pared mínima, huecos que salen del modelo, invasiones y solapes. */
function problems(res: BedSplitResult, model: Manifold): string[] {
  const out: string[] = [];
  const caps = capsules(res.joints);
  caps.forEach((a, i) => caps.slice(i + 1).forEach((b) => {
    const gap = segmentDistance(a.p, a.q, b.p, b.q) - a.r - b.r;
    if (a.joint !== b.joint && gap < ASSEMBLY_LIMITS.minWallMm) out.push(`choque ${a.joint}/${b.joint}: ${gap.toFixed(2)} mm`);
  }));
  const solids = worldParts(res);
  for (const j of res.joints) {
    for (const c of j.connectorCenters) {
      const p = pocket(j, c);
      if (p.subtract(model).volume() > 1e-3) out.push(`sale ${j.label}`);
      solids.forEach((s, i) => {
        if (i !== j.a.part && i !== j.b.part && p.intersect(s).volume() > 1e-3) out.push(`invade ${j.label} → ${res.parts[i].code}`);
      });
    }
  }
  solids.forEach((a, i) => solids.slice(i + 1).forEach((b, k) => {
    if (a.intersect(b).volume() > 0.02) out.push(`solape ${res.parts[i].code}/${res.parts[i + 1 + k].code}`);
  }));
  solids.forEach((s) => s.delete());
  return out;
}

const volume = (res: BedSplitResult) => res.parts.reduce((s, p) => s + p.volumeMm3, 0) + res.clearanceVolumeMm3;
const warningOf = (res: BedSplitResult, code: string) => res.warnings.find((x) => x.code === code)?.params;

describe('contacto en L por fragmentos absorbidos', () => {
  const cases = [undefined, [10, 0], [25, 0]] as Array<[number, number] | undefined>;
  it.each(cases.flatMap((tilt) => TYPES.map(([name, c]) => [name, tilt?.[0] ?? 0, c, tilt] as const)))('%s, corte a %i°', async (_name, _deg, connector, tilt) => {
    const m = ell();
    const res = await split(m, [cut('x', 0), cut('y', 0), cut('z', 30, tilt)], connector);
    expect(res.parts).toHaveLength(2);
    expect(volume(res)).toBeCloseTo(m.volume(), 1);
    expect(res.joints).toHaveLength(1);
    const [j] = res.joints;
    expect(j.kind).toBe('connector');
    // La celda x > 0, y > 0 no es de la pareja: el hueco del conector no llega a ella ni queda pegado a su esquina
    const reach = connectorRadius(j.connector!);
    for (const c of j.connectorCenters) expect(Math.hypot(Math.min(0, c[0]), Math.min(0, c[1]))).toBeGreaterThan(reach + 7);
    expect(problems(res, m)).toEqual([]);
  }, 60_000);

  it('imán en un plano inclinado con fragmentos fundidos: dentro del contacto y con pared a los dos lados', async () => {
    const m = ell();
    const res = await split(m, [cut('x', 0), cut('y', 0), cut('z', 30, [25, 0])], MAGNET);
    expect(res.warnings.some((x) => x.code === 'SPLIT_FRAGMENT_MERGED')).toBe(true);
    const [j] = res.joints;
    expect(j.connectorCenters.length).toBeGreaterThan(0);
    for (const c of j.connectorCenters) {
      const thick = pocket(j, c, ASSEMBLY_LIMITS.minWallMm);
      expect(thick.subtract(m).volume()).toBeLessThan(1e-3);
    }
  }, 60_000);
});

describe('si lejos de la celda ajena no cabe un conector', () => {
  it.each(TYPES)('%s: usa el resto del contacto, sin tocar la pieza de esa celda', async (_name, connector) => {
    // Cuerpo de 15 × 15 (a 8 mm de la celda ajena solo quedan 7) y otra pieza de 12 × 12 en la celda que falta
    const m = w.Manifold.union([box([-15, -15, 0], [0, 0, 60]), box([0, -15, 0], [2, 0, 60]), box([-15, 0, 0], [0, 2, 60]), box([0, 0, 0], [12, 12, 60])]);
    const res = await split(m, [cut('x', 0), cut('y', 0), cut('z', 30)], connector);
    expect(res.parts).toHaveLength(4);
    expect(res.joints.filter((j) => j.axis === 'z' && j.connectorCenters.some((c) => c[0] < 0 && c[1] < 0))).toHaveLength(1);
    expect(problems(res, m)).toEqual([]);
  }, 60_000);
});

describe('objeto fuera del origen, con la malla centrada como en la app', () => {
  /** La misma división con la malla centrada en el origen y el objeto corrido: las caras quedan a un redondeo del corte. */
  async function splitMoved(m: Manifold, manualCuts: SplitManualCut[], connector: SplitConnectorOptions): Promise<BedSplitResult> {
    const { min, max } = m.boundingBox();
    const center = [0, 1, 2].map((i) => (min[i] + max[i]) / 2) as Vec3;
    const obj = makeObject('pieza', manifoldToMeshData(m.translate(center.map((v) => -v) as Vec3)), { position: center });
    const plan = await planBedSplit(obj, BED, { connector, manualCuts });
    return executeBedSplitGeometry(obj, plan, { connector });
  }
  // Ancho, fondo y alto del cuerpo, las dos tiras y el corte: en estos, rellenar la rendija entre tira y cuerpo perdía hasta 5.600 mm³
  const sizes = [[30, 23.1, 53.62, 0.8, 1.66, 24.3], [27.59, 20.02, 49.42, 0.72, 0.68, 27.22], [32.73, 22.55, 59.47, 1.22, 1.68, 30.48], [30, 26, 66, 1.8, 1.6, 33]];

  // Se mide la malla que se entrega: `volumeMm3` sale del sólido y no delata un trozo perdido al pasarlo a malla
  it.each(sizes)('cuerpo de %f × %f × %f mm con tiras de %f y %f: cada malla entregada es cerrada y tiene el volumen que se informa', async (x, y, h, a, b, z) => {
    const m = w.Manifold.union([box([-x, -y, 0], [0, 0, h]), box([0, -y, 0], [a, 0, h]), box([-x, 0, 0], [0, b, h])]);
    for (const tilt of [undefined, [18, 0]] as Array<[number, number] | undefined>) {
      const res = await splitMoved(m, [cut('x', 0), cut('y', 0), cut('z', z, tilt)], DOWEL);
      for (const p of res.parts) {
        expect(computeMeshStats(p.mesh).isManifold).toBe(true);
        expect(Math.abs(signedVolumeMm3(p.mesh) - p.volumeMm3)).toBeLessThan(0.5);
      }
      expect(volume(res)).toBeCloseTo(m.volume(), 0);
    }
  }, 60_000);

  it('un fragmento que no cabe con su vecina queda aparte: no se cuelga de otra pieza por un contacto menor', async () => {
    // Arriba, 60 mm de largo: con su tira de 2 mm no cabe en 61. La tira toca también la que ya absorbió la pieza de abajo
    const m = w.Manifold.union([box([-30, -26, 0], [0, 0, 20]), box([0, -26, 0], [2, 0, 50]), box([-60, -26, 20], [0, 0, 50])]);
    const obj = makeObject('pieza', manifoldToMeshData(m));
    const side = 61 + 2 * 5;
    const manualCuts = [cut('x', 0), cut('z', 20)];
    const plan = await planBedSplit(obj, { widthMm: side, depthMm: side, heightMm: side }, { connector: DOWEL, manualCuts });
    const res = await executeBedSplitGeometry(obj, plan, { connector: DOWEL });
    // En centenas de mm³; el tarugo suma unos 200 a la de abajo
    expect(res.parts.map((p) => Math.round(p.volumeMm3 / 100)).sort((p, q) => p - q)).toEqual([16, 168, 466]);
    expect(warningOf(res, 'SPLIT_FRAGMENT_KEPT')).toMatchObject({ volume: 1560 });
  }, 60_000);
});

describe('contacto rectangular: igual que antes', () => {
  it.each(TYPES)('%s', async (name, connector) => {
    const m = cube();
    const res = await split(m, [cut('x', 0), cut('z', 40)], connector);
    expect(res.joints.map((j) => [j.label, j.kind, j.connector?.size, j.connectorCenters.map((c) => c.map((v) => Math.round(v * 100) / 100))])).toMatchSnapshot(name);
  }, 60_000);
});

describe('fragmento que solo toca lo que otra pieza absorbió', () => {
  /** Cuerpo, tira de 1.600 mm³ (la absorbe el cuerpo) y otra tira que solo toca a la primera. */
  const chain = () => w.Manifold.union([box([-30, -20, 0], [0, 0, 40]), box([0, -20, 0], [2, 0, 40]), box([2, -20, 0], [4.3, 0, 40])]);

  it('queda como pieza propia, con una unión para pegar que dice su motivo', async () => {
    const m = chain();
    const res = await split(m, [cut('x', 0), cut('x', 2)], DOWEL);
    expect(res.parts).toHaveLength(2);
    expect(volume(res)).toBeCloseTo(m.volume(), 1);
    expect(res.joints.map((j) => j.kind)).toEqual(['glue']);
    // La tira tiene 2,3 mm de fondo: la cara de 20 × 40 no es angosta
    expect(warningOf(res, 'SPLIT_JOINT_NO_CONNECTOR')).toMatchObject({ label: res.joints[0].label, reason: 'depth' });
    expect(res.joints[0].strength!.discarded).toEqual([]);
  }, 60_000);
});

describe('cortes inclinados cruzados', () => {
  const CUTS: Array<[string, SplitManualCut[]]> = [
    ['Z 25° y X', [cut('z', 40, [25, 0]), cut('x', 0)]],
    ['Z 10° y X 40°', [cut('z', 20, [10, 10]), cut('x', 0, [40, 0])]],
    ['X 30° e Y', [cut('x', 5, [30, 0]), cut('y', 0)]],
  ];
  const MODELS: Array<[string, () => Manifold]> = [['cubo', cube], ['tubo', tube]];
  const ALL: Array<[string, SplitConnectorOptions]> = [['tamaño automático', AUTO], ['imán', MAGNET], ['solape', { ...DOWEL, type: 'lap' }]];
  it.each(MODELS.flatMap(([mn, make]) => CUTS.flatMap(([cn, cuts]) => ALL.map(([tn, c]) => [mn, cn, tn, make, cuts, c] as const))))('%s, %s, %s', async (_m, _c, _t, make, cuts, connector) => {
    const m = make();
    const res = await split(m, cuts, connector);
    expect(problems(res, m)).toEqual([]);
    expect(res.warnings.filter((x) => x.code === 'ASSEMBLY_JOINT_GLUED_FOR_CLASH')).toEqual([]);
    expect(Math.abs(volume(res) - m.volume())).toBeLessThan(0.5);
  }, 60_000);
});

describe('solape de borde junto a cortes que no son perpendiculares', () => {
  // Cuanto más paralelos los dos cortes, más se acerca al otro lo que sale de la cara
  const tilts: Array<[number, number]> = [[-40, 0], [40, 0], [0, -40], [0, 40]];
  it.each(tilts)('X inclinado %i° y %i°, Z inclinado -40°: ninguna pieza se encima con otra', async (...tilt) => {
    const m = tube(6);
    const res = await split(m, [cut('x', 0, tilt), cut('z', 40, [-40, 0])], { ...DOWEL, type: 'lap' });
    expect(problems(res, m)).toEqual([]);
    expect(Math.abs(volume(res) - m.volume())).toBeLessThan(0.5);
  }, 60_000);
});

describe('motivo de una unión sin conector', () => {
  const reasonOf = async (m: Manifold, cuts: SplitManualCut[], connector = DOWEL) => {
    const res = await split(m, cuts, connector);
    const j = res.joints.find((x) => x.kind === 'glue')!;
    const code = res.warnings.find((x) => x.params.label === j.label && /^SPLIT_JOINT_(GLUE_ONLY|NO_CONNECTOR)$/.test(x.code))!;
    return { code: code.code, reason: code.params.reason, discarded: j.strength!.discarded };
  };

  it('pared delgada de verdad: solo para pegar, con su ancho', async () => {
    const r = await reasonOf(box([0, 0, 0], [60, 4, 60]), [cut('z', 30)]);
    expect(r).toMatchObject({ code: 'SPLIT_JOINT_GLUE_ONLY', discarded: [{ reason: 'section-narrow' }] });
    expect(r.discarded[0].measuredMm).toBeCloseTo(4, 1);
  }, 60_000);

  const DEPTH = { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'depth', discarded: [] };
  it('pieza sin fondo: el motivo es el fondo y no se culpa a la sección', async () => {
    expect(await reasonOf(box([0, 0, 0], [60, 40, 45]), [cut('z', 40)])).toEqual(DEPTH);
  }, 60_000);

  it('imán en una tapa de 2,5 mm, recta o inclinada: también es el fondo', async () => {
    expect(await reasonOf(box([0, 0, 0], [60, 40, 42.5]), [cut('z', 40)], MAGNET)).toEqual(DEPTH);
    const [s, c] = [Math.sin(Math.PI / 9), Math.cos(Math.PI / 9)];
    // Tapa paralela al corte de 20°, a 2,5 mm de él
    for (const side of [-1, 1]) {
      const m = box([0, 0, 0], [60, 40, 80]).trimByPlane([side * -s, 0, -c], -(40 * c + side * 30 * s + 2.5));
      const res = await split(m, [cut('z', 40, [side * 20, 0])], MAGNET);
      expect(warningOf(res, 'SPLIT_JOINT_NO_CONNECTOR')).toMatchObject({ reason: 'depth' });
      expect(problems(res, m)).toEqual([]);
    }
  }, 60_000);

  it('cavidad a 3 mm del corte: falta fondo aunque la pieza sea alta', async () => {
    const m = box([0, 0, 0], [60, 40, 80]).subtract(box([4, 4, 43], [56, 36, 76]));
    expect(await reasonOf(m, [cut('z', 40)])).toEqual(DEPTH);
  }, 60_000);

  it('tira angosta entre otros dos cortes: el motivo es su ancho, no los cortes', async () => {
    const res = await split(box([0, 0, 0], [80, 4.5, 60]), [cut('z', 30), cut('x', 34), cut('x', 46)], MAGNET);
    const none = res.warnings.filter((x) => x.code === 'SPLIT_JOINT_NO_CONNECTOR');
    expect(none).toHaveLength(res.joints.length);
    expect(none.map((x) => x.params.reason).filter(Boolean)).toEqual([]);
    for (const j of res.joints) expect(j.strength!.discarded[0]?.measuredMm).toBeCloseTo(4.5, 1);
  }, 60_000);

  it('lo que falta es espacio lejos de los otros cortes: no se dice que la sección sea delgada', async () => {
    const r = await reasonOf(box([-60, 0, 0], [60, 40, 60]), [cut('x', -8), cut('x', 8), cut('z', 30)]);
    expect(r).toEqual({ code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'near-cuts', discarded: [] });
  }, 60_000);

  it('unas partes con conector y otras no, por cantidad y no por ancho', async () => {
    const m = w.Manifold.union([box([0, 0, 0], [20, 20, 60]), box([40, 0, 0], [60, 20, 60]), box([0, 0, 0], [60, 20, 5]), box([0, 0, 55], [60, 20, 60])]);
    const res = await split(m, [cut('z', 30)], DOWEL);
    expect(warningOf(res, 'SPLIT_JOINT_PARTIAL_GLUE')).toMatchObject({ glued: 1, total: 2, reason: 'uncovered' });
    expect(res.joints[0].strength!.discarded).toEqual([]);
  }, 60_000);
});
