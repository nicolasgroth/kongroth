/**
 * @file src/engine/__tests__/simplifyBattery/run.battery.ts
 * @description Corre un grupo de piezas de la comparación con el motor de Simplificar de la carpeta `KURA_BATTERY_ENGINE` y
 * agrega una línea JSON por operación a `KURA_BATTERY_OUT/<grupo>.jsonl`. Lo lanza `compare.ts`, un proceso por grupo. La
 * desviación real de cada malla entregada sale de `simplifyReference` (puntos) y de `referenceBound` (cota), y se guarda por
 * huella en `KURA_BATTERY_CACHE`: si las dos copias entregan la misma malla, se mide una vez.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { expect, it } from 'vitest';
import type { MeshData } from '../../../types/kura';
import type * as SimplifyModule from '../../simplify';
import { initManifoldEngine, manifoldToMeshData, meshDataToManifold } from '../../manifoldKernel';
import { dropFlatBodies } from '../../simplify/meshoptDecimate';
import { LOSSLESS_LIMITS, SIMPLIFY_HOLE_LOSS_MIN_DEVIATION_MM } from '../../simplify/simplifyTypes';
import { makeObject } from '../geometryTestUtils';
import { referenceDeviation } from '../simplifyReference';
import { crypto, fs, nodeProcess, pathToFileURL } from './nodeTools';
import { isSmallGroup, piecesOf, type BatteryPiece } from './pieces';
import { referenceBound } from './referenceBound';
import { keyOf, type BatteryRow } from './rules';

const { KURA_BATTERY_ENGINE: engineRoot, KURA_BATTERY_OUT: outDir, KURA_BATTERY_CACHE: cacheDir, KURA_BATTERY_GROUP: group } = nodeProcess.env as Record<string, string>;

const copyOf = (m: MeshData): MeshData => ({ positions: m.positions.slice(), indices: m.indices.slice() });

function fingerprint(...meshes: MeshData[]): string {
  const hash = crypto.createHash('sha1');
  for (const m of meshes) for (const a of [m.positions, m.indices]) hash.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  return hash.digest('hex').slice(0, 16);
}

/** Desviación real (unidades de las mallas) entre la pieza y lo entregado. */
function realOf(mesh: MeshData, out: MeshData): NonNullable<BatteryRow['real']> {
  const file = `${cacheDir}/${fingerprint(mesh, out)}.json`;
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const small = isSmallGroup(group);
  const sampled = referenceDeviation(mesh, out, small ? { spread: 20_000 } : { spread: 200_000, perFace: 1, perEdge: 1 });
  const bound = referenceBound(mesh, out, small ? { maxQueries: 1_000_000 } : { gapRel: 0.005, maxQueries: 6_000_000 });
  const real = { ...bound, lower: Math.max(sampled, bound.lower) };
  fs.writeFileSync(file, JSON.stringify(real));
  return real;
}

/** El menor de los topes que cumple lo entregado: la tolerancia pedida y, salvo que se fuerce, los del resultado destructivo. */
function limitOf(request: SimplifyModule.SimplifyRequest, report: SimplifyModule.SimplifyReport): number | null {
  if (request.mode === 'lossless' || !report.applied) return null;
  const asked = request.mode === 'tolerance' && report.appliedVariant === 'requested' ? request.toleranceMm : Infinity;
  const holes = report.genusAfter < report.genusBefore ? SIMPLIFY_HOLE_LOSS_MIN_DEVIATION_MM : Infinity;
  const guard = report.forced || request.onDestructive === 'force' ? Infinity : Math.min(report.limits?.destructiveDeviationMm ?? Infinity, holes);
  const limit = Math.min(asked, guard);
  return Number.isFinite(limit) ? limit : null;
}

/** Lo que «Sin pérdida» mide antes de decidir si lo aplica. */
async function losslessMesh(mesh: MeshData): Promise<MeshData> {
  const wasm = await initManifoldEngine();
  const original = meshDataToManifold(wasm, copyOf(mesh));
  const simplified = dropFlatBodies(wasm, original.simplify(LOSSLESS_LIMITS.toleranceMm), true);
  try {
    return manifoldToMeshData(simplified);
  } finally {
    original.delete();
    simplified.delete();
  }
}

async function measure(engine: typeof SimplifyModule, piece: BatteryPiece, request: BatteryPiece['requests'][number]): Promise<BatteryRow> {
  const scale = piece.scale ?? [1, 1, 1];
  const object = () => makeObject('x', copyOf(piece.mesh), { scale });
  const t0 = performance.now();
  const { mesh, report } = await engine.simplifyMeshDetailed(object(), request);
  const ms = performance.now() - t0;
  // «Sin pérdida» rechazada no entrega malla: se rehace para poder medirla.
  const delivered = mesh ?? (request.mode === 'lossless' && !report.warnings.includes('no_reduction') ? await losslessMesh(piece.mesh) : null);
  const real = delivered && realOf(piece.mesh, delivered);
  const k = Math.max(...scale.map(Math.abs));
  return {
    group, piece: piece.name, request: JSON.stringify(request), mode: request.mode,
    limitMm: limitOf(request, report),
    before: report.trianglesBefore, after: report.trianglesAfter, volume: Number(report.volumeAfterMm3.toPrecision(9)),
    genus: report.genusAfter, bodies: report.bodiesAfter ?? null, applied: report.applied, variant: report.appliedVariant,
    toleranceMm: report.toleranceMm, floorMm: report.toleranceFloorMm ?? null, warnings: report.warnings, destructive: report.destructive ?? [],
    deviationMm: report.maxDeviationMm, mesh: delivered && fingerprint(delivered),
    real: real && { lower: real.lower * k, upper: real.upper * k, closed: real.closed }, ms: Math.round(ms),
  };
}

it(`grupo ${group}`, async () => {
  const engine: typeof SimplifyModule = await import(/* @vite-ignore */ pathToFileURL(`${engineRoot}/src/engine/simplify/index.ts`).href);
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = `${outDir}/${group}.jsonl`;
  const done = new Set(fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => keyOf(JSON.parse(l))) : []);
  const only = nodeProcess.env.KURA_BATTERY_ONLY;
  for await (const piece of piecesOf(group)) {
    if (only && !new RegExp(only).test(piece.name)) continue;
    for (const request of piece.requests) {
      const key = keyOf({ group, piece: piece.name, request: JSON.stringify(request) } as BatteryRow);
      if (done.has(key)) continue;
      // Si la operación no termina, aquí queda cuál era.
      fs.writeFileSync(`${outDir}/${group}.now`, key);
      fs.appendFileSync(file, `${JSON.stringify(await measure(engine, piece, request))}\n`);
    }
  }
  expect(fs.existsSync(file)).toBe(true);
});
