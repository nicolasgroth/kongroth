/**
 * @file src/engine/__tests__/simplifyBattery/referenceBound.ts
 * @description Desviación real entre dos mallas encerrada entre dos cifras, solo para pruebas y sin usar el código que
 * mide Simplificar: ramificación y poda sobre los triángulos de las dos mallas. Se guarda en una cola el tope de cada
 * triángulo (la menor de dos cotas: distancia de su centro más su radio, o la mayor distancia de sus esquinas a un mismo
 * triángulo de la otra malla) y siempre se parte a la mitad el de tope más alto. `lower` es un punto medido; `upper`, el
 * tope del primero de la cola al terminar. Si se acaban las consultas, `closed` es false y solo vale `lower`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { BufferAttribute, BufferGeometry, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { MeshData } from '../../../types/kura';

type Shape = Pick<MeshData, 'positions' | 'indices'>;

export interface ReferenceBound { lower: number; upper: number; closed: boolean }

export interface BoundOptions {
  /** Se termina cuando el tope queda a esta fracción de lo medido. */
  gapRel?: number;
  /** …o bajo esta distancia (mm). */
  floor?: number;
  /** Consultas a la otra malla, como máximo. */
  maxQueries?: number;
}

interface Corner { p: Vector3; d: number; face: number }
interface Piece { corners: [Corner, Corner, Corner]; side: number; upper: number }

/** Cola con el mayor `upper` primero. */
class PieceHeap {
  private readonly items: Piece[] = [];
  get top(): Piece | undefined { return this.items[0]; }

  push(piece: Piece): void {
    const a = this.items;
    let i = a.push(piece) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (a[up].upper >= piece.upper) break;
      a[i] = a[up];
      i = up;
    }
    a[i] = piece;
  }

  pop(): Piece | undefined {
    const a = this.items, first = a[0], last = a.pop();
    if (!last || a.length === 0) return first;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= a.length) break;
      if (child + 1 < a.length && a[child + 1].upper > a[child].upper) child++;
      if (a[child].upper <= last.upper) break;
      a[i] = a[child];
      i = child;
    }
    a[i] = last;
    return first;
  }
}

class Surface {
  readonly bvh: MeshBVH;
  private readonly triangle = new Triangle();
  private readonly closest = new Vector3();

  constructor(readonly mesh: Shape) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(mesh.positions, 3));
    // Copia: `MeshBVH` reordena los índices que recibe.
    g.setIndex(new BufferAttribute(Uint32Array.from(mesh.indices), 1));
    this.bvh = new MeshBVH(g);
  }

  nearest(p: Vector3): Corner {
    const hit = this.bvh.closestPointToPoint(p)!;
    return { p, d: hit.distance, face: hit.faceIndex };
  }

  distanceToFace(p: Vector3, face: number): number {
    const g = this.bvh.geometry, position = g.attributes.position as BufferAttribute, index = g.index!;
    this.triangle.setFromAttributeAndIndices(position, index.getX(face * 3), index.getX(face * 3 + 1), index.getX(face * 3 + 2));
    return this.triangle.closestPointToPoint(p, this.closest).distanceTo(p);
  }
}

export function referenceBound(a: Shape, b: Shape, options: BoundOptions = {}): ReferenceBound {
  const { gapRel = 0.002, floor = 5e-4, maxQueries = 400_000 } = options;
  const surfaces = [new Surface(b), new Surface(a)];
  const heap = new PieceHeap();
  let lower = 0, queries = 0;
  const measure = (p: Vector3, side: number): Corner => {
    queries++;
    const corner = surfaces[side].nearest(p);
    if (corner.d > lower) lower = corner.d;
    return corner;
  };
  const enough = () => Math.max(lower * (1 + gapRel), floor);
  const add = (corners: [Corner, Corner, Corner], side: number, most: number) => {
    const [x, y, z] = corners;
    let upper = most;
    const cover = (face: number) => {
      let far = 0;
      for (const c of corners) far = Math.max(far, surfaces[side].distanceToFace(c.p, face));
      if (far < upper) upper = far;
    };
    cover(x.face);
    if (y.face !== x.face) cover(y.face);
    if (z.face !== x.face && z.face !== y.face) cover(z.face);
    if (upper <= enough()) return;
    const center = measure(new Vector3().add(x.p).add(y.p).add(z.p).multiplyScalar(1 / 3), side);
    cover(center.face);
    upper = Math.min(upper, center.d + Math.max(center.p.distanceTo(x.p), center.p.distanceTo(y.p), center.p.distanceTo(z.p)));
    if (upper > enough()) heap.push({ corners, side, upper });
  };
  [a, b].forEach((mesh, side) => {
    const { positions: P, indices: I } = mesh;
    const corners = Array.from({ length: P.length / 3 }, (_, v) => measure(new Vector3().fromArray(P, v * 3), side));
    for (let t = 0; t < I.length; t += 3) add([corners[I[t]], corners[I[t + 1]], corners[I[t + 2]]], side, Infinity);
  });
  while (heap.top && heap.top.upper > enough()) {
    if (queries >= maxQueries) return { lower, upper: heap.top.upper, closed: false };
    const { corners: [x, y, z], side, upper } = heap.pop()!;
    // La mitad por el lado más largo.
    const xy = x.p.distanceToSquared(y.p), yz = y.p.distanceToSquared(z.p), zx = z.p.distanceToSquared(x.p);
    const [u, v, w] = xy >= yz && xy >= zx ? [x, y, z] : yz >= zx ? [y, z, x] : [z, x, y];
    const mid = measure(new Vector3().addVectors(u.p, v.p).multiplyScalar(0.5), side);
    add([u, mid, w], side, upper);
    add([mid, v, w], side, upper);
  }
  return { lower, upper: Math.max(enough(), heap.top?.upper ?? 0), closed: true };
}
