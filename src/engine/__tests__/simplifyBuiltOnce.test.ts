/**
 * @file src/engine/__tests__/simplifyBuiltOnce.test.ts
 * @description Rendimiento de «Por tolerancia» sin cálculos repetidos: el BVH de cada resultado se arma una sola vez
 * por intento (la desviación muestreada y el chequeo denso lo comparten) y, en la sonda del piso, el del nivel 0 sirve
 * también al reintento con vértices fijos y a la densa exacta de la cifra. Si no halló nada, la segunda búsqueda vuelve a
 * armar el del nivel 0. Se cuenta `bvhOf` con el motor real.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest';

const counter = vi.hoisted(() => ({ bvh: 0 }));
vi.mock('../simplify/simplifyDeviation', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../simplify/simplifyDeviation')>();
  return { ...mod, bvhOf: (...args: Parameters<typeof mod.bvhOf>) => { counter.bvh++; return mod.bvhOf(...args); } };
});

import { simplifyMeshDetailed } from '../simplify';
import { makeObject } from './geometryTestUtils';
import { foldedBox } from './simplifyFloorMeshes';
import { meshFrom } from './simplifyBattery/pieces';
import { tray } from './simplifyThinMeshes';
import type { MeshData } from '../../types/kura';

/** Corre «Por tolerancia» y cuenta los intentos de meshoptimizer y los BVH armados. */
async function count(mesh: MeshData, toleranceMm: number) {
  let attempts = 0;
  let clock = 0;
  counter.bvh = 0;
  const { report } = await simplifyMeshDetailed(makeObject('f', mesh), { mode: 'tolerance', toleranceMm }, {
    now: () => (clock += 1000),
    onProgress: (phase) => {
      const m = /^simplify:(\d+)\//.exec(phase);
      if (m) attempts = Math.max(attempts, Number(m[1]));
    },
  });
  expect(attempts).toBeGreaterThan(0);
  return { report, attempts, bvh: counter.bvh };
}

describe('«Por tolerancia»: malla y BVH una vez por intento', () => {
  it('con piso: un BVH por intento, el de la original y el del nivel 0 que la segunda búsqueda vuelve a mirar', async () => {
    const { report, attempts, bvh } = await count(foldedBox(), 0.05);
    expect(report.warnings).toContain('tolerance_floor');
    expect(bvh).toBe(attempts + 2);
  });

  it('el reintento con vértices fijos usa el sólido de su intento base, sin armarlo de nuevo', async () => {
    const { report, attempts, bvh } = await count(await meshFrom(tray(0.35)), 0.25);
    expect(report.applied).toBe(true);
    // Aparte de los intentos: la original, el nivel que la segunda búsqueda vuelve a mirar y la medida del elegido.
    expect(bvh).toBeLessThanOrEqual(attempts + 3);
  });
});
