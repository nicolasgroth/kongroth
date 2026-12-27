/**
 * @file src/engine/measure/__tests__/volumeMesh.test.ts
 * @description Volumen real de un modelo dibujado en otra unidad y corregido con la escala («Escalar ×1000»), que se mide
 * en la malla de `../volumeMesh.ts`: el cruce y el hueco que se sale se ven como en milímetros; achicado por 1000, un
 * modelo no gana ni pierde cruces; y con escala 1 se mide la malla de siempre.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../types/kura';
import { computeRealVolume, worldRealVolume } from '../realVolume';
import { meshForVolume } from '../volumeMesh';
import { boxTriangles, cubesAt, insideOut, looseMesh, shuffled, weldedMesh, type Box } from './sharedCubesFixtures';

const uniform = (s: number): Vec3 => [s, s, s];
/** Los triángulos (en mm) dibujados en una unidad de `unit` mm y con la escala que lo corrige. */
const drawnIn = (unit: number, tris: Vec3[][], toMesh = weldedMesh) => ({ mesh: toMesh(tris.map((t) => t.map((p) => p.map((x) => x / unit) as Vec3))), scale: uniform(unit) });
/** Volumen real en mundo. */
const measured = async (obj: Parameters<typeof meshForVolume>[0]) => worldRealVolume(await computeRealVolume(meshForVolume(obj)), obj.scale);

/** Dos cubos de 100 mm encimados 50: 1 500 000 mm³; sumados, 2 000 000. */
const CROSSED = boxTriangles(cubesAt([[0, 0, 0], [50, 0, 0]], 100));
/** Cubo de 40 mm con un hueco de 20 que sobresale 5. */
const LEAKING = [...boxTriangles(cubesAt([[0, 0, 0]])), ...insideOut(boxTriangles(cubesAt([[25, 10, 10]], 20)))];

describe('modelo dibujado en otra unidad y agrandado con la escala', () => {
  it.each([['metros', 1000], ['pulgadas', 25.4], ['centímetros', 10], ['metros, en espejo', -1000]])('en %s: la unión de los dos cubos, no la suma', async (_unit, unit) => {
    const r = await measured(drawnIn(unit, CROSSED));
    expect(r).toMatchObject({ kind: 'united', count: 2 });
    expect(r.realMm3! / 1_500_000).toBeCloseTo(1, 5);
    expect(r.sumMm3 / 2_000_000).toBeCloseTo(1, 5);
  });

  it.each([['metros', 1000], ['pulgadas', 25.4]])('en %s: el hueco que se sale queda marcado', async (_unit, unit) => {
    const r = await measured(drawnIn(unit, LEAKING));
    expect(r.kind).toBe('uncovered');
    expect(r.sumMm3 / 56_000).toBeCloseTo(1, 4);
  });

  it('un hueco bien contenido no se marca y partes que solo se tocan no se cruzan', async () => {
    const hollow = [...boxTriangles(cubesAt([[0, 0, 0]])), ...insideOut(boxTriangles(cubesAt([[10, 10, 10]], 20)))];
    expect(await measured(drawnIn(1000, hollow))).toMatchObject({ kind: 'none' });
    expect(await measured(drawnIn(1000, boxTriangles(cubesAt([[0, 0, 0], [40, 0, 0]])), looseMesh))).toMatchObject({ kind: 'none' });
  });

  it('cajas y huecos al azar: el mismo resultado que en milímetros', async () => {
    let seed = 11;
    const rnd = (n: number): number => (seed = (seed * 16807) % 2147483647) % n;
    const box = (max: number): Box => {
      const at: Vec3 = [rnd(7), rnd(7), rnd(7)];
      return [at.map((x) => 5 * x) as Vec3, at.map((x) => 5 * (1 + rnd(Math.min(max, 8 - x)))) as Vec3];
    };
    const kinds = new Set<string>();
    for (let c = 0; c < 150; c++) {
      const tris = shuffled([...boxTriangles([box(7), box(7)].slice(rnd(2))), ...insideOut(boxTriangles([box(3)].slice(rnd(2))))], c + 1);
      const mm = await computeRealVolume(weldedMesh(tris));
      const metres = await measured(drawnIn(1000, tris));
      expect(metres.kind, JSON.stringify(tris)).toBe(mm.kind);
      expect(metres.realMm3 ?? metres.sumMm3).toBeCloseTo(mm.realMm3 ?? mm.sumMm3, 0);
      kinds.add(mm.kind);
    }
    expect([...kinds].sort()).toEqual(expect.arrayContaining(['none', 'uncovered', 'united']));
  });
});

describe('modelo grande achicado con una escala de 0,001', () => {
  it('conserva el cruce que tiene y no inventa uno entre partes que se tocan', async () => {
    const r = await measured(drawnIn(0.001, CROSSED));
    expect(r.kind).toBe('united');
    expect(r.realMm3! / 1_500_000).toBeCloseTo(1, 5);
    // Corridos 7,3 mm: las caras que se tocan no caen en un número exacto.
    const touching = boxTriangles(cubesAt([[7.3, 7.3, 7.3], [47.3, 7.3, 7.3]]));
    expect((await measured(drawnIn(0.001, touching, looseMesh))).kind).toBe('none');
    expect((await measured(drawnIn(0.001, LEAKING))).kind).toBe('uncovered');
  });
});

describe('meshForVolume', () => {
  const small = drawnIn(1000, CROSSED);

  it('con escala 1, chica, achicada o sin sentido, la misma malla', () => {
    for (const s of [1, 1.99, 0.001, 0, NaN, Infinity]) expect(meshForVolume({ mesh: small.mesh, scale: uniform(s) }), String(s)).toBe(small.mesh);
  });

  it('una malla que ya mide como en milímetros no se agranda, aunque su escala sea grande', () => {
    const mesh = weldedMesh(CROSSED);
    expect(meshForVolume({ mesh, scale: uniform(1000) })).toBe(mesh);
  });

  it('agranda por una potencia de dos, sin redondear, y repite el mismo objeto', () => {
    const big = meshForVolume(small);
    expect(big.enlargedBy).toBe(512);
    expect(big.indices).toBe(small.mesh.indices);
    expect(big.positions.map((x) => x / 512)).toEqual(small.mesh.positions);
    expect(meshForVolume({ mesh: small.mesh, scale: uniform(900) })).toBe(big);
    expect(meshForVolume({ mesh: small.mesh, scale: uniform(100) })).not.toBe(big);
  });
});
