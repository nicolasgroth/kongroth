/**
 * @file src/engine/__tests__/simplifySurfaceCoverHints.test.ts
 * @description Lo que ahorra trabajo en el tope garantizado (`SurfaceCover`) sin cambiar la cifra: partir de los triángulos
 * ya hallados. Se cuenta, sin medir tiempo, cuántas distancias a un triángulo se calculan y cuántas búsquedas en toda la
 * malla se hacen; las cantidades son deterministas y entre paréntesis va la que da quitar esa parte. Va en su propio archivo
 * porque observa el módulo de distancias entero.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { expect, it, vi } from 'vitest';
import type { MeshData } from '../../types/kura';
import { bvhOf } from '../simplify/simplifyDeviation';
import { CoverLimit, SurfaceCover } from '../simplify/simplifySurfaceCover';
import { distanceSqToTriangle } from '../simplify/triangleDistance';
import { meshFrom } from './simplifyBattery/pieces';

vi.mock('../simplify/triangleDistance', { spy: true });

/** Cubo de 10 mm con sus caras partidas en `n` × `n` × 2, corrido `shift` mm. */
const cube = (n: number, shift = 0) => meshFrom((w) => w.Manifold.cube([10, 10, 10]).refine(n).translate([shift, shift, shift]));

/** Distancias calculadas y búsquedas en toda la malla al medir `from` contra `to`. */
function work(from: MeshData, to: MeshData): { distances: number; searches: number } {
  const bvh = bvhOf(to), search = vi.spyOn(bvh, 'closestPointToPoint');
  vi.mocked(distanceSqToTriangle).mockClear();
  const cover = new SurfaceCover(from, bvh, CoverLimit.measuring(1e-4));
  expect(cover.points() && cover.pieces()).toBe(true);
  return { distances: vi.mocked(distanceSqToTriangle).mock.calls.length, searches: search.mock.calls.length };
}

it('una cara cuyos vértices dieron el mismo triángulo no vuelve a medirse (3.551)', async () => {
  expect(work(await cube(8), await cube(1)).distances).toBeLessThan(2_500);
});

it('cada trozo parte de lo hallado junto a él (19.324) y se mira primero la esquina más cercana (11.722)', async () => {
  expect(work(await cube(1), await cube(8)).distances).toBeLessThan(10_000);
});

/** La misma malla con las caras en otro orden: una cada 1.009, para que las seguidas no sean vecinas. */
function shuffled(mesh: MeshData): MeshData {
  const count = mesh.indices.length / 3, indices = new Uint32Array(mesh.indices.length);
  for (let t = 0; t < count; t++) indices.set(mesh.indices.subarray(((t * 1009) % count) * 3, ((t * 1009) % count) * 3 + 3), t * 3);
  return { ...mesh, indices };
}

it('un vértice sin vecinos medidos parte de lo último que se halló, sin buscar en toda la malla (564)', async () => {
  // Corrido un poco, para que las dos mallas no compartan ningún vértice.
  expect(work(shuffled(await cube(24, 1e-5)), await cube(1)).searches).toBeLessThan(50);
});
