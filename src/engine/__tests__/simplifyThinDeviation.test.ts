/**
 * @file src/engine/__tests__/simplifyThinDeviation.test.ts
 * @description La desviación que informa Simplificar en piezas con partes finísimas, contra el medidor de referencia
 * (`simplifyReference`): no queda bajo la real más que el margen declarado y «Por tolerancia» no entrega algo que se
 * aparte más de lo pedido. Un hilo eliminado aparta la superficie la mitad de su largo (el punto medio de sus aristas);
 * antes se informaba un tercio. Una membrana que tapaba una ventana se aparta en el interior de una cara. También: decidir
 * (`denseExceeds`) y medir (`denseDeviation`) responden lo mismo a los dos lados del límite, y «Sin pérdida» informa con
 * la misma medida.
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
import { referenceDeviation, referenceMarginMm } from './simplifyReference';
import { coveredWindows, needleCube, thinPlate, threadedCubes } from './simplifyThinMeshes';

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

  // Cada semilla es un caso en que falla la prueba si se quita lo que nombra.
  it.each([
    { seed: 8, toleranceMm: 0.9, covers: 'buscar el máximo en cada zona de cada cara' },
    { seed: 23, toleranceMm: 0.9, covers: 'comprobar el resultado con la cifra que se informa' },
  ])('placa con ventanas tapadas, semilla $seed a $toleranceMm mm: $covers', async ({ seed, toleranceMm }) => {
    // Las ventanas son chicas frente a la placa: con menos puntos el medidor no llega a su centro.
    await expectHonest(await coveredWindows(seed), { mode: 'tolerance', toleranceMm }, 100_000);
  }, 60_000);

  it('placa con ventanas tapadas: la versión segura tampoco pasa de su tope (un cuarto del lado menor)', async () => {
    const { report } = await simplifyMeshDetailed(makeObject('x', await coveredWindows(79)), { mode: 'target', targetPercent: 20 });
    expect(report.appliedVariant).toBe('safe');
    expect(report.maxDeviationMm).toBeLessThanOrEqual(1);
  }, 60_000);

  it.each([
    { seed: 2, atMost: 560, covers: 'el reintento fija también los vértices de las aristas que se alejan (sin eso, 580)' },
    { seed: 30, atMost: 560, covers: 'un reintento con más caras que lo ya hallado no guía la búsqueda (sin eso, 576)' },
  ])('placa con ventanas tapadas, semilla $seed: $covers', async ({ seed, atMost }) => {
    const { report } = await expectHonest(await coveredWindows(seed), { mode: 'tolerance', toleranceMm: 0.9 });
    expect(report.trianglesAfter).toBeLessThanOrEqual(atMost);
  }, 60_000);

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
  it('`denseExceeds` responde lo mismo que comparar `denseDeviation` con el límite', async () => {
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
      for (const rel of [0.5, 0.99, 0.9995, 1, 1.0005, 1.01, 2]) {
        expect(denseExceeds(a, aBvh, b, bBvh, maxMm * rel), `${maxMm} × ${rel}`).toBe(maxMm > maxMm * rel);
      }
    }
  }, 60_000);

  it('dos mallas iguales: sin desviación', async () => {
    const a = await threadedCubes(0.6, 0.001), b = copyOf(a);
    expect(denseDeviation(a, bvhOf(a), b, bvhOf(b)).maxMm).toBeLessThan(DENSE_NEGLIGIBLE_MM);
  });
});
