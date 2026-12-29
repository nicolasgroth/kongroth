/**
 * @file src/engine/__tests__/simplifyThinDeviation.test.ts
 * @description La desviación que informa Simplificar en piezas con partes finísimas, contra el medidor de referencia
 * (`simplifyReference`): no queda bajo la real más que el margen declarado y «Por tolerancia» no entrega algo que se
 * aparte más de lo pedido. Un hilo eliminado aparta la superficie la mitad de su largo (el punto medio de sus aristas);
 * antes se informaba un tercio. Una membrana que tapaba una ventana se aparta en el interior de una cara, y un agujero de
 * 0,35 mm tapado en una bandeja de 300 mm, en un punto que no le toca a ningún muestreo por área. También: decidir
 * (`denseExceeds`) y medir (`denseDeviation`) responden lo mismo a los dos lados del límite, la cifra de lo aceptado cabe
 * en lo pedido, y «Sin pérdida» informa con la misma medida.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '../../types/kura';
import { createPrimitiveMesh } from '../index';
import { bvhOf, simplifyMeshDetailed, type SimplifyRequest } from '../simplify';
import { DENSE_NEGLIGIBLE_MM, denseDeviation, denseExceeds } from '../simplify/simplifyDenseDeviation';
import { makeObject } from './geometryTestUtils';
import { meshFrom, turned } from './simplifyBattery/pieces';
import { referenceDeviation, referenceMarginMm } from './simplifyReference';
import { bridgedSlot, coveredWindows, needleCube, thinPlate, threadedCubes, tray } from './simplifyThinMeshes';

const WIDTHS = [0.0002, 0.001, 0.01];
const LENGTHS = [0.2, 0.6, 2];
const THREADS = WIDTHS.flatMap((width) => LENGTHS.map((length) => ({ width, length })));

const copyOf = (m: MeshData): MeshData => ({ positions: m.positions.slice(), indices: m.indices.slice() });

/** Simplifica y compara la cifra informada y la tolerancia con la referencia sobre la malla ENTREGADA. */
async function expectHonest(mesh: MeshData, request: SimplifyRequest, spread = 6000) {
  const { mesh: out, report } = await simplifyMeshDetailed(makeObject('x', copyOf(mesh)), request);
  expect(out).not.toBeNull();
  const real = referenceDeviation(mesh, out!, { spread });
  expect(report.maxDeviationMm).toBeGreaterThanOrEqual(real - referenceMarginMm(real));
  if (request.mode === 'tolerance') {
    expect(report.maxDeviationMm).toBeLessThanOrEqual(request.toleranceMm);
    expect(real).toBeLessThanOrEqual(request.toleranceMm + referenceMarginMm(request.toleranceMm));
  }
  return { report, real };
}

describe('Simplificar: desviación informada en partes finísimas', () => {
  it.each(THREADS)('hilo de $width mm y $length mm de largo: por tolerancia no se pasa de lo pedido', async ({ width, length }) => {
    const mesh = await threadedCubes(length, width);
    // Entre un tercio y la mitad del largo: ahí se entregaba el hilo cortado informando un tercio.
    for (const rel of [0.35, 0.45]) {
      const { real } = await expectHonest(mesh, { mode: 'tolerance', toleranceMm: Number((length * rel).toFixed(4)) });
      expect(real).toBeLessThan(length / 2);
    }
  }, 60_000);

  it.each(THREADS)('hilo de $width mm y $length mm de largo: por cantidad informa lo que se movió', async ({ width, length }) => {
    const mesh = await threadedCubes(length, width);
    const { report } = await expectHonest(mesh, { mode: 'target', targetPercent: 55, onDestructive: 'force' });
    // El hilo desaparece: la superficie se aparta al menos la mitad de su largo.
    expect(report.maxDeviationMm).toBeGreaterThanOrEqual(length / 2 - referenceMarginMm(length / 2));
  }, 60_000);

  it('placa de 0,1 mm y aguja de 0,3 mm: la cifra informada es la real', async () => {
    for (const mesh of [await thinPlate(), await needleCube()]) {
      for (const toleranceMm of [0.05, 0.3]) await expectHonest(mesh, { mode: 'tolerance', toleranceMm });
    }
  }, 60_000);

  it.each([2, 8, 23, 30])('placa con ventanas tapadas, semilla %i: no se pasa de 0,9 mm', async (seed) => {
    // Las ventanas son chicas frente a la placa: con menos puntos el medidor no llega a su centro.
    await expectHonest(await coveredWindows(seed), { mode: 'tolerance', toleranceMm: 0.9 }, 100_000);
  }, 60_000);

  it.each([false, true])('bandeja de 300 mm con un agujero de 0,35 mm (girada: %s): no se tapa a 0,25 mm', async (turn) => {
    const upright = await meshFrom(tray(0.35));
    const mesh = turn ? await turned(upright) : upright;
    // Antes se tapaba informando 0,20 mm: el centro del tapón queda a 0,35 mm del borde.
    const { report } = await expectHonest(mesh, { mode: 'tolerance', toleranceMm: 0.25, onDestructive: 'force' });
    expect(report.genusAfter).toBe(report.genusBefore);
    const forced = await expectHonest(mesh, { mode: 'target', targetPercent: 30, onDestructive: 'force' });
    expect(forced.report.maxDeviationMm).toBeGreaterThan(0.34);
  }, 60_000);

  it('un resultado que queda justo en el límite informa una cifra que cabe en él', async () => {
    // Cortar el hilo aparta la superficie 0,3 mm: la medida, que puede sobrar 1 %, daría más que lo que ya se aseguró.
    const { report, real } = await expectHonest(await threadedCubes(0.6, 0.0002), { mode: 'tolerance', toleranceMm: 0.3 });
    expect(real).toBeCloseTo(0.3, 5);
    expect(report.maxDeviationMm).toBe(0.3);
  }, 60_000);

  it('un resultado que queda justo en el tope de la pieza no se da por destructivo', async () => {
    // El tope es un cuarto del lado menor, 2,5 mm. La mitad de este hilo son 2,495: con lo que puede sobrar, 2,515.
    const { report } = await expectHonest(await threadedCubes(4.99, 0.001), { mode: 'target', targetPercent: 55 });
    expect(report).toMatchObject({ applied: true, appliedVariant: 'requested', destructive: [], maxDeviationMm: 2.5 });
    const mesh = makeObject('x', await threadedCubes(0.6, 0.0002));
    const lossless = await simplifyMeshDetailed(mesh, { mode: 'lossless' }, { losslessLimits: { maxVolumePct: 0.01, maxDeviationMm: 0.3 } });
    expect(lossless.report.maxDeviationMm).toBe(0.3);
    expect(lossless.report.rejectedBy).not.toContain('deviation_high');
  }, 60_000);

  it('un hilo sobre una ranura: la segunda búsqueda, que fija las caras que se alejan, encuentra qué quitar', async () => {
    // Todos los vértices quedan en su lugar: sin la segunda búsqueda no se quitaba ningún triángulo.
    const { report } = await expectHonest(await bridgedSlot(), { mode: 'tolerance', toleranceMm: 0.3 });
    expect(report.trianglesAfter).toBeLessThan(report.trianglesBefore / 2);
    expect(report.maxDeviationMm).toBeLessThan(0.001);
  }, 60_000);

  it('placa con ventanas tapadas: la versión segura tampoco pasa de su tope (un cuarto del lado menor)', async () => {
    const { report } = await simplifyMeshDetailed(makeObject('x', await coveredWindows(79)), { mode: 'target', targetPercent: 20 });
    expect(report.appliedVariant).toBe('safe');
    expect(report.maxDeviationMm).toBeLessThanOrEqual(1);
  }, 60_000);

  it('por tolerancia, la versión segura tampoco se aparta más de lo pedido', async () => {
    // En las tres lo pedido cabe pero cambia mucho el volumen; la segura que lo reemplazaba se apartaba 3,86, 3,46 y 3,00 mm.
    const boxed = (hole: number, membrane: number) => meshFrom((w) => w.Manifold.cube([12, 12, 6], true).refine(3)
      .subtract(w.Manifold.cube([hole, hole, 20], true))
      .add(w.Manifold.cube([hole + 1, hole + 1, membrane], true).translate([0.1, 0.1, 0.4])).rotate([37, -52, 71]));
    const corner = await meshFrom((w) => w.Manifold.cube([30, 20, 4]).add(w.Manifold.cube([4, 20, 25])).refine(2));
    for (const [mesh, toleranceMm] of [[corner, 3.78], [await boxed(6, 0.01), 2.94], [await boxed(3, 0.1), 2.485]] as const) {
      const { report } = await expectHonest(mesh, { mode: 'tolerance', toleranceMm });
      expect(report.appliedVariant, `${toleranceMm} mm`).not.toBe('requested');
      expect(report.maxDeviationMm).toBeLessThanOrEqual(toleranceMm);
    }
  }, 60_000);

  it('con escala, la distancia que no se distingue de cero es la misma en milímetros', async () => {
    // Una lámina plana que solo pierde vértices: con escala 100, el ruido se informaba como 0,01 mm.
    const flat = await meshFrom((w) => w.Manifold.cube([1, 1, 1]).refine(6));
    const { report } = await simplifyMeshDetailed(makeObject('x', flat, { scale: [100, 100, 100] }), { mode: 'target', targetPercent: 20 });
    expect(report.applied).toBe(true);
    expect(report.maxDeviationMm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM * 1.0001);
  });

  it('«Sin pérdida» con escala: el ruido tampoco se informa agrandado', async () => {
    const flat = await meshFrom((w) => w.Manifold.cube([1, 1, 1]).refine(6));
    const { report } = await simplifyMeshDetailed(makeObject('x', flat, { scale: [100, 100, 100] }), { mode: 'lossless' });
    expect(report.applied).toBe(true);
    expect(report.maxDeviationMm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM * 1.0001);
  });

  it('«Sin pérdida» mide igual: un hilo que se corta se informa con la mitad de su largo y no se aplica', async () => {
    const mesh = await threadedCubes(0.6, 0.0002);
    const { report } = await simplifyMeshDetailed(makeObject('x', mesh), { mode: 'lossless' });
    expect(report.applied).toBe(false);
    expect(report.rejectedBy).toContain('deviation_high');
    expect(report.maxDeviationMm).toBeGreaterThan(0.29);
    expect(report.maxDeviationMm).toBeLessThanOrEqual(0.301);
  });
});

describe('Simplificar: decidir y medir con lo mismo', () => {
  it('`denseExceeds` acepta lo que `denseDeviation` informa y rechaza lo que queda bajo la desviación real', async () => {
    const pairs: Array<[MeshData, MeshData]> = [];
    for (const [mesh, percent] of [
      [await threadedCubes(0.6, 0.001), 55],
      [await needleCube(), 40],
      [await createPrimitiveMesh('sphere', { radius: 10, segments: 48 }), 30],
    ] as const) {
      const { mesh: out } = await simplifyMeshDetailed(makeObject('x', copyOf(mesh)), { mode: 'target', targetPercent: percent, onDestructive: 'force' });
      pairs.push([copyOf(mesh), out!]);
    }
    for (const [a, b] of pairs) {
      const aBvh = bvhOf(a), bBvh = bvhOf(b);
      const { maxMm } = denseDeviation(a, aBvh, b, bBvh);
      expect(maxMm).toBeGreaterThan(DENSE_NEGLIGIBLE_MM);
      // La cifra es un tope a lo más 1 % sobre la real: entre las dos, cualquiera de las respuestas es correcta.
      for (const rel of [1, 1.0005, 1.01, 2]) expect(denseExceeds(a, aBvh, b, bBvh, maxMm * rel), `${maxMm} × ${rel}`).toBe(false);
      for (const rel of [0.5, 0.9, 0.989]) expect(denseExceeds(a, aBvh, b, bBvh, maxMm * rel), `${maxMm} × ${rel}`).toBe(true);
    }
  }, 60_000);

  it('dos mallas iguales: sin desviación', async () => {
    const a = await threadedCubes(0.6, 0.001), b = copyOf(a);
    expect(denseDeviation(a, bvhOf(a), b, bvhOf(b)).maxMm).toBeLessThan(DENSE_NEGLIGIBLE_MM);
  });
});
