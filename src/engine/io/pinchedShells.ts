/**
 * @file src/engine/io/pinchedShells.ts
 * @description Cuerpos que comparten vértices. Un STL con dos cuerpos que se tocan en un punto o en una arista llega con
 * esos vértices fundidos y, contado por vértices, parece uno solo; «Separar cuerpos» entrega los dos. Aquí las caras se
 * unen por aristas: en una de dos caras no hay duda; en una de más, van juntas las que ya lo están por el resto de su
 * superficie. Dos caras iguales y opuestas se anulan, como en Manifold: dos cuerpos con una cara entera en común son uno.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshData } from '../../types/kura';

export interface PinchedShells {
  count: number;
  /** Casco de cada triángulo. Los que se anulan van en el 0: de a pares no suman volumen ni lo abren. */
  shellOfTri: Int32Array;
  /** Un vértice de cada casco que no comparta con otro (si los comparte todos, cualquiera). */
  ownVertex: Int32Array;
}

/** Las caras de una arista de más de dos, según el sentido en que la recorren. */
interface CrowdedEdge {
  /** Su vértice de menor índice. */
  v: number;
  out: number[];
  back: number[];
}

const nextOf = (h: number): number => (h % 3 === 2 ? h - 2 : h + 1);
const prevOf = (h: number): number => (h % 3 === 0 ? h + 2 : h - 1);
const triOf = (h: number): number => (h / 3) | 0;
/** Marca de `out` y `back`: más de una cara en ese sentido. */
const SEVERAL = -1;

/** Las esquinas de cada vértice: las de `v` van de `start[v]` a `start[v + 1]` en `list`. */
function cornersByVertex(T: Uint32Array, corners: number, vertices: number): { start: Int32Array; list: Int32Array } {
  const start = new Int32Array(vertices + 1);
  for (let h = 0; h < corners; h++) start[T[h] + 1]++;
  for (let v = 0; v < vertices; v++) start[v + 1] += start[v];
  const list = new Int32Array(corners);
  const at = start.slice(0, vertices);
  for (let h = 0; h < corners; h++) list[at[T[h]]++] = h;
  return { start, list };
}

/** Los cascos de la malla unida por aristas (ver cabecera); null si no cierra. Lineal en los triángulos. */
export function pinchedShells({ positions, indices: T }: Pick<MeshData, 'positions' | 'indices'>): PinchedShells | null {
  const tris = triOf(T.length);
  const vertices = triOf(positions.length);
  const { start, list } = cornersByVertex(T, 3 * tris, vertices);

  const parent = new Int32Array(tris);
  for (let t = 0; t < tris; t++) parent[t] = t;
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const union = (a: number, b: number): void => {
    parent[find(a)] = find(b);
  };

  // Las aristas de `v` hacia vértices mayores (así cada una se ve una vez): qué cara la recorre de ida y cuál de vuelta.
  const out = new Int32Array(vertices), back = new Int32Array(vertices);
  const crowded: CrowdedEdge[] = [];
  /** Arista de más de dos caras entre `v` y `x`: la última creada para `x`, si es de este `v`. */
  const crowdedTo = (v: number, x: number): CrowdedEdge => {
    let edge = lastCrowded.get(x);
    if (edge?.v !== v) {
      lastCrowded.set(x, (edge = { v, out: [], back: [] }));
      crowded.push(edge);
    }
    return edge;
  };
  const lastCrowded = new Map<number, CrowdedEdge>();
  for (let v = 0; v < vertices; v++) {
    for (let k = start[v]; k < start[v + 1]; k++) {
      const x = T[nextOf(list[k])], y = T[prevOf(list[k])], t = triOf(list[k]);
      if (x > v) out[x] = out[x] ? SEVERAL : t + 1;
      if (y > v) back[y] = back[y] ? SEVERAL : t + 1;
    }
    for (let k = start[v]; k < start[v + 1]; k++) {
      const x = T[nextOf(list[k])], y = T[prevOf(list[k])], t = triOf(list[k]);
      if (x > v) {
        if (out[x] === SEVERAL || back[x] === SEVERAL) crowdedTo(v, x).out.push(t);
        else if (!back[x]) return null;
        else union(t, back[x] - 1);
      }
      if (y > v) {
        if (out[y] === SEVERAL || back[y] === SEVERAL) crowdedTo(v, y).back.push(t);
        else if (!out[y]) return null;
      }
    }
    for (let k = start[v]; k < start[v + 1]; k++) {
      const x = T[nextOf(list[k])], y = T[prevOf(list[k])];
      out[x] = back[x] = out[y] = back[y] = 0;
    }
  }

  const isVoid = new Uint8Array(tris);
  /** Empareja las caras de ida y de vuelta con la misma clave y deja en la arista las que sobran. Lineal en las caras. */
  const pairUp = (edge: CrowdedEdge, keyOf: (t: number) => number, onPair?: (a: number, b: number) => void): void => {
    const waiting = new Map<number, number[]>();
    for (const b of edge.back) {
      const same = waiting.get(keyOf(b));
      if (same) same.push(b);
      else waiting.set(keyOf(b), [b]);
    }
    const paired = new Set<number>();
    edge.out = edge.out.filter((a) => {
      const b = waiting.get(keyOf(a))?.pop();
      if (b === undefined) return true;
      paired.add(b);
      onPair?.(a, b);
      return false;
    });
    edge.back = edge.back.filter((b) => !paired.has(b));
  };
  const cornerSum = (t: number): number => T[3 * t] + T[3 * t + 1] + T[3 * t + 2];
  for (const edge of crowded) {
    if (edge.out.length !== edge.back.length) return null;
    // Con la arista en común y recorrida al revés, basta que el tercer vértice sea el mismo.
    pairUp(edge, cornerSum, (a, b) => (isVoid[a] = isVoid[b] = 1));
    if (edge.out.length === 1) union(edge.out[0], edge.back[0]);
  }
  for (const edge of crowded) {
    pairUp(edge, find);
    edge.out.forEach((a, i) => union(a, edge.back[i]));
  }
  return numberShells(T, { start, list }, find, isVoid);
}

/** Numera los cascos por orden de aparición y busca un vértice propio de cada uno. */
function numberShells(T: Uint32Array, { start, list }: ReturnType<typeof cornersByVertex>, find: (t: number) => number, isVoid: Uint8Array): PinchedShells {
  const shellOfRoot = new Int32Array(isVoid.length).fill(-1);
  const shellOfTri = new Int32Array(isVoid.length);
  const someVertex: number[] = [];
  for (let t = 0; t < isVoid.length; t++) {
    if (isVoid[t]) continue;
    const root = find(t);
    if (shellOfRoot[root] < 0) shellOfRoot[root] = someVertex.push(T[3 * t]) - 1;
    shellOfTri[t] = shellOfRoot[root];
  }
  const own = new Int32Array(someVertex.length).fill(-1);
  for (let v = 0; v + 1 < start.length; v++) {
    let shell = -1, shared = false;
    for (let k = start[v]; k < start[v + 1] && !shared; k++) {
      const t = triOf(list[k]);
      if (isVoid[t]) continue;
      const s = shellOfTri[t];
      shared = shell >= 0 && s !== shell;
      shell = s;
    }
    if (shell >= 0 && !shared && own[shell] < 0) own[shell] = v;
  }
  return { count: someVertex.length, shellOfTri, ownVertex: own.map((v, s) => (v < 0 ? someVertex[s] : v)) };
}

/**
 * La malla con cada vértice compartido repetido en cada casco, para que Manifold no mezcle las caras de dos cuerpos en
 * una arista común (les cambiaría el volumen). No mueve ni reordena triángulos; si no hay nada que repetir, o la malla
 * no cierra, es la misma.
 */
export function withOwnVertices(mesh: MeshData): MeshData {
  const shells = pinchedShells(mesh);
  if (!shells || shells.count < 2) return mesh;
  const vertices = triOf(mesh.positions.length);
  const indices = new Uint32Array(mesh.indices);
  /** Casco que se queda con cada vértice (+1): el primero que lo usa. */
  const owner = new Int32Array(vertices);
  const copies = new Map<number, number>();
  const copied: number[] = [];
  for (let h = 0; h < 3 * shells.shellOfTri.length; h++) {
    const v = indices[h], shell = shells.shellOfTri[triOf(h)];
    owner[v] ||= shell + 1;
    if (owner[v] === shell + 1) continue;
    const key = v * shells.count + shell;
    if (!copies.has(key)) copies.set(key, vertices + copied.push(v) - 1);
    indices[h] = copies.get(key)!;
  }
  if (copied.length === 0) return mesh;
  const positions = new Float32Array(3 * (vertices + copied.length));
  positions.set(mesh.positions);
  copied.forEach((v, i) => positions.set(mesh.positions.subarray(3 * v, 3 * v + 3), 3 * (vertices + i)));
  return { ...mesh, positions, indices, normals: undefined };
}
