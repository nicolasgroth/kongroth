/**
 * @file src/engine/simplify/sharedFaces.ts
 * @description Qué vértices y caras de una malla están tal cual en otra (mismas coordenadas), en tiempo lineal. La
 * decimación deja sin tocar la mayor parte de la pieza: esas caras tienen desviación 0 y la medida no gasta consultas en
 * ellas (`SurfaceCover`). Usa tablas de dispersión sobre arreglos tipados: con cientos de miles de caras, un `Map` tarda
 * más que lo que ahorra.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

export interface SharedFaces {
  /** Por vértice de `from`: una cara de `to` que lo tiene de esquina, o -1 si no está en `to`. */
  vertexFace: Int32Array;
  /** Por cara de `from`: la cara de `to` con las mismas tres esquinas, o -1. */
  sameFace: Int32Array;
}

interface Mesh { positions: ArrayLike<number>; indices: ArrayLike<number> }

/** Tabla de direccionamiento abierto que guarda índices: `equal` compara el guardado con el buscado. */
class IndexTable {
  private readonly slots: Int32Array;
  private readonly mask: number;

  constructor(count: number) {
    const size = 2 ** Math.ceil(Math.log2(Math.max(2, count * 2)));
    this.slots = new Int32Array(size).fill(-1);
    this.mask = size - 1;
  }

  /** El índice guardado que cumple `equal`; si no hay, guarda `index` (con -1 no guarda) y lo devuelve. */
  find(hash: number, equal: (stored: number) => boolean, index = -1): number {
    let at = hash & this.mask;
    for (;;) {
      const stored = this.slots[at];
      if (stored < 0) {
        if (index >= 0) this.slots[at] = index;
        return index;
      }
      if (equal(stored)) return stored;
      at = (at + 1) & this.mask;
    }
  }
}

const mix = (a: number, b: number, c: number): number => {
  let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return h ^ (h >>> 13);
};

/** Lo que `from` tiene tal cual en `to` y, en `back`, lo que `to` tiene en `from`: sale de la misma tabla, casi sin costo. */
export function sharedFaces(from: Mesh, to: Mesh): SharedFaces & { back: SharedFaces } {
  const P = from.positions, Q = to.positions;
  const bits = new Float32Array(3), words = new Int32Array(bits.buffer);
  // `+ 0`: −0 y 0 son la misma coordenada.
  const hashAt = (A: ArrayLike<number>, v: number) => {
    bits[0] = A[v * 3] + 0; bits[1] = A[v * 3 + 1] + 0; bits[2] = A[v * 3 + 2] + 0;
    return mix(words[0], words[1], words[2]);
  };
  const same = (A: ArrayLike<number>, v: number) => (w: number) =>
    Q[w * 3] === A[v * 3] && Q[w * 3 + 1] === A[v * 3 + 1] && Q[w * 3 + 2] === A[v * 3 + 2];
  const toCount = Q.length / 3, fromCount = P.length / 3;
  const vertices = new IndexTable(toCount);
  /** Vértice de `to` que representa a cada uno (los repetidos en el mismo punto cuentan como uno). */
  const toId = new Int32Array(toCount), fromId = new Int32Array(fromCount);
  for (let v = 0; v < toCount; v++) toId[v] = vertices.find(hashAt(Q, v), same(Q, v), v);
  for (let v = 0; v < fromCount; v++) fromId[v] = vertices.find(hashAt(P, v), same(P, v));

  const toFaces = to.indices.length / 3;
  const corners = new Int32Array(toFaces * 3);
  const incident = new Int32Array(toCount).fill(-1);
  const faces = new IndexTable(toFaces);
  /** Esquinas ordenadas de una cara: la misma cara con otro comienzo o sentido es la misma superficie. */
  const sorted = (I: ArrayLike<number>, ids: Int32Array, t: number): [number, number, number] => {
    const a = ids[I[t * 3]], b = ids[I[t * 3 + 1]], c = ids[I[t * 3 + 2]];
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c);
    return [lo, a + b + c - lo - hi, hi];
  };
  const equals = (a: number, b: number, c: number) => (t: number) => corners[t * 3] === a && corners[t * 3 + 1] === b && corners[t * 3 + 2] === c;
  for (let t = 0; t < toFaces; t++) {
    const [a, b, c] = sorted(to.indices, toId, t);
    corners[t * 3] = a; corners[t * 3 + 1] = b; corners[t * 3 + 2] = c;
    incident[a] = incident[b] = incident[c] = t;
    faces.find(mix(a, b, c), equals(a, b, c), t);
  }
  const I = from.indices, sameFace = new Int32Array(I.length / 3).fill(-1);
  const sameBack = new Int32Array(toFaces).fill(-1), incidentBack = new Int32Array(toCount).fill(-1);
  for (let t = 0; t < sameFace.length; t++) {
    const ids = [fromId[I[t * 3]], fromId[I[t * 3 + 1]], fromId[I[t * 3 + 2]]];
    for (const id of ids) if (id >= 0) incidentBack[id] = t;
    if (ids[0] < 0 || ids[1] < 0 || ids[2] < 0) continue;
    const [a, b, c] = sorted(I, fromId, t);
    sameFace[t] = faces.find(mix(a, b, c), equals(a, b, c));
    if (sameFace[t] >= 0) sameBack[sameFace[t]] = t;
  }
  return {
    vertexFace: fromId.map((id) => (id < 0 ? -1 : incident[id])), sameFace,
    back: { vertexFace: toId.map((id) => incidentBack[id]), sameFace: sameBack },
  };
}
