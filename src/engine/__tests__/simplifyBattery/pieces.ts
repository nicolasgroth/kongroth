/**
 * @file src/engine/__tests__/simplifyBattery/pieces.ts
 * @description Piezas de la comparación de Simplificar, por grupos: primitivas, hilos, membranas, bandejas con agujeros
 * chicos, piezas comunes con agujeros, 200 al azar con semilla fija y modelos reales. Todas las chicas van también
 * giradas: girar cambia el redondeo de las coordenadas, y ahí falló una versión anterior de la medida.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { MeshData } from '../../../types/kura';
import type { SimplifyRequest } from '../../simplify';
import { readSTL } from '../../io/stl';
import { initManifoldEngine, manifoldToMeshData, meshDataToManifold } from '../../manifoldKernel';
import { repairMeshData } from '../../repair';
import { isMeshClosed } from '../../repair/meshTopology';
import { seededRandom } from '../simplifyReference';
import { fs, nodeProcess } from './nodeTools';
import { coveredWindows, needleCube, thinPlate, threadedCubes } from '../simplifyThinMeshes';

export interface BatteryPiece {
  name: string;
  mesh: MeshData;
  requests: SimplifyRequest[];
  /** Escala del objeto (por defecto 1). */
  scale?: [number, number, number];
}

type V3 = [number, number, number];
type Build = (w: ManifoldToplevel) => Manifold;

const TURN: V3 = [23, 41, 17];
export const RANDOM_PIECES = 200;
/** Partes en que se reparten las piezas al azar (cada una es un grupo). */
export const RANDOM_SHARDS = 10;

const tolerance = (toleranceMm: number): SimplifyRequest => ({ mode: 'tolerance', toleranceMm });
const target = (targetPercent: number, onDestructive?: 'force'): SimplifyRequest => ({ mode: 'target', targetPercent, ...(onDestructive ? { onDestructive } : {}) });
const lossless: SimplifyRequest = { mode: 'lossless' };

export async function meshFrom(build: Build): Promise<MeshData> {
  const w = await initManifoldEngine();
  const solid = build(w);
  try {
    return manifoldToMeshData(solid);
  } finally {
    solid.delete();
  }
}

export async function turned(mesh: MeshData): Promise<MeshData> {
  return meshFrom((w) => meshDataToManifold(w, mesh).rotate(TURN));
}

async function* bothWays(name: string, mesh: MeshData, requests: SimplifyRequest[], scale?: V3): AsyncGenerator<BatteryPiece> {
  yield { name, mesh, requests, scale };
  yield { name: `${name}, girada`, mesh: await turned(mesh), requests, scale };
}

const hole = (w: ManifoldToplevel, x: number, y: number, r: number, height: number, segments = 48) =>
  w.Manifold.cylinder(height, r, r, segments, true).translate([x, y, 0]);

async function* primitives(): AsyncGenerator<BatteryPiece> {
  const asks = [tolerance(0.05), tolerance(0.2), target(50), lossless];
  const list: Array<[string, Build]> = [
    ['esfera 48', (w) => w.Manifold.sphere(10, 48)],
    ['esfera 128', (w) => w.Manifold.sphere(10, 128)],
    ['cilindro 64', (w) => w.Manifold.cylinder(20, 10, 10, 64)],
    ['cono 96', (w) => w.Manifold.cylinder(20, 10, 0, 96)],
    ['cubo fino', (w) => w.Manifold.cube([40, 30, 20]).refine(12)],
    ['toro chico', (w) => w.Manifold.revolve(w.CrossSection.circle(4, 48).translate([15, 0]), 96)],
  ];
  for (const [name, build] of list) yield* bothWays(name, await meshFrom(build), asks);
  const ball = await meshFrom((w) => w.Manifold.sphere(10, 64));
  yield* bothWays('esfera a escala 0,1', ball, [tolerance(0.02), target(30, 'force')], [0.1, 0.1, 0.1]);
  yield* bothWays('esfera a escala 10', ball, [tolerance(1), target(30, 'force')], [10, 10, 10]);
}

/** Primitivas de cientos de miles de triángulos: miden tiempo, no van giradas. */
async function* heavy(): AsyncGenerator<BatteryPiece> {
  const asks = [tolerance(0.05), target(50), lossless];
  yield { name: 'toro 262 mil', mesh: await meshFrom((w) => w.Manifold.revolve(w.CrossSection.circle(8, 256).translate([30, 0]), 512)), requests: asks };
  yield { name: 'cubo 203 mil', mesh: await meshFrom((w) => w.Manifold.cube([100, 80, 60]).refine(130)), requests: asks };
  yield { name: 'esfera 256', mesh: await meshFrom((w) => w.Manifold.sphere(25, 256)), requests: asks };
}

async function* threads(): AsyncGenerator<BatteryPiece> {
  for (const width of [0.0002, 0.001, 0.01]) {
    for (const length of [0.2, 0.6, 2]) {
      yield* bothWays(`hilo ${width} × ${length}`, await threadedCubes(length, width), [
        ...[0.35, 0.4, 0.45, 0.5].map((f) => tolerance(Number((length * f).toFixed(4)))),
        target(55, 'force'), target(80, 'force'), lossless,
      ]);
    }
  }
}

async function* membranes(): AsyncGenerator<BatteryPiece> {
  for (const seed of [1, 2, 8, 23, 30, 79]) {
    yield* bothWays(`ventanas ${seed}`, await coveredWindows(seed), [tolerance(0.9), target(30, 'force'), target(20)]);
  }
  for (const [name, mesh] of [['placa de 0,1 mm', await thinPlate()], ['aguja', await needleCube()]] as const) {
    yield* bothWays(name, mesh, [tolerance(0.05), tolerance(0.1), tolerance(0.3), target(50, 'force'), lossless]);
  }
}

/** Bandeja de 300 mm con fondo de 0,2 mm y un agujero de radio `r` en el fondo. */
export const tray = (r: number): Build => (w) => w.Manifold.cube([300, 300, 20], true).translate([0, 0, 10])
  .subtract(w.Manifold.cube([296, 296, 20], true).translate([0, 0, 10.2]))
  .subtract(w.Manifold.cylinder(5, r, r, 24, true).translate([40, 30, 0]));

async function* trays(): AsyncGenerator<BatteryPiece> {
  for (const r of [0.35, 0.45, 0.55]) {
    yield* bothWays(`bandeja, agujero ${r}`, await meshFrom(tray(r)), [
      tolerance(0.25), { mode: 'tolerance', toleranceMm: 0.25, onDestructive: 'force' }, tolerance(1), target(30, 'force'),
    ]);
  }
  // Agujero en una pared inclinada.
  yield* bothWays('tolva, agujero 0.45', await meshFrom((w) => w.Manifold.cylinder(40, 60, 90, 4, true)
    .subtract(w.Manifold.cylinder(40, 59.6, 89.6, 4, true).translate([0, 0, 0.2]))
    .subtract(w.Manifold.cylinder(200, 0.45, 0.45, 24, true).rotate([90, 0, 0]).rotate([0, 0, 40]))), [
    { mode: 'tolerance', toleranceMm: 0.25, onDestructive: 'force' }, target(30, 'force'),
  ]);
}

async function* common(): AsyncGenerator<BatteryPiece> {
  const list: Array<[string, Build]> = [
    ['placa con 4 agujeros', (w) => [[-24, -12], [24, -12], [-24, 12], [24, 12]].reduce(
      (s, [x, y]) => s.subtract(w.Manifold.cylinder(9, 2.2, 2.2, 64, true).translate([x, y, 0])), w.Manifold.cube([64, 40, 3], true))],
    ['escuadra', (w) => w.Manifold.cube([50, 30, 4]).add(w.Manifold.cube([4, 30, 40]))
      .subtract(hole(w, 25, 15, 2.5, 20)).subtract(hole(w, 40, 15, 1.6, 20))
      .subtract(w.Manifold.cylinder(20, 3, 3, 48, true).rotate([0, 90, 0]).translate([2, 15, 25]))],
    ['brida', (w) => Array.from({ length: 6 }, (_, i) => (i * Math.PI) / 3).reduce(
      (s, at) => s.subtract(hole(w, 22 * Math.cos(at), 22 * Math.sin(at), 1.7, 30, 32)),
      w.Manifold.cylinder(5, 30, 30, 96, true).add(w.Manifold.cylinder(16, 12, 12, 64).translate([0, 0, 0])).subtract(hole(w, 0, 0, 8, 60, 64)))],
    ['caja con rejilla', (w) => {
      let s = w.Manifold.cube([80, 50, 25], true).subtract(w.Manifold.cube([76, 46, 25], true).translate([0, 0, 2]));
      for (let i = -4; i <= 4; i++) s = s.subtract(w.Manifold.cube([2, 30, 10], true).translate([i * 7, 0, -12.5]));
      return s.subtract(w.Manifold.cylinder(20, 0.6, 0.6, 24, true).rotate([0, 90, 0]).translate([40, 10, 4]));
    }],
    ['arandela', (w) => w.Manifold.cylinder(1.5, 10, 10, 96, true).subtract(hole(w, 0, 0, 5.2, 9, 64))],
    ['llavero', (w) => w.Manifold.cylinder(3, 14, 14, 80, true).add(w.Manifold.cube([30, 12, 3], true).translate([18, 0, 0]))
      .subtract(hole(w, 28, 0, 2, 9, 32)).subtract(w.Manifold.cylinder(1, 9, 9, 5).translate([0, 0, 0.8]))],
  ];
  const force = 'force' as const;
  for (const [name, build] of list) {
    yield* bothWays(name, await meshFrom(build), [
      tolerance(0.1), { mode: 'tolerance', toleranceMm: 0.25, onDestructive: force }, { mode: 'tolerance', toleranceMm: 1, onDestructive: force },
      target(10, force), target(50), lossless,
    ]);
  }
}

/** Pieza al azar `i`: de 2 a 4 formas unidas o restadas; dos de cada cinco llevan además un hilo o una lámina finísima. */
function randomSolid(w: ManifoldToplevel, i: number, random: () => number): Manifold {
  const u = (a: number, b: number) => a + (b - a) * random();
  const shape = (): Manifold => {
    const kind = Math.floor(random() * 4);
    const at: V3 = [u(-6, 6), u(-6, 6), u(-6, 6)], turn: V3 = [u(0, 180), u(0, 180), u(0, 180)];
    const solid = kind === 0 ? w.Manifold.cube([u(5, 14), u(5, 14), u(5, 14)], true).refine(Math.floor(u(2, 14)))
      : kind === 1 ? w.Manifold.sphere(u(3, 8), Math.floor(u(5, 20)) * 4)
        : kind === 2 ? w.Manifold.cylinder(u(6, 16), u(2, 6), u(1, 6), Math.floor(u(24, 96)), true).refine(Math.floor(u(1, 4)))
          : w.Manifold.revolve(w.CrossSection.circle(u(1, 3), 24).translate([u(4, 8), 0]), Math.floor(u(24, 80)));
    return solid.rotate(turn).translate(at);
  };
  let solid = shape();
  for (let k = 1 + Math.floor(random() * 3); k > 0; k--) {
    const other = shape();
    const next = random() < 0.6 ? solid.add(other) : solid.subtract(other);
    if (!next.isEmpty() && next.volume() > 20) solid = next;
  }
  if (i % 5 >= 2) return solid;
  const box = solid.boundingBox(), gap = u(0.1, 3), ball = w.Manifold.sphere(u(3, 6), 40), ballMin = ball.boundingBox().min[0];
  const y = (box.min[1] + box.max[1]) / 2, z = (box.min[2] + box.max[2]) / 2, thin = 10 ** u(-3.7, -1.3);
  const wide = i % 5 === 1 ? u(0.5, 3) : thin;
  return solid.add(ball.translate([box.max[0] + gap - ballMin, y, z]))
    .add(w.Manifold.cube([gap + (box.max[0] - box.min[0]) / 2 + 3, wide, thin]).translate([(box.min[0] + box.max[0]) / 2, y, z]));
}

async function* random(shard: number): AsyncGenerator<BatteryPiece> {
  for (let i = shard; i < RANDOM_PIECES; i += RANDOM_SHARDS) {
    const next = seededRandom(28_000 + i);
    const mesh = await meshFrom((w) => randomSolid(w, i, next));
    const mm = [0.05, 0.1, 0.2, 0.5, 1][Math.floor(next() * 5)], percent = Math.round(25 + 60 * next());
    yield* bothWays(`azar ${i}`, mesh, [tolerance(mm), target(percent), lossless]);
  }
}

const REAL: Record<string, { file: string; repair?: boolean; requests: SimplifyRequest[] }> = {
  ocarina: { file: 'obj_1_OcarinaDeluxe.stl', requests: [tolerance(0.05), target(50), lossless] },
  fenix: { file: 'Spiral+Phoenix+12cm+STL.stl', requests: [tolerance(0.05), target(50)] },
  frieren: { file: 'frierenmw.stl', requests: [tolerance(0.05), target(50)] },
  tinker: { file: 'obj_1_tinker.obj.stl', repair: true, requests: [tolerance(0.5), tolerance(0.1)] },
};

async function* real(name: string): AsyncGenerator<BatteryPiece> {
  const { file, repair, requests } = REAL[name];
  const bytes = fs.readFileSync(`${nodeProcess.env.KURA_MODELS_DIR}/${file}`);
  const read = readSTL(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, file).parts[0].mesh;
  yield { name, mesh: !repair && isMeshClosed(read.positions, read.indices) ? read : repairMeshData(read).mesh, requests };
}

/** Las piezas de un grupo: los chicos, `azar-<n>`, `grandes` o el nombre de un modelo real. */
export function piecesOf(group: string): AsyncGenerator<BatteryPiece> {
  if (group.startsWith('azar-')) return random(Number(group.slice(5)));
  if (group in REAL) return real(group);
  const groups: Record<string, () => AsyncGenerator<BatteryPiece>> = { primitivas: primitives, hilos: threads, membranas: membranes, bandejas: trays, comunes: common, grandes: heavy };
  return groups[group]();
}

/** Grupos cuyas operaciones toman menos de 10 s cada una (criterio 4 del diseño). */
export const isSmallGroup = (group: string): boolean => group !== 'grandes' && !(group in REAL);
