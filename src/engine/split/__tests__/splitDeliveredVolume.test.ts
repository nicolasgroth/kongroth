/**
 * @file src/engine/split/__tests__/splitDeliveredVolume.test.ts
 * @description La malla de cada pieza de Dividir tiene el volumen que se informa. Una pieza que se toca a sí misma en una
 * arista perdía un pedazo entero al reconstruirla para cerrarla (16 769 mm³ informados y 13 502 entregados); ahora se
 * entrega completa. Si ningún cierre conserva el volumen, sale `SPLIT_PART_LESS_MATERIAL` con lo que falta y la pieza
 * informa el de su malla.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { ManifoldToplevel } from 'manifold-3d';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MeshData, SceneObject, Vec3 } from '../../../types/kura';

const closer = { lose: 0 };
vi.mock('../splitMeshClean', async (orig) => {
  const real = await orig<typeof import('../splitMeshClean')>();
  return {
    ...real,
    // Con `lose`, las primeras piezas «cierran» achicadas a la mitad de su alto.
    closeSplitMesh: (...args: Parameters<typeof real.closeSplitMesh>): ReturnType<typeof real.closeSplitMesh> => {
      const out = real.closeSplitMesh(...args);
      if (closer.lose === 0) return out;
      closer.lose--;
      return { ...out, mesh: { ...out.mesh, positions: out.mesh.positions.map((x, i) => (i % 3 === 1 ? x / 2 : x)) } };
    },
  };
});

const { makeObject } = await import('../../__tests__/geometryTestUtils');
const { localizeEngineWarning } = await import('../../engineErrors');
const { initManifoldEngine, manifoldToMeshData } = await import('../../manifoldKernel');
const { signedVolumeMm3 } = await import('../../meshOrientation');
const { computeMeshStats } = await import('../../meshStats');
const { executeBedSplitGeometry, planBedSplit } = await import('..');
const { rebuildParts } = await import('../splitFinish');

let w: ManifoldToplevel;
beforeAll(async () => {
  w = await initManifoldEngine();
});
afterEach(() => {
  closer.lose = 0;
});

const BED = { widthMm: 400, depthMm: 400, heightMm: 400 };
const DOWEL = { type: 'dowel' as const, size: 3, depth: 6, tolerance: 0.25, count: 1 };

/** Cuerpo de `size` con una tira en X y otra en Y (sección en L), corrido `at` y girado 90° en X; cortes en las tiras y en `cut`. */
function stripped([width, depth, height]: Vec3, [sx, sy]: [number, number], cut: number, at: Vec3) {
  const box = (lo: Vec3, hi: Vec3) => w.Manifold.cube([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]).translate(lo);
  const solid = w.Manifold.union([box([-width, -depth, 0], [0, 0, height]), box([0, -depth, 0], [sx, 0, height]), box([-width, 0, 0], [0, sy, height])]).translate(at).rotate([90, 0, 0]);
  const cuts = [{ axis: 'x' as const, positionMm: at[0] }, { axis: 'z' as const, positionMm: at[1] }, { axis: 'y' as const, positionMm: -(at[2] + cut) }];
  return { mesh: manifoldToMeshData(solid), cuts };
}

const CASES: Array<[string, () => ReturnType<typeof stripped>]> = [
  ['27,84 × 19,86 × 48,41', () => stripped([27.84, 19.86, 48.41], [1.72, 2.1], 23.2, [3.7, 1.92, 35.01])],
  ['33,13 × 21,15 × 45,63', () => stripped([33.13, 21.15, 45.63], [0.94, 0.65], 16.4, [6.38, 7.37, 45.85])],
  ['29,72 × 14,14 × 36,48', () => stripped([29.72, 14.14, 36.48], [1.91, 1.43], 20.1, [-1.09, 11.23, 20.56])],
];

async function split(obj: SceneObject, cuts: ReturnType<typeof stripped>['cuts'], connector: typeof DOWEL | null) {
  const plan = await planBedSplit(obj, BED, { connector, manualCuts: cuts });
  return executeBedSplitGeometry(obj, plan, { connector });
}

describe('la malla entregada tiene el volumen informado', () => {
  it.each(CASES)('%s: cada pieza sale cerrada y completa, con conector y sin él', async (_name, make) => {
    const { mesh, cuts } = make();
    for (const connector of [DOWEL, null]) {
      const res = await split(makeObject('o', mesh), cuts, connector);
      for (const p of res.parts) {
        expect(computeMeshStats(p.mesh).isManifold, p.code).toBe(true);
        expect(Math.abs(signedVolumeMm3(p.mesh) - p.volumeMm3), p.code).toBeLessThan(1);
      }
      expect(res.warnings.some((x) => x.code === 'SPLIT_PART_LESS_MATERIAL')).toBe(false);
    }
  });

  it('un modelo pintado: las piezas también salen completas, con su pintura', async () => {
    const { mesh, cuts } = CASES[0][1]();
    const painted: MeshData = { ...mesh, faceColors: Array.from({ length: mesh.indices.length / 3 }, (_, t) => (t % 2 ? '#ff0000' : '#00ff00')) };
    const res = await split(makeObject('o', painted), cuts, null);
    for (const p of res.parts) {
      expect(Math.abs(signedVolumeMm3(p.mesh) - p.volumeMm3), p.code).toBeLessThan(1);
      expect(p.mesh.faceColors, p.code).toContain('#ff0000');
    }
  });

  it('si a la malla le falta material: aviso con lo que falta, y se informa el volumen de la malla', async () => {
    const obj = makeObject('o', manifoldToMeshData(w.Manifold.cube([40, 30, 60])));
    const cuts = [{ axis: 'z' as const, positionMm: 15 }];
    const whole = await split(obj, cuts, null);
    closer.lose = 1;
    const res = await split(obj, cuts, null);
    const [bad, good] = res.parts;
    const missing = whole.parts[0].volumeMm3 / 2;
    expect(bad.volumeMm3).toBeCloseTo(missing, 1);
    expect(good.volumeMm3).toBeCloseTo(whole.parts[1].volumeMm3, 6);
    const warnings = res.warnings.filter((x) => x.code === 'SPLIT_PART_LESS_MATERIAL');
    expect(warnings).toEqual([{ code: 'SPLIT_PART_LESS_MATERIAL', params: { code: bad.code, missingMm3: expect.closeTo(missing, 0) } }]);
    expect(localizeEngineWarning('es', warnings[0])).toBe(`A la pieza ${bad.code} le faltan ${warnings[0].params.missingMm3} mm³ de material respecto del corte: revísala antes de imprimir o mueve un poco los cortes.`);
  });

  it('al rehacer una pieza, su aviso anterior se retira y el de las demás queda', async () => {
    const m = w.Manifold.cube([40, 30, 15]);
    const body = { id: 0, code: 'A1', cell: [0, 0, 0], m, adds: [], subs: [], labels: [] } as unknown as Parameters<typeof rebuildParts>[1] extends Map<number, infer B> ? B : never;
    const less = (code: string) => ({ code: 'SPLIT_PART_LESS_MATERIAL' as const, params: { code, missingMm3: 5 } });
    const warnings = [less('A1'), less('B1')];
    const parts = [] as unknown as Parameters<typeof rebuildParts>[3];
    rebuildParts(w, new Map([[0, body]]), [0], parts, new Map([[0, 0]]), warnings);
    m.delete();
    expect(parts[0].volumeMm3).toBeCloseTo(18_000, 2);
    expect(warnings).toEqual([less('B1')]);
  });
});
