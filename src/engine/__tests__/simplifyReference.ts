/**
 * @file src/engine/__tests__/simplifyReference.ts
 * @description Medidor de referencia de la desviación entre dos mallas, solo para pruebas y sin usar el código que mide
 * Simplificar: puntos al azar con semilla fija sobre las caras **y las aristas** de las dos mallas, con la distancia
 * exacta de cada punto a la otra malla, en los dos sentidos. Cada arista y cada cara recibe un mínimo de puntos aunque
 * casi no tenga largo ni área (un hilo finísimo), y el resto se reparte por largo y por área. Desde los puntos más
 * lejanos de cada sentido se busca el máximo local moviéndose dentro de su propia cara o arista. Además lleva puntos
 * propios dentro de cada agujero que se haya tapado (`plugPoints`): un agujero de 0,35 mm en una cara de 300 mm no recibe
 * ninguno por área. Todo punto medido está en la malla, así que la cifra nunca pasa de la desviación real.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { BufferAttribute, BufferGeometry, Triangle, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { MeshData } from '../../types/kura';

type Shape = Pick<MeshData, 'positions' | 'indices'>;

/** Generador con semilla (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Margen con que se compara la cifra informada: 2 % o 0,001 mm, lo que sea mayor. */
export const referenceMarginMm = (mm: number): number => Math.max(0.001, 0.02 * mm);

/** Puntos de más que se reparten por área y por largo, y puntos fijos por cara y por arista. */
export interface ReferenceOptions { spread?: number; perFace?: number; perEdge?: number; seed?: number }

function bvhCopy(mesh: Shape): MeshBVH {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  // Copia: `MeshBVH` reordena los índices que recibe.
  g.setIndex(new BufferAttribute(Uint32Array.from(mesh.indices), 1));
  return new MeshBVH(g);
}

/** Un punto medido: triángulo y pesos baricéntricos (en una arista, uno de los tres es 0). */
interface Sample { d: number; t: number; w: [number, number, number] }

const KEPT = 24;

/** Puntos por cada borde vivo, y ángulo (grados) desde el que una arista cuenta como borde. */
const PLUG = { points: 40, edgeDeg: 25, maxRims: 4000 } as const;

/**
 * Puntos en el espacio dentro de los bordes vivos de `mesh`: su centro y combinaciones al azar de sus vértices. El borde de
 * un agujero es un lazo de aristas vivas; si se tapó, el punto más cercano del otro sólido cae sobre el tapón. Solo sirve
 * para elegir dónde medir.
 */
function plugPoints(mesh: Shape, random: () => number): Vector3[] {
  const P = mesh.positions, I = mesh.indices;
  const at = (v: number) => new Vector3().fromArray(P, v * 3);
  const parent = Int32Array.from({ length: P.length / 3 }, (_, v) => v);
  const root = (v: number): number => { while (parent[v] !== v) v = parent[v] = parent[parent[v]]; return v; };
  const normals = new Map<string, Vector3>();
  const sharp = Math.cos((PLUG.edgeDeg * Math.PI) / 180);
  const onRim = new Set<number>();
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [at(I[t]), at(I[t + 1]), at(I[t + 2])];
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    for (let k = 0; k < 3; k++) {
      const u = I[t + k], v = I[t + ((k + 1) % 3)];
      const other = normals.get(`${v},${u}`);
      if (!other) { normals.set(`${u},${v}`, normal); continue; }
      if (other.dot(normal) > sharp) continue;
      parent[root(u)] = root(v);
      onRim.add(u).add(v);
    }
  }
  const rims = new Map<number, number[]>();
  for (const v of onRim) rims.set(root(v), [...(rims.get(root(v)) ?? []), v]);
  const points: Vector3[] = [];
  for (const rim of [...rims.values()].slice(0, PLUG.maxRims)) {
    const center = rim.reduce((sum, v) => sum.add(at(v)), new Vector3()).divideScalar(rim.length);
    points.push(center);
    for (let i = 1; i < PLUG.points; i++) {
      const pick = () => at(rim[Math.floor(random() * rim.length)]);
      points.push(pick().lerp(pick(), random()).lerp(center, random()));
    }
  }
  return points;
}

/** Peso de cada esquina de la cara `t` en el punto `p`, que está sobre ella. */
function weightsOn(mesh: Shape, t: number, p: Vector3): [number, number, number] {
  const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(mesh.positions, mesh.indices[t * 3 + k] * 3));
  const w = Triangle.getBarycoord(p, a, b, c, new Vector3());
  if (!w) return [1, 0, 0];
  const [x, y, z] = [Math.max(0, w.x), Math.max(0, w.y), Math.max(0, w.z)];
  return [x / (x + y + z), y / (x + y + z), z / (x + y + z)];
}

function oneWay(from: Shape, to: MeshBVH, random: () => number, opts: Required<Omit<ReferenceOptions, 'seed'>>, plugs: { own: MeshBVH; points: Vector3[] }): number {
  const P = from.positions, I = from.indices;
  const tris = I.length / 3;
  const p = new Vector3(), hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const distance = (t: number, w: readonly number[], shape: Shape = from): number => {
    p.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const v = shape.indices[t * 3 + k] * 3;
      p.x += w[k] * P[v]; p.y += w[k] * P[v + 1]; p.z += w[k] * P[v + 2];
    }
    return to.closestPointToPoint(p, hit)!.distance;
  };
  let top: Sample[] = [];
  const visit = (t: number, w: [number, number, number]) => {
    const d = distance(t, w);
    if (top.length < KEPT || d > top[top.length - 1].d) {
      top.push({ d, t, w });
      top.sort((x, y) => y.d - x.d);
      top = top.slice(0, KEPT);
    }
  };
  const corner = (t: number, k: number) => new Vector3().fromArray(P, I[t * 3 + k] * 3);
  const face = (t: number) => {
    const r = Math.sqrt(random()), s = random();
    visit(t, [1 - r, r * (1 - s), r * s]);
  };
  const edge = (t: number, k: number) => {
    const s = random();
    const w: [number, number, number] = [0, 0, 0];
    w[k] = 1 - s; w[(k + 1) % 3] = s;
    visit(t, w);
  };
  const area = new Float64Array(tris), length = new Float64Array(tris * 3);
  let areaSum = 0, lengthSum = 0;
  for (let t = 0; t < tris; t++) {
    const [a, b, c] = [corner(t, 0), corner(t, 1), corner(t, 2)];
    length[t * 3] = a.distanceTo(b); length[t * 3 + 1] = b.distanceTo(c); length[t * 3 + 2] = c.distanceTo(a);
    area[t] = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
    areaSum += area[t];
    lengthSum += length[t * 3] + length[t * 3 + 1] + length[t * 3 + 2];
  }
  let areaCarry = random(), lengthCarry = random();
  for (let t = 0; t < tris; t++) {
    areaCarry += (opts.spread * area[t]) / (areaSum || 1);
    const faces = Math.floor(areaCarry);
    areaCarry -= faces;
    for (let i = 0; i < opts.perFace + faces; i++) face(t);
    for (let k = 0; k < 3; k++) {
      lengthCarry += (opts.spread * length[t * 3 + k]) / (lengthSum || 1);
      const edges = Math.floor(lengthCarry);
      lengthCarry -= edges;
      for (let i = 0; i < opts.perEdge + edges; i++) edge(t, k);
    }
  }
  // Dentro de los agujeros tapados: el punto de esta malla más cercano a cada punto propuesto.
  const { own, points } = plugs;
  const index = own.geometry.index!;
  const ordered: Shape = { positions: P, indices: Uint32Array.from(index.array) };
  const placed = points.map((q) => {
    const { point, faceIndex } = own.closestPointToPoint(q)!;
    return { d: to.closestPointToPoint(point, hit)!.distance, faceIndex, point };
  }).sort((x, y) => y.d - x.d).slice(0, KEPT);
  // `own` guarda sus caras en otro orden: las muestras de aquí llevan la cara en ese orden.
  const plugged: Sample[] = placed.map(({ d, faceIndex, point }) => ({ d, t: faceIndex, w: weightsOn(ordered, faceIndex, point) }));
  // Máximo local desde los más lejanos: pasos al azar cada vez más cortos, siempre dentro de la misma cara o arista.
  let worst = 0;
  for (const [s, shape] of [...top.map((x) => [x, from] as const), ...plugged.map((x) => [x, ordered] as const)]) {
    let { d, w } = s;
    for (let step = 0.25; step > 1e-4; step *= 0.7) {
      for (let i = 0; i < 6; i++) {
        const next = w.map((x) => (x === 0 ? 0 : Math.max(0, x + step * (2 * random() - 1))));
        const sum = next[0] + next[1] + next[2];
        if (!(sum > 0)) continue;
        const cand = next.map((x) => x / sum) as [number, number, number];
        const dc = distance(s.t, cand, shape);
        if (dc > d) { d = dc; w = cand; }
      }
    }
    worst = Math.max(worst, d);
  }
  return worst;
}

/** Desviación de referencia entre `a` y `b` (unidades de las mallas), en los dos sentidos. */
export function referenceDeviation(a: Shape, b: Shape, options: ReferenceOptions = {}): number {
  const opts = { spread: options.spread ?? 60_000, perFace: options.perFace ?? 2, perEdge: options.perEdge ?? 3 };
  const random = seededRandom(options.seed ?? 20261227);
  const aBvh = bvhCopy(a), bBvh = bvhCopy(b);
  return Math.max(
    oneWay(a, bBvh, random, opts, { own: aBvh, points: plugPoints(b, random) }),
    oneWay(b, aBvh, random, opts, { own: bBvh, points: plugPoints(a, random) }),
  );
}
