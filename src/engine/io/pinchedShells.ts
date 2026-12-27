/**
 * @file src/engine/io/pinchedShells.ts
 * @description Cuerpos que comparten vértices. Un STL con dos cuerpos que se tocan en un punto o en una arista llega con
 * esos vértices fundidos y, contado por vértices, parece uno solo; «Separar cuerpos» entrega los dos. Aquí las caras se
 * unen por aristas: en una de dos caras no hay duda; en una de más, van juntas las que ya lo están por el resto de su
 * superficie. Dos caras iguales y opuestas se anulan, como en Manifold: dos cuerpos con una cara entera en común son uno.
 * Una lámina sin espesor pegada a un cuerpo (seis caras sobrantes de un modelo de Internet) no es otro cuerpo: cuenta con
 * él y comparte sus vértices.
 * El reparto del volumen real (`measure/partsByEdges.ts`) responde otra cosa, con más costo: qué partes quedan bien
 * armadas aunque se crucen, o que no se puede saber. Aquí basta contar y separar, y toda malla cerrada tiene respuesta.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshData } from '../../types/kura';

/**
 * Espesor (mm, 2·volumen/área) bajo el cual un casco pegado a otro es una lámina suelta de la malla y no un cuerpo. En
 * los modelos reales medidos las láminas tienen hasta 3·10⁻⁴ mm y el casco más fino que sí lo es, 0,05 mm.
 */
export const SHEET_THICKNESS_MM = 1e-3;

export interface PinchedShells {
  count: number;
  /** Casco de cada triángulo. Los que se anulan van en el 0: de a pares no suman volumen ni lo abren. */
  shellOfTri: Int32Array;
  /** Triángulos que se anulan. */
  isVoid: Uint8Array;
}

/** Las caras de una arista de más de dos, según el sentido en que la recorren. */
interface CrowdedEdge {
  /** Su vértice de menor índice. */
  v: number;
  out: number[];
  back: number[];
}

const triOf = (h: number): number => (h / 3) | 0;
/** Marca de `out` y `back`: más de una cara en ese sentido. */
const SEVERAL = -1;

/**
 * Las caras de cada vértice: las de `v` van de `start[v]` a `start[v + 1]`, tres números por cara: el vértice que sigue a
 * `v`, el anterior y el triángulo. Copiados y contiguos: buscarlos en la malla costaba el doble en los modelos grandes.
 */
interface VertexFaces {
  start: Int32Array;
  faces: Int32Array;
}

function facesByVertex(T: Uint32Array, tris: number, vertices: number): VertexFaces {
  const start = new Int32Array(vertices + 1);
  for (let h = 0; h < 3 * tris; h++) start[T[h] + 1] += 3;
  for (let v = 0; v < vertices; v++) start[v + 1] += start[v];
  const at = start.slice(0, vertices);
  const faces = new Int32Array(9 * tris);
  const add = (v: number, next: number, prev: number, t: number): void => {
    const k = at[v];
    faces[k] = next;
    faces[k + 1] = prev;
    faces[k + 2] = t;
    at[v] = k + 3;
  };
  for (let t = 0; t < tris; t++) {
    const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2];
    add(a, b, c, t);
    add(b, c, a, t);
    add(c, a, b, t);
  }
  return { start, faces };
}

/** Conjuntos de triángulos que se van uniendo. */
function triangleSets(tris: number): { find: (t: number) => number; union: (a: number, b: number) => void } {
  const parent = new Int32Array(tris);
  for (let t = 0; t < tris; t++) parent[t] = t;
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  return { find, union: (a, b) => { parent[find(a)] = find(b); } };
}

/** Une las caras de cada arista de dos y devuelve las aristas de más; null si a alguna cara le falta su vecina. */
function joinSimpleEdges({ start, faces }: VertexFaces, union: (a: number, b: number) => void): CrowdedEdge[] | null {
  const vertices = start.length - 1;
  // Las aristas de `v` hacia vértices mayores (así cada una se ve una vez): qué cara la recorre de ida y cuál de vuelta.
  const out = new Int32Array(vertices), back = new Int32Array(vertices);
  const crowded: CrowdedEdge[] = [];
  const lastCrowded = new Map<number, CrowdedEdge>();
  /** Arista de más de dos caras entre `v` y `x`: la última creada para `x`, si es de este `v`. */
  const crowdedTo = (v: number, x: number): CrowdedEdge => {
    let edge = lastCrowded.get(x);
    if (edge?.v !== v) {
      lastCrowded.set(x, (edge = { v, out: [], back: [] }));
      crowded.push(edge);
    }
    return edge;
  };
  for (let v = 0; v < vertices; v++) {
    const from = start[v], to = start[v + 1];
    for (let k = from; k < to; k += 3) {
      const x = faces[k], y = faces[k + 1], t = faces[k + 2];
      if (x > v) out[x] = out[x] ? SEVERAL : t + 1;
      if (y > v) back[y] = back[y] ? SEVERAL : t + 1;
    }
    for (let k = from; k < to; k += 3) {
      const x = faces[k], y = faces[k + 1], t = faces[k + 2];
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
    for (let k = from; k < to; k += 3) {
      const x = faces[k], y = faces[k + 1];
      out[x] = back[x] = out[y] = back[y] = 0;
    }
  }
  return crowded;
}

/** Empareja las caras de ida y de vuelta con la misma clave y deja en la arista las que sobran. Lineal en las caras. */
function pairUp(edge: CrowdedEdge, keyOf: (t: number) => number, onPair?: (a: number, b: number) => void): void {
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
}

/** Los cascos de la malla unida por aristas (ver cabecera); null si no cierra. Lineal en los triángulos. */
export function pinchedShells(mesh: Pick<MeshData, 'positions' | 'indices'>): PinchedShells | null {
  const T = mesh.indices;
  const tris = triOf(T.length);
  const byVertex = facesByVertex(T, tris, triOf(mesh.positions.length));
  const { find, union } = triangleSets(tris);
  const crowded = joinSimpleEdges(byVertex, union);
  if (!crowded) return null;

  const isVoid = new Uint8Array(tris);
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
  const shells: PinchedShells = { ...numberShells(T, find, isVoid), isVoid };
  if (shells.count > 1) mergeSheets(mesh, byVertex, shells);
  return shells;
}

/** Numera los cascos por orden de aparición. */
function numberShells(T: Uint32Array, find: (t: number) => number, isVoid: Uint8Array): Omit<PinchedShells, 'isVoid'> {
  const shellOfRoot = new Int32Array(isVoid.length).fill(-1);
  const shellOfTri = new Int32Array(isVoid.length);
  let count = 0;
  for (let t = 0; 3 * t < T.length; t++) {
    if (isVoid[t]) continue;
    const root = find(t);
    if (shellOfRoot[root] < 0) shellOfRoot[root] = count++;
    shellOfTri[t] = shellOfRoot[root];
  }
  return { count, shellOfTri };
}

/** Pasa las caras de cada lámina (`SHEET_THICKNESS_MM`) a un cuerpo con el que comparta vértice, y renumera. */
function mergeSheets({ positions, indices: T }: Pick<MeshData, 'positions' | 'indices'>, { start, faces }: VertexFaces, shells: PinchedShells): void {
  const { count, shellOfTri, isVoid } = shells;
  const volume = new Float64Array(count), area = new Float64Array(count);
  const origin = new Int32Array(count).fill(-1);
  for (let t = 0; t < shellOfTri.length; t++) {
    if (isVoid[t]) continue;
    const s = shellOfTri[t];
    const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2];
    if (origin[s] < 0) origin[s] = a;
    const o = origin[s];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    volume[s] += (nx * (positions[a] - positions[o]) + ny * (positions[a + 1] - positions[o + 1]) + nz * (positions[a + 2] - positions[o + 2])) / 6;
    area[s] += Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
  }
  const isSheet = Array.from(volume, (v, s) => 2 * Math.abs(v) < SHEET_THICKNESS_MM * area[s]);
  if (!isSheet.includes(true)) return;
  const host = Int32Array.from({ length: count }, (_, s) => s);
  for (let v = 0; v + 1 < start.length; v++) {
    let body = -1;
    for (let k = start[v]; k < start[v + 1] && body < 0; k += 3) {
      const t = faces[k + 2];
      if (!isVoid[t] && !isSheet[shellOfTri[t]]) body = shellOfTri[t];
    }
    if (body < 0) continue;
    for (let k = start[v]; k < start[v + 1]; k += 3) {
      const t = faces[k + 2], s = shellOfTri[t];
      if (!isVoid[t] && isSheet[s] && host[s] === s) host[s] = body;
    }
  }
  const renumbered = new Int32Array(count);
  shells.count = 0;
  for (let s = 0; s < count; s++) if (host[s] === s) renumbered[s] = shells.count++;
  for (let t = 0; t < shellOfTri.length; t++) if (!isVoid[t]) shellOfTri[t] = renumbered[host[shellOfTri[t]]];
}

/** Un vértice de cada casco que no use otro (si los comparte todos, cualquiera). */
export function ownVertices({ positions, indices: T }: Pick<MeshData, 'positions' | 'indices'>, { count, shellOfTri, isVoid }: PinchedShells): Int32Array {
  const NOBODY = -1, SHARED = -2;
  const userOf = new Int32Array(triOf(positions.length)).fill(NOBODY);
  const any = new Int32Array(count).fill(-1);
  for (let h = 0; h < 3 * shellOfTri.length; h++) {
    const t = triOf(h), v = T[h], s = shellOfTri[t];
    if (isVoid[t]) continue;
    if (any[s] < 0) any[s] = v;
    if (userOf[v] !== s) userOf[v] = userOf[v] === NOBODY ? s : SHARED;
  }
  const own = new Int32Array(count).fill(-1);
  userOf.forEach((s, v) => {
    if (s >= 0 && own[s] < 0) own[s] = v;
  });
  return own.map((v, s) => (v < 0 ? any[s] : v));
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
