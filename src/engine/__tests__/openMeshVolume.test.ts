/**
 * @file src/engine/__tests__/openMeshVolume.test.ts
 * @description Volumen de una malla abierta (`../meshStats.ts`, `../repair/meshTopology.ts`): no depende de dónde está la
 * malla, es exacto si lo que falta es plano, y una malla cerrada conserva su cifra.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { MeshData, Vec3 } from '../../types/kura';
import { boxTriangles, cubesAt, insideOut, weldedMesh } from '../measure/__tests__/sharedCubesFixtures';
import { computeMeshStats } from '../meshStats';
import { closureAndRim, isMeshClosed } from '../repair/meshTopology';

const moved = (tris: Vec3[][], by: Vec3): Vec3[][] => tris.map((t) => t.map((p) => p.map((x, d) => x + by[d]) as Vec3));
const volume = (mesh: MeshData) => computeMeshStats(mesh).volumeMm3;
const CUBES = boxTriangles(cubesAt([[0, 0, 0], [60, 0, 0], [120, 0, 0]]));

describe('Volumen de una malla abierta', () => {
  it('tres cubos y un triángulo menos: 192 000 en cualquier posición (antes, 186 666,7 al centrarla)', () => {
    for (const by of [[0, 0, 0], [-80, -20, 0], [500, -300, 70]] as Vec3[]) {
      const mesh = weldedMesh(moved(CUBES.slice(1), by));
      expect(volume(mesh)).toBeCloseTo(192_000, 1);
      expect(computeMeshStats(mesh).isManifold).toBe(false);
    }
  });

  it('una caja sin tapa mide lo que cabe hasta el borde', () => {
    const tris = boxTriangles([[[10, 20, 30], [40, 30, 20]]]);
    for (let face = 0; face < 6; face++) expect(volume(weldedMesh(tris.filter((_, t) => Math.floor(t / 2) !== face)))).toBeCloseTo(24_000, 2);
  });

  it('una malla cerrada, o al revés, mide lo mismo que antes', () => {
    expect(volume(weldedMesh(CUBES))).toBe(192_000);
    expect(volume(weldedMesh(insideOut(CUBES)))).toBe(192_000);
  });
});

describe('closureAndRim', () => {
  it('dice lo mismo que isMeshClosed y da el borde solo si la malla está abierta', () => {
    const touching = weldedMesh(boxTriangles(cubesAt([[0, 0, 0], [40, 0, 0]])));
    for (const mesh of [weldedMesh(CUBES), weldedMesh(CUBES.slice(1)), touching, { positions: [], indices: [] }]) {
      expect(closureAndRim(mesh.positions, mesh.indices).closed).toBe(isMeshClosed(mesh.positions, mesh.indices));
    }
    expect(closureAndRim(weldedMesh(CUBES).positions, weldedMesh(CUBES).indices).rim).toBeUndefined();
    // Dos cubos con una cara en común no son una malla cerrada, pero no les falta ninguna cara.
    expect(closureAndRim(touching.positions, touching.indices)).toEqual({ closed: false });
  });
});
