/**
 * @file src/engine/__tests__/pinchedShells.test.ts
 * @description Cuerpos que comparten vértices (`../io/pinchedShells.ts`): la cuenta que habilita «Separar cuerpos» es la
 * de las piezas que entrega el motor, y cada pieza sale cerrada y con su volumen. Una pieza que se toca a sí misma, o un
 * hueco que toca la pared, siguen siendo un solo cuerpo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { MeshData, Vec3 } from '../../types/kura';
import { computeMeshStats, splitDisconnectedParts } from '../index';
import { countMeshBodies, countMeshShells } from '../io/meshBodies';
import { pinchedShells } from '../io/pinchedShells';
import { boxTriangles, cubesAt, insideOut, rimPairs, shuffled, weldedMesh, type Box } from '../measure/__tests__/sharedCubesFixtures';
import { signedVolumeMm3 } from '../meshOrientation';
import { makeObject } from './geometryTestUtils';

const cubes = (...at: Vec3[]): Vec3[][] => boxTriangles(cubesAt(at));

/** Separa la malla: cada pieza sale cerrada y entre todas suman el volumen. Devuelve los volúmenes, de menor a mayor. */
async function pieces(mesh: MeshData): Promise<number[]> {
  const parts = await splitDisconnectedParts({ ...makeObject('o', mesh), stats: computeMeshStats(mesh) });
  const volumes = parts.map((p) => signedVolumeMm3(p.mesh));
  for (const p of parts) expect(computeMeshStats(p.mesh).isManifold).toBe(true);
  expect(volumes.reduce((a, b) => a + b, 0) / signedVolumeMm3(mesh)).toBeCloseTo(1, 4);
  return volumes.map(Math.round).sort((a, b) => a - b);
}

describe('dos cuerpos que comparten vértices', () => {
  const HALF: Box[] = [[[0, 0, 0], [40, 20, 20]], [[20, 0, 0], [20, 20, 20]]];
  it.each([
    ['un vértice', cubes([0, 0, 0], [40, 40, 40]), [64_000, 64_000]],
    ['una arista', cubes([0, 0, 0], [40, 40, 0]), [64_000, 64_000]],
    ['una arista, con los triángulos mezclados', shuffled(cubes([0, 0, 0], [40, 40, 0]), 3), [64_000, 64_000]],
    ['varias aristas: uno es la mitad del otro, mezclados', shuffled(boxTriangles(HALF), 4), [8_000, 16_000]],
    ['dos aristas y sus caras a medias, mezclados', shuffled(boxTriangles([[[0, 0, 0], [40, 40, 40]], [[40, 0, 0], [40, 40, 20]]]), 2), [32_000, 64_000]],
  ])('%s: son dos, como los separa el motor', async (_name, tris, volumes) => {
    const mesh = weldedMesh(tris);
    expect(countMeshShells(mesh)).toBe(1);
    expect(countMeshBodies(mesh)).toBe(2);
    expect(await pieces(mesh)).toEqual(volumes);
  });

  it('cada pieza conserva los colores de sus caras', async () => {
    const tris = shuffled(cubes([0, 0, 0], [40, 40, 0]), 3);
    const mesh = { ...weldedMesh(tris), faceColors: tris.map((t) => (t.reduce((s, p) => s + p[0] + p[1], 0) > 3 * 80 ? '#ff0000' : '#00ff00')) };
    const parts = await splitDisconnectedParts({ ...makeObject('o', mesh), stats: computeMeshStats(mesh) });
    expect(parts.map((p) => [...new Set(p.mesh.faceColors)].join()).sort()).toEqual(['#00ff00', '#ff0000']);
  });

  it('todo un contorno en común: siempre dos, que suman el original', async () => {
    for (const [a, b] of rimPairs(60)) {
      const mesh = weldedMesh([...a, ...b]);
      expect(countMeshBodies(mesh)).toBe(2);
      expect(await pieces(mesh)).toHaveLength(2);
    }
  });

  it('cajas al azar unidas por vértices: la cuenta es la de las piezas, que suman el original', async () => {
    let seed = 5, several = 0;
    const rnd = (n: number): number => (seed = (seed * 16807) % 2147483647) % n;
    const box = (): Box => {
      const at: Vec3 = [rnd(5), rnd(5), rnd(5)];
      return [at.map((x) => 5 * x) as Vec3, at.map((x) => 5 * (1 + rnd(Math.min(3, 6 - x)))) as Vec3];
    };
    for (let c = 0; c < 1500; c++) {
      const tris = boxTriangles([box(), box()]);
      const mesh = weldedMesh(c % 2 ? shuffled(tris, c) : tris);
      if (countMeshShells(mesh) !== 1) continue;
      const split = await pieces(mesh);
      expect(countMeshBodies(mesh), JSON.stringify(tris)).toBe(split.length);
      if (split.length > 1) several++;
    }
    expect(several).toBeGreaterThan(50);
  });
});

describe('un solo cuerpo', () => {
  /** Anillo de cubos en el que el primero y el último se tocan en una arista. */
  const ring = cubes([0, 0, 0], [40, 0, 0], [80, 0, 0], [80, 40, 0], [80, 80, 0], [40, 80, 0], [0, 80, 0], [-40, 80, 0], [-40, 40, 0]);
  it.each([
    ['dos cubos con una cara entera en común', cubes([0, 0, 0], [40, 0, 0])],
    ['una pieza que se toca a sí misma en una arista', ring],
    ['un hueco que toca una esquina por dentro', [...cubes([0, 0, 0]), ...insideOut(boxTriangles([[[0, 0, 0], [10, 10, 10]]]))]],
  ])('%s', (_name, tris) => {
    expect(countMeshBodies(weldedMesh(tris))).toBe(1);
  });

  it('una malla abierta que comparte un vértice con otra: no se reparte', () => {
    const mesh = weldedMesh(cubes([0, 0, 0], [40, 40, 40]).slice(1));
    expect(pinchedShells(mesh)).toBeNull();
    expect(countMeshBodies(mesh)).toBe(1);
  });
});
