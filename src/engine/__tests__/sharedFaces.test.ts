/**
 * @file src/engine/__tests__/sharedFaces.test.ts
 * @description Caras y vértices que están tal cual en dos mallas (`sharedFaces`): no dependen del orden de los índices ni
 * de vértices repetidos, y una cara con una esquina corrida no se da por igual.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { createPrimitiveMesh } from '../index';
import { sharedFaces } from '../simplify/sharedFaces';

type Mesh = { positions: ArrayLike<number>; indices: ArrayLike<number> };
const cornerAt = (m: Mesh, v: number) => [0, 1, 2].map((c) => m.positions[v * 3 + c] + 0).join();
const cornersOf = (m: Mesh, t: number) => [0, 1, 2].map((k) => cornerAt(m, m.indices[t * 3 + k])).sort().join(' ');

describe('sharedFaces', () => {
  it('halla cada cara aunque cambien el orden, el comienzo y los vértices estén repetidos', async () => {
    const a = await createPrimitiveMesh('sphere', { radius: 10, segments: 32 });
    const tris = a.indices.length / 3;
    // Sopa de triángulos en orden inverso y con otro comienzo.
    const positions = new Float32Array(tris * 9);
    for (let t = 0; t < tris; t++) {
      for (let k = 0; k < 3; k++) {
        const v = a.indices[(tris - 1 - t) * 3 + ((k + 1) % 3)] * 3;
        positions.set(a.positions.slice(v, v + 3), t * 9 + k * 3);
      }
    }
    const b = { positions, indices: Uint32Array.from({ length: tris * 3 }, (_, i) => i) };
    for (const [from, to] of [[a, b], [b, a]]) {
      const { sameFace, vertexFace, back } = sharedFaces(from, to);
      expect(sameFace).toHaveLength(tris);
      for (let t = 0; t < tris; t++) expect(back.sameFace[sameFace[t]]).toBe(t);
      for (let v = 0; v < back.vertexFace.length; v++) expect(cornersOf(from, back.vertexFace[v]).split(' ')).toContain(cornerAt(to, v));
      for (let t = 0; t < tris; t++) expect(cornersOf(to, sameFace[t])).toBe(cornersOf(from, t));
      expect(Math.min(...vertexFace)).toBeGreaterThanOrEqual(0);
    }
  });

  it('un vértice corrido no coincide y sus caras tampoco; −0 y 0 son lo mismo', () => {
    const square = { positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3] };
    const moved = { positions: [-0, 0, -0, 1, 0, 0, 1, 1, 0, 0, 1.001, 0], indices: [0, 1, 2, 0, 2, 3] };
    const { sameFace, vertexFace, back } = sharedFaces(square, moved);
    expect([...sameFace]).toEqual([0, -1]);
    expect(vertexFace[3]).toBe(-1);
    expect([...back.sameFace]).toEqual([0, -1]);
    expect(back.vertexFace[3]).toBe(-1);
    expect([vertexFace[0], vertexFace[1], vertexFace[2]].every((f) => f >= 0)).toBe(true);
  });
});
