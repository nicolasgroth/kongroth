/**
 * @file src/engine/simplify/simplifySurfaceCover.ts
 * @description Tope garantizado de cuánto se aparta una malla de otra (un sentido), por zonas y no por puntos: cada cara se
 * parte en trozos hasta que cada trozo queda comprobado entero. Un trozo convexo está a `límite` o menos de la otra malla si
 * todas sus esquinas están a `límite` o menos de un mismo triángulo: la distancia a un convexo es convexa, y lo que cumplen
 * las esquinas lo cumple todo lo que hay entre ellas. Si no, se le recorta la parte que queda frente al triángulo más
 * cercano, o se parte a la mitad, y se sigue con lo demás. El triángulo se busca primero entre los vecinos de los ya hallados.
 * Las caras que están tal cual en las dos mallas (casi todas) no se consultan (`sharedFaces`).
 *
 * Con `CoverLimit` se mide (el límite es lo más lejos que se ha medido, más un margen, y sube) o se decide (límite fijo: el
 * recorrido termina en el primer punto que se pasa). Hay un máximo de consultas: al medir, lo que falta por partir cuenta
 * entero con su cota, así la cifra puede sobrar pero no faltar; al decidir, lo que no se pudo asegurar cuenta como que pasa.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { Vector3 } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { areaOf, centerOf, cutPiece, halvePiece, liesBelow, radiusFrom, type Piece, type Point } from './convexPiece';
import { sharedFaces, type SharedFaces } from './sharedFaces';
import { distanceSqToTriangle, type TriangleMesh } from './triangleDistance';

/**
 * - `gapRel`: al medir, cuánto puede quedar el tope sobre lo más lejos que se midió. 0,8 % deja lugar al redondeo bajo el 1 %.
 * - `roundRel`: holgura de coma flotante del límite fijo, relativa a la mayor coordenada: 2⁻²³, el paso con que se guardan
 *   las coordenadas (32 bits). Una lámina de 0,3 mm mide 0,3000002, y cerrarle un agujero pasaría por eso de una tolerancia
 *   de 0,15. A 300 mm son 0,00004 mm. Las cuentas son de 64 bits y su error es mucho menor.
 * - `cutRel`: una consulta puede terminar en cuanto halla un triángulo a esta fracción del límite.
 * - `trims`: margen (relativo al límite) con que se recorta frente a un triángulo. Con margen no quedan astillas a lo largo
 *   de sus lados; la parte recortada se comprueba igual por sus esquinas.
 * - `slackRel`: lo que sobresale menos que esto (relativo al límite) de un plano del recorte no se corta, salvo en altura sin
 *   margen, que va justo en el límite. Sin eso, un trozo casi sin ancho sobre ese borde se partía a lo largo una y otra
 *   vez, y una sola cara gastaba el máximo de consultas.
 * - `minTrimRel`: un recorte que quita menos que esta fracción del trozo no avanza.
 * - `queriesBase`, `queriesPerFace`: máximo de consultas, según las caras por asegurar y las de la otra malla: una sola cara
 *   grande puede necesitar una consulta por cada triángulo que tiene enfrente.
 */
export const SURFACE_COVER = {
  gapRel: 0.008, roundRel: 2 ** -23, cutRel: 0.5, trims: [0.2, 0], slackRel: 0.01, minTrimRel: 1e-3, queriesBase: 100_000, queriesPerFace: 8,
} as const;

/** El límite con que se comprueba, compartido por los dos sentidos de una misma medida. */
export class CoverLimit {
  /** Lo más lejos que se midió. */
  farthest = 0;
  /** El mayor tope de los trozos ya asegurados. */
  assured = 0;
  queries = 0;

  /** `value`: el límite vigente, con su holgura. */
  private constructor(private readonly negligible: number | null, public value: number) {}

  /** Para medir. `negligible`: distancia que no se distingue de cero (los trozos no se parten para afinar bajo ella). */
  static measuring(negligible: number): CoverLimit {
    return new CoverLimit(negligible, negligible);
  }

  /** Para decidir. `extent`: la mayor coordenada de las mallas, para la holgura. */
  static fixed(limit: number, extent: number): CoverLimit {
    return new CoverLimit(null, limit + extent * SURFACE_COVER.roundRel);
  }

  get isFixed(): boolean { return this.negligible === null; }

  /** Anota una distancia medida. false si se pasa del límite fijo. */
  reach(distance: number): boolean {
    if (this.negligible === null) return distance <= this.value;
    if (distance > this.farthest) {
      this.farthest = distance;
      this.value = Math.max(distance * (1 + SURFACE_COVER.gapRel), this.negligible);
    }
    return true;
  }

  /** Da por asegurado un trozo cuyo tope es `bound`, si cabe en el límite. */
  assure(bound: number): boolean {
    if (!(bound <= this.value)) return false;
    if (bound > this.assured) this.assured = bound;
    return true;
  }
}

/** Las caras de cada vértice `v`: `faces` desde `start[v]` hasta antes de `start[v + 1]`. */
function facesAround({ positions, indices }: TriangleMesh): { start: Uint32Array; faces: Uint32Array } {
  const start = new Uint32Array(positions.length / 3 + 1), faces = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) start[indices[i]]++;
  for (let v = 1; v < start.length; v++) start[v] += start[v - 1];
  for (let i = 0; i < indices.length; i++) faces[--start[indices[i]]] = Math.floor(i / 3);
  return { start, faces };
}

export class SurfaceCover {
  private readonly target: TriangleMesh;
  /** Triángulo de la otra malla hallado para cada vértice (-1: ninguno todavía). */
  private readonly vertexFace: Int32Array;
  /** Caras de la otra malla en torno a cada uno de sus vértices. */
  private readonly around: { start: Uint32Array; faces: Uint32Array };
  /** Caras sin asegurar todavía. */
  private pending: number[] = [];
  /** Consultas (de los dos sentidos) con que se deja de partir caras. */
  private maxQueries = 0;
  private readonly p = new Vector3();
  /** Donde escribe `trianglePlanes`, para no crear un arreglo en cada recorte. */
  private readonly planes = new Float64Array(20);
  private readonly hit = { point: new Vector3(), distance: 0, faceIndex: 0 };

  /** Las caras compartidas vistas desde la otra malla, para `reversed`. */
  private readonly back?: SharedFaces;

  constructor(private readonly from: TriangleMesh, private readonly to: MeshBVH, private readonly limit: CoverLimit, known?: SharedFaces) {
    this.target = { positions: to.geometry.attributes.position.array, indices: to.geometry.index!.array };
    this.around = facesAround(this.target);
    const shared: SharedFaces & { back?: SharedFaces } = known ?? sharedFaces(from, this.target);
    this.back = shared.back;
    this.vertexFace = shared.vertexFace;
    shared.sameFace.forEach((same, t) => { if (same < 0) this.pending.push(t); });
  }

  /**
   * La medida en el otro sentido, con el mismo límite. `fromBvh`: el BVH de la malla de esta, hecho sobre sus mismos índices
   * (`bvhOf`) y antes de crear esta medida. Al armarse los reordena en el lugar: con uno hecho sobre una copia, los números
   * de cara de `back` serían de otras caras y una zona podría darse por asegurada sin estarlo.
   */
  reversed(fromBvh: MeshBVH): SurfaceCover {
    return new SurfaceCover(this.target, fromBvh, this.limit, this.back);
  }

  /**
   * Primera pasada: los vértices y el centro de cada cara. Asegura casi todas las caras y, al medir, sube el límite antes de
   * partir ninguna. false si un punto se pasa del límite fijo.
   */
  points(): boolean {
    for (const t of this.pending) {
      for (let k = 0; k < 3; k++) if (!this.vertex(t, k)) return false;
    }
    const left: number[] = [];
    for (const t of this.pending) {
      if (this.coveredByCorners(t)) continue;
      const piece = this.pieceOf(t);
      const nearest = this.query(centerOf(piece), this.cornerFaces(t));
      if (nearest < 0) return false;
      if (!this.coveredBy(piece, nearest)) left.push(t);
    }
    this.pending = left;
    return true;
  }

  /** Segunda pasada: parte las caras que quedaron hasta asegurarlas. false si una no se puede asegurar en el límite fijo. */
  pieces(): boolean {
    this.startBudget();
    return this.pending.every((t) => this.coverFace(t) === null);
  }

  /** Con límite fijo: los vértices que no caben en él. Deja de buscar cuando son más de `most`. */
  farVertices(most: number): Set<number> {
    const far = new Set<number>();
    for (const t of this.pending) {
      for (let k = 0; k < 3; k++) {
        const v = this.from.indices[t * 3 + k];
        if (!far.has(v) && !this.vertex(t, k)) far.add(v);
        if (far.size > most) return far;
      }
    }
    return far;
  }

  /**
   * Con límite fijo: avisa de cada cara que no cabe en él, con el triángulo más cercano de la otra malla a lo que falta, sin
   * contar las que tienen un vértice en `far`. Termina, con false, si `visit` devuelve false.
   */
  eachFarFace(far: Set<number>, visit: (face: number, nearest: number) => boolean): boolean {
    const I = this.from.indices;
    this.startBudget();
    for (const t of this.pending) {
      if (far.has(I[t * 3]) || far.has(I[t * 3 + 1]) || far.has(I[t * 3 + 2]) || this.coveredByCorners(t)) continue;
      const nearest = this.coverFace(t);
      if (nearest !== null && !visit(t, nearest)) return false;
    }
    return true;
  }

  /** Triángulo de la otra malla más cercano al vértice `v`. */
  nearestTo(v: number): number {
    const P = this.from.positions;
    return this.to.closestPointToPoint(this.p.set(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]), this.hit)!.faceIndex;
  }

  private startBudget(): void {
    this.maxQueries = this.limit.queries + SURFACE_COVER.queriesBase + SURFACE_COVER.queriesPerFace * (this.pending.length + this.target.indices.length / 3);
  }

  /** Mide la esquina `k` de la cara `t`, una vez por vértice. false si se pasa del límite fijo. */
  private vertex(t: number, k: number): boolean {
    const { vertexFace } = this;
    const P = this.from.positions, v = this.from.indices[t * 3 + k];
    if (vertexFace[v] >= 0) return true;
    const known: number[] = [];
    for (let i = 0; i < 3; i++) {
      const face = vertexFace[this.from.indices[t * 3 + i]];
      if (face >= 0) known.push(face);
    }
    // Sin nada cerca, desde lo último que se halló: las caras seguidas suelen ser vecinas.
    if (known.length === 0) known.push(this.hit.faceIndex);
    vertexFace[v] = this.query([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], known);
    return vertexFace[v] >= 0;
  }

  /**
   * Mide un punto y devuelve el triángulo hallado, o -1 si se pasa del límite fijo. La distancia queda en `hit`. `known`:
   * triángulos de la otra malla hallados cerca; el punto no está más lejos que de ellos, y eso acorta la búsqueda o la evita.
   */
  private query(point: Point, known: number[]): number {
    const { limit, hit } = this;
    limit.queries++;
    this.p.set(point[0], point[1], point[2]);
    let near = -1, nearSq = Infinity;
    for (const face of known) {
      const d = distanceSqToTriangle(point[0], point[1], point[2], this.target, face);
      if (d < nearSq) { near = face; nearSq = d; }
    }
    const cut = limit.value * SURFACE_COVER.cutRel, cutSq = cut * cut;
    // Desde el más cercano de ellos, de vecino en vecino mientras se acerque y haga falta. Se mira primero en torno a la
    // esquina más cercana al punto, y se avanza en cuanto uno mejora.
    const { start, faces } = this.around, J = this.target.indices;
    for (let from = -1; near !== from && nearSq > cutSq;) {
      from = near;
      const first = this.nearestCorner(point, from);
      for (let k = 0; k < 3 && near === from; k++) {
        const v = J[from * 3 + ((first + k) % 3)];
        for (let i = start[v]; i < start[v + 1] && nearSq > cutSq; i++) {
          const d = distanceSqToTriangle(point[0], point[1], point[2], this.target, faces[i]);
          if (d < nearSq) { near = faces[i]; nearSq = d; }
        }
      }
    }
    const most = Math.sqrt(nearSq);
    const found = most > cut && this.to.closestPointToPoint(this.p, hit, cut, limit.isFixed ? Math.min(most, limit.value) : most);
    if (!found || most <= hit.distance) {
      if (near < 0) return -1;
      hit.distance = most;
      hit.faceIndex = near;
    }
    return limit.reach(hit.distance) ? hit.faceIndex : -1;
  }

  /** Cuál de las esquinas (0, 1 o 2) del triángulo `face` de la otra malla queda más cerca del punto. */
  private nearestCorner(point: Point, face: number): number {
    const { positions: Q, indices: J } = this.target;
    let best = 0, bestSq = Infinity;
    for (let k = 0; k < 3; k++) {
      const v = J[face * 3 + k] * 3;
      const dx = point[0] - Q[v], dy = point[1] - Q[v + 1], dz = point[2] - Q[v + 2], d = dx * dx + dy * dy + dz * dz;
      if (d < bestSq) { best = k; bestSq = d; }
    }
    return best;
  }

  private pieceOf(t: number): Piece {
    const P = this.from.positions, I = this.from.indices;
    const piece: Piece = [];
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k] * 3;
      piece.push(P[v], P[v + 1], P[v + 2]);
    }
    return piece;
  }

  /** Los triángulos hallados para los tres vértices de la cara, sin repetir. */
  private cornerFaces(t: number): number[] {
    const I = this.from.indices, F = this.vertexFace;
    const a = F[I[t * 3]], b = F[I[t * 3 + 1]], c = F[I[t * 3 + 2]];
    if (a === b) return b === c ? [a] : [a, c];
    return c === a || c === b ? [a, b] : [a, b, c];
  }

  private coveredByCorners(t: number): boolean {
    const known = this.cornerFaces(t);
    // Los tres vértices se midieron a ese mismo triángulo, y lo medido siempre cabe en el límite.
    if (known.length === 1 && known[0] >= 0) return true;
    const piece = this.pieceOf(t);
    return known.some((face) => this.coveredBy(piece, face));
  }

  /** ¿Un solo triángulo de la otra malla alcanza todas las esquinas del trozo? */
  private coveredBy(piece: Piece, face: number): boolean {
    const most = this.limit.value ** 2;
    let far = 0;
    for (let i = 0; i < piece.length; i += 3) {
      far = Math.max(far, distanceSqToTriangle(piece[i], piece[i + 1], piece[i + 2], this.target, face));
      if (!(far <= most)) return false;
    }
    return this.limit.assure(Math.sqrt(far));
  }

  /** Parte la cara `t` hasta asegurarla. null si lo logra; si no (solo con límite fijo), el triángulo más cercano a lo que falta. */
  private coverFace(t: number): number | null {
    const { limit } = this;
    // Primero se quita lo que cubren los triángulos ya hallados para sus vértices: no gasta consultas.
    const corners = this.cornerFaces(t);
    let pieces: Piece[] = [this.pieceOf(t)];
    for (const face of corners) pieces = pieces.flatMap((piece) => this.trim(piece, face) ?? [piece]);
    // Cada trozo va con los triángulos ya hallados junto a él.
    const stack = pieces.map((piece) => ({ piece, known: corners }));
    while (stack.length > 0) {
      const { piece, known } = stack.pop()!;
      const center = centerOf(piece);
      const nearest = this.query(center, known);
      if (nearest < 0) return this.to.closestPointToPoint(this.p, this.hit)!.faceIndex;
      if (this.coveredBy(piece, nearest)) continue;
      if (limit.queries < this.maxQueries) {
        const beside = [nearest];
        for (const rest of this.trim(piece, nearest) ?? halvePiece(piece, center)) stack.push({ piece: rest, known: beside });
      }
      else if (limit.isFixed) return nearest;
      // Sin consultas para seguir partiendo: el trozo cuenta entero, a lo más lejos que puede estar.
      else limit.assured = Math.max(limit.assured, this.hit.distance + radiusFrom(center, piece));
    }
    return null;
  }

  /**
   * Lo que queda del trozo al quitarle la parte que cubre el triángulo `face`: la que está frente a él (dentro del prisma de
   * sus lados) y a una altura que cabe en el límite; null si no hay nada que quitar. El corte por altura asegura de una vez
   * la pared de un agujero tapado, cuyo punto más lejano está a media altura, justo en el límite.
   */
  private trim(piece: Piece, face: number): Piece[] | null {
    const planes = this.trianglePlanes(face);
    for (const margin of SURFACE_COVER.trims) {
      const beside = margin * this.limit.value, above = Math.sqrt(1 - margin * margin) * this.limit.value;
      const slack = SURFACE_COVER.slackRel * this.limit.value;
      let inside = piece, faces = true;
      const rest: Piece[] = [];
      for (let i = 0; i < planes.length; i += 4) {
        const nx = planes[i], ny = planes[i + 1], nz = planes[i + 2], at = planes[i + 3] + (i < 12 ? beside : above);
        if (liesBelow(inside, nx, ny, nz, i < 12 || margin > 0 ? at + slack : at)) continue;
        const cut = cutPiece(inside, nx, ny, nz, at);
        faces = cut !== null;
        if (!cut) break;
        inside = cut.below;
        rest.push(cut.above);
      }
      if (faces && areaOf(inside) >= SURFACE_COVER.minTrimRel * areaOf(piece) && this.coveredBy(inside, face)) return rest;
    }
    return null;
  }

  /**
   * Los planos de un triángulo de la otra malla (normal unitaria hacia afuera y distancia): sus tres lados y su propio plano
   * por las dos caras. Los de un triángulo sin área no significan nada: lo que recortan se comprueba igual por sus esquinas.
   */
  private trianglePlanes(face: number): Float64Array {
    const { positions: Q, indices: J } = this.target, { planes } = this;
    const a = J[face * 3] * 3, b = J[face * 3 + 1] * 3, c = J[face * 3 + 2] * 3;
    const ux = Q[b] - Q[a], uy = Q[b + 1] - Q[a + 1], uz = Q[b + 2] - Q[a + 2];
    const vx = Q[c] - Q[a], vy = Q[c + 1] - Q[a + 1], vz = Q[c + 2] - Q[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= size; ny /= size; nz /= size;
    for (let k = 0; k < 3; k++) {
      const p = J[face * 3 + k] * 3, q = J[face * 3 + ((k + 1) % 3)] * 3;
      const ex = Q[q] - Q[p], ey = Q[q + 1] - Q[p + 1], ez = Q[q + 2] - Q[p + 2];
      const length = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
      const x = (ey * nz - ez * ny) / length, y = (ez * nx - ex * nz) / length, z = (ex * ny - ey * nx) / length;
      planes[k * 4] = x; planes[k * 4 + 1] = y; planes[k * 4 + 2] = z; planes[k * 4 + 3] = x * Q[p] + y * Q[p + 1] + z * Q[p + 2];
    }
    const at = nx * Q[a] + ny * Q[a + 1] + nz * Q[a + 2];
    planes[12] = nx; planes[13] = ny; planes[14] = nz; planes[15] = at;
    planes[16] = -nx; planes[17] = -ny; planes[18] = -nz; planes[19] = -at;
    return planes;
  }
}
