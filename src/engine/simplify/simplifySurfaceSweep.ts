/**
 * @file src/engine/simplify/simplifySurfaceSweep.ts
 * @description Recorrido de una malla contra otra para la desviación densa de Simplificar, en dos pasos: los puntos
 * (vértices, centroides y puntos repartidos por área) y las aristas completas. Medir solo puntos sueltos informaba un
 * tercio del largo de un hilo finísimo eliminado cuando lo real es la mitad: su punto más lejano está a mitad de arista.
 *
 * Se apoya en que la distancia a UN triángulo es una función convexa: si los extremos de una arista (o los tres vértices
 * de una cara) están a `limit` o menos del mismo triángulo, todo lo que hay entre ellos también. Con eso una cara cubierta
 * no gasta consultas y una arista se recorre saltando de triángulo en triángulo, sin puntos a intervalos fijos. Las caras
 * que están tal cual en las dos mallas (casi todas) se dan por cubiertas sin consultar (`sharedFaces`).
 *
 * El interior de una cara sin cubrir NO tiene esa garantía: se mide por puntos y se sube desde el más lejano de cada zona
 * (cara y triángulo más cercano). Partirla hasta cubrirla se probó y no es viable: sobre muchas caras coplanares los trozos
 * se multiplican (30 s en una lámina de prueba).
 * - Con `raise` (medir) el límite es el máximo hallado y sube con cada punto más lejano.
 * - Sin `raise` (decidir) el límite es fijo y la respuesta puede ser «dudosa» cuando una arista roza el límite: quien
 *   pregunta la resuelve midiendo, así decidir y medir nunca se contradicen.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { Vector3 } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { MeshData } from '../../types/kura';
import { sharedFaces } from './sharedFaces';

/**
 * - `stepRel`: avance mínimo por una arista, relativo al límite. Entre dos puntos medidos a esa distancia la superficie no
 *   se aparta más de medio avance sobre el mayor de los dos: en las aristas la cifra queda corta a lo más en 0,05 %.
 * - `cutRel`: una consulta puede terminar en cuanto halla un triángulo a esta fracción del límite.
 * - `roundRel`: holgura de redondeo al medir, relativa al cuadrado del límite.
 * - `maxPeaks`, `peakStepRel`: al medir, desde cuántos puntos interiores (el más lejano de cada zona) se sube al máximo, y
 *   hasta qué paso, relativo al límite.
 */
export const SURFACE_SWEEP = { stepRel: 0.001, cutRel: 0.5, roundRel: 1e-6, maxPeaks: 128, peakStepRel: 0.005 } as const;

/** ¿La superficie recorrida pasa del límite fijo? `unsure`: una arista queda a menos de `stepRel` del límite. */
export type SweepAnswer = 'within' | 'over' | 'unsure';

/** Lo que devuelve una consulta cuando el punto se pasa del límite fijo, en vez del triángulo hallado. */
const OVER = -1;

/** Punto interior de la cara `t` (pesos `r1` y `r2` de su segundo y tercer vértice) a distancia `d`. */
interface Peak { d: number; t: number; r1: number; r2: number }

/** Pasos (del segundo y del tercer peso) con que se sube dentro de una cara: hacia los lados, los vértices y entre ellos. */
const CLIMB_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1], [0.5, 0.5], [-0.5, -0.5], [1, -0.5], [-1, 0.5], [-0.5, 1], [0.5, -1]] as const;

export class SurfaceSweep {
  /** Mayor distancia medida en esta dirección (con `raise`, el máximo hallado). */
  worst: number;
  /** Puntos medidos o cubiertos por una cara ya comprobada. */
  samples = 0;
  private limit: number;
  /** Triángulo de `to` hallado para cada vértice de `from` (-1: todavía ninguno). */
  private readonly vertexFace: Int32Array;
  /** Triángulo de `to` hallado para el centroide de cada cara de `from`. */
  private readonly centerFace: Int32Array;
  /** 1 en las caras de `from` que un solo triángulo de `to` cubre hasta el límite. */
  private readonly covered: Uint8Array;
  /** Al medir, el punto interior más lejano de cada zona: la cara de `from` y el triángulo de `to` que tiene más cerca. */
  private readonly peaks = new Map<number, Peak>();
  private readonly toPositions: ArrayLike<number>;
  private readonly toIndices: ArrayLike<number>;
  private readonly p = new Vector3();
  private readonly hit = { point: new Vector3(), distance: 0, faceIndex: 0 };

  /** `limit`: el tope (sin `raise`) o el piso bajo el que una diferencia no importa (con `raise`). */
  constructor(private readonly from: MeshData, private readonly to: MeshBVH, limit: number, private readonly raise: boolean, worst = 0) {
    this.worst = worst;
    this.limit = Math.max(limit, worst);
    this.centerFace = new Int32Array(from.indices.length / 3);
    this.toPositions = to.geometry.attributes.position.array;
    this.toIndices = to.geometry.index!.array;
    const shared = sharedFaces(from, { positions: this.toPositions, indices: this.toIndices });
    this.vertexFace = shared.vertexFace;
    this.covered = Uint8Array.from(shared.sameFace, (face) => (face < 0 ? 0 : 1));
  }

  /** Mide vértices, centroides y `surface` puntos por área. true si alguno se pasa del límite (solo sin `raise`). */
  points(surface: number): boolean {
    const P = this.from.positions, I = this.from.indices;
    const tris = I.length / 3;
    for (let v = 0; v < this.vertexFace.length; v++) {
      if (this.vertex(v) === OVER) return true;
    }
    const area = new Float64Array(tris);
    let total = 0;
    const e1 = new Vector3(), e2 = new Vector3();
    for (let t = 0; t < tris; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      e1.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]);
      e2.set(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]);
      area[t] = e1.cross(e2).length() / 2;
      total += area[t];
    }
    // Los centroides de todos los triángulos (los triángulos chicos casi no reciben puntos por área).
    for (let t = 0; t < tris; t++) {
      if (this.center(t) === OVER) return true;
    }
    if (!(total > 0)) return false;
    // Reparto por área con arrastre del resto (determinista) y puntos baricéntricos de una secuencia R2.
    let carry = 0, seq = 0;
    for (let t = 0; t < tris; t++) {
      carry += (area[t] / total) * surface;
      const n = Math.floor(carry);
      carry -= n;
      if (this.covered[t]) { seq += n; this.samples += n; continue; }
      for (let k = 0; k < n; k++, seq++) {
        let r1 = (0.5 + 0.7548776662 * seq) % 1, r2 = (0.5 + 0.5698402910 * seq) % 1;
        if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
        if (this.atBarycentric(t, r1, r2, true) === OVER) return true;
      }
    }
    return false;
  }

  /** Recorre las aristas de las caras sin cubrir (después de `points`). `floor`: máximo ya hallado en la otra dirección. */
  edges(floor = 0): SweepAnswer {
    if (this.raise) {
      this.lift(floor);
      this.climbPeaks();
    }
    let answer: SweepAnswer = 'within';
    this.eachEdge((u, v, t) => {
      const edge = this.walkEdge(u, v, this.centerFace[t]);
      if (edge !== 'within') answer = edge;
      return edge !== 'over';
    });
    return answer;
  }

  /**
   * Sin `raise`: avisa de cada vértice, centroide y arista que se pasa del límite, con los vértices de `from` que lo definen
   * y el triángulo de la otra malla más cercano, hasta que `visit` devuelva false. Es un recorrido propio, sin `points`.
   */
  eachOver(visit: (vertices: readonly number[], face: number) => boolean): void {
    const I = this.from.indices;
    const over = new Uint8Array(this.vertexFace.length);
    for (let v = 0; v < over.length; v++) {
      if (this.vertex(v) !== OVER) continue;
      over[v] = 1;
      this.vertexFace[v] = this.hit.faceIndex;
      if (!visit([v], this.hit.faceIndex)) return;
    }
    for (let t = 0; t < this.covered.length; t++) {
      if (this.center(t) !== OVER) continue;
      this.centerFace[t] = this.hit.faceIndex;
      if (!visit([I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], this.hit.faceIndex)) return;
    }
    this.eachEdge((u, v, t) => over[u] === 1 || over[v] === 1 || this.walkEdge(u, v, this.centerFace[t]) === 'within'
      || visit([u, v], this.hit.faceIndex));
  }

  /** Cada arista de las caras sin cubrir, una vez, hasta que `visit` devuelva false. */
  private eachEdge(visit: (u: number, v: number, t: number) => boolean): void {
    const I = this.from.indices;
    const n = this.vertexFace.length;
    const seen = new Set<number>();
    for (let t = 0; t < this.covered.length; t++) {
      if (this.covered[t]) continue;
      for (let k = 0; k < 3; k++) {
        const u = I[t * 3 + k], v = I[t * 3 + ((k + 1) % 3)];
        const key = u < v ? u * n + v : v * n + u;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!visit(u, v, t)) return;
      }
    }
  }

  /**
   * Límite al cuadrado con que se da por cubierto. Al medir lleva una holgura de coma flotante: dos superficies paralelas
   * están enteras en el máximo, y sin ella el redondeo obligaría a recorrerlas a pasos mínimos.
   */
  private get maxSq(): number {
    return this.limit * this.limit * (this.raise ? 1 + SURFACE_SWEEP.roundRel : 1);
  }

  private lift(distance: number): void {
    if (distance > this.worst) this.worst = distance;
    if (distance > this.limit) this.limit = distance;
  }

  /**
   * Mide `p` y devuelve el triángulo hallado, u `OVER` si se pasa del límite fijo. `cut`: con false da el triángulo más cercano de
   * verdad. `within`: ya se sabe que `p` está dentro del límite (acota la consulta).
   */
  private measure(cut = true, within = false): number {
    this.samples++;
    const enough = cut ? this.limit * SURFACE_SWEEP.cutRel : 0;
    const h = this.to.closestPointToPoint(this.p, this.hit, enough, within ? this.limit * 1.01 : Infinity)!;
    if (h.distance > this.limit && !this.raise) return OVER;
    // Bajo `cutRel` la consulta puede haberse cortado antes: no es una medida exacta y tampoco cambia el máximo.
    if (this.raise && h.distance > this.limit * SURFACE_SWEEP.cutRel) this.lift(h.distance);
    return h.faceIndex;
  }

  /**
   * Mide un punto de la cara `t`. Con `known`, primero prueba los triángulos ya hallados para ella: si uno está dentro del
   * límite, no hay más que medir. Al medir se exige que esté bajo `cutRel` del límite: un punto más lejano puede estar al pie
   * de un máximo, y para ubicar su zona hace falta el triángulo más cercano.
   */
  private atBarycentric(t: number, r1: number, r2: number, known = false): number {
    this.setBarycentric(t, r1, r2);
    if (known) {
      const I = this.from.indices;
      const near = this.raise ? (this.limit * SURFACE_SWEEP.cutRel) ** 2 : this.maxSq;
      for (const face of [this.centerFace[t], this.vertexFace[I[t * 3]], this.vertexFace[I[t * 3 + 1]], this.vertexFace[I[t * 3 + 2]]]) {
        if (this.distanceSq(this.p.x, this.p.y, this.p.z, face) > near) continue;
        this.samples++;
        return face;
      }
    }
    const face = this.measure();
    if (this.raise) this.keepPeak({ d: this.hit.distance, t, r1, r2 });
    return face;
  }

  private setBarycentric(t: number, r1: number, r2: number): void {
    const P = this.from.positions, I = this.from.indices;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const w = 1 - r1 - r2;
    this.p.set(w * P[a] + r1 * P[b] + r2 * P[c], w * P[a + 1] + r1 * P[b + 1] + r2 * P[c + 1], w * P[a + 2] + r1 * P[b + 2] + r2 * P[c + 2]);
  }

  private keepPeak(peak: Peak): void {
    const zone = peak.t * (this.toIndices.length / 3) + this.hit.faceIndex;
    if (peak.d > (this.peaks.get(zone)?.d ?? -1)) this.peaks.set(zone, peak);
  }

  /** Sube desde cada punto de `peaks` al máximo de su cara: doce direcciones, con el paso a la mitad si ninguna mejora. */
  private climbPeaks(): void {
    const starts = [...this.peaks.values()].sort((a, b) => b.d - a.d).slice(0, SURFACE_SWEEP.maxPeaks);
    for (const start of starts) {
      const side = this.longestSide(start.t);
      // La distancia no crece más de lo que se avanza: si ni con toda la cara por delante pasa del máximo, no hay qué subir.
      if (start.d + side <= this.limit) continue;
      let { r1, r2 } = start;
      this.setBarycentric(start.t, r1, r2);
      this.measure(false);
      let d = this.hit.distance;
      const finest = (SURFACE_SWEEP.peakStepRel * this.limit) / side;
      // Se abandona cuando a este paso ya no alcanza el máximo: lo que falta por subir es del orden del paso.
      for (let step = 0.25; step > finest && d + 4 * step * side > this.limit;) {
        let better = false;
        for (const [a, b] of CLIMB_DIRECTIONS) {
          const q1 = r1 + a * step, q2 = r2 + b * step;
          if (q1 < 0 || q2 < 0 || q1 + q2 > 1) continue;
          this.setBarycentric(start.t, q1, q2);
          this.measure(false);
          if (this.hit.distance <= d) continue;
          d = this.hit.distance; r1 = q1; r2 = q2;
          better = true;
        }
        if (!better) step /= 2;
      }
    }
    this.peaks.clear();
  }

  private longestSide(t: number): number {
    const P = this.from.positions, I = this.from.indices;
    const side = (j: number, k: number) => {
      const a = I[t * 3 + j] * 3, b = I[t * 3 + k] * 3;
      return Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    };
    return Math.max(side(0, 1), side(1, 2), side(2, 0));
  }

  /** ¿El triángulo `face` cubre la cara `t` completa? (sus tres vértices a `limit` o menos de él) */
  private covers(face: number, t: number): boolean {
    const P = this.from.positions, I = this.from.indices;
    for (let j = 0; j < 3; j++) {
      const v = I[t * 3 + j] * 3;
      if (this.distanceSq(P[v], P[v + 1], P[v + 2], face) > this.maxSq) return false;
    }
    return true;
  }

  /** Mide el vértice `v` (0 sin consultar si está tal cual en la otra malla). */
  private vertex(v: number): number {
    if (this.vertexFace[v] >= 0) { this.samples++; return this.vertexFace[v]; }
    const P = this.from.positions;
    this.p.set(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    const face = this.measure();
    if (face !== OVER) this.vertexFace[v] = face;
    return face;
  }

  /** Mide el centroide de `t`, salvo que un solo triángulo ya cubra la cara, y anota si el hallado la cubre. */
  private center(t: number): number {
    const I = this.from.indices;
    for (let k = 0; k < 3 && !this.covered[t]; k++) {
      if (this.covers(this.vertexFace[I[t * 3 + k]], t)) this.covered[t] = 1;
    }
    if (this.covered[t]) { this.samples++; return this.centerFace[t]; }
    const face = this.atBarycentric(t, 1 / 3, 1 / 3);
    if (face !== OVER) {
      this.centerFace[t] = face;
      if (this.covers(face, t)) this.covered[t] = 1;
    }
    return face;
  }

  /** Recorre la arista `u`–`v` saltando de triángulo en triángulo; `center`: el hallado para el centroide de su cara. */
  private walkEdge(u: number, v: number, center: number): SweepAnswer {
    const P = this.from.positions;
    const ax = P[u * 3], ay = P[u * 3 + 1], az = P[u * 3 + 2];
    const dx = P[v * 3] - ax, dy = P[v * 3 + 1] - ay, dz = P[v * 3 + 2] - az;
    const length = Math.hypot(dx, dy, dz);
    if (!(length > 0)) return 'within';
    const reaches = (s: number, face: number) => this.distanceSq(ax + s * dx, ay + s * dy, az + s * dz, face) <= this.maxSq;
    const measureAt = (s: number, cut: boolean, within: boolean) => {
      this.p.set(ax + s * dx, ay + s * dy, az + s * dz);
      return this.measure(cut, within);
    };
    // Los triángulos ya hallados (los de los extremos y el de la cara; en el cuarto lugar, el último consultado): casi
    // siempre bastan para toda la arista.
    const known = [this.vertexFace[u], this.vertexFace[v], center];
    let s = 0;
    /** El último avance no alcanzó: se repite con el triángulo más cercano y precisión fina. */
    let fine = false;
    for (;;) {
      const step = (SURFACE_SWEEP.stepRel * this.limit) / length;
      // La precisión gruesa deja `s` a más de `cutRel` del límite de su triángulo: la consulta siguiente da otro.
      const precision = fine ? step / 4 : (0.2 * this.limit) / length;
      let next = s;
      for (const face of known) next = Math.max(next, this.farthest(next, precision, (x) => reaches(x, face)));
      if (next >= 1) return 'within';
      if (next - s >= step) {
        s = next;
        fine = false;
      } else if (!fine) {
        fine = true;
      } else {
        // Ni el triángulo más cercano avanza: aquí la distancia está en el límite.
        if (!this.raise) return 'unsure';
        s = this.climb(s, step, (x, cut) => measureAt(x, cut, false));
        if (s >= 1) return 'within';
      }
      const face = measureAt(s, !fine, true);
      if (face === OVER) return this.hit.distance > this.limit * (1 + SURFACE_SWEEP.stepRel) ? 'over' : 'unsure';
      known[3] = face;
    }
  }

  /** Hasta dónde se cumple `reaches` desde `s` (en [s, 1]): los puntos a `limit` o menos de un triángulo son un tramo (convexidad). */
  private farthest(s: number, precision: number, reaches: (s: number) => boolean): number {
    if (!reaches(s)) return s;
    if (reaches(1)) return 1;
    let lo = s, hi = 1;
    while (hi - lo > precision && hi - lo > 1e-12) {
      const mid = (lo + hi) / 2;
      if (reaches(mid)) lo = mid; else hi = mid;
    }
    return lo;
  }

  /**
   * Al medir, desde un punto `s` que ya está en el máximo: busca más adelante (a la mitad de lo que queda, a un cuarto…)
   * un punto que lo suba y sigue desde `s` con el máximo nuevo; si no hay, avanza un paso.
   */
  private climb(s: number, step: number, measureAt: (s: number, cut: boolean) => number): number {
    const before = this.limit;
    for (let ahead = (1 - s) / 2; ahead > step; ahead /= 2) {
      measureAt(s + ahead, true);
      if (this.limit > before) return s;
    }
    const next = Math.min(1, s + step);
    measureAt(next, false);
    return next;
  }

  /** Distancia al cuadrado de un punto al triángulo `face` de la otra malla (regiones de Voronoi; Ericson, 5.1.5). */
  private distanceSq(px: number, py: number, pz: number, face: number): number {
    const Q = this.toPositions, J = this.toIndices;
    const a = J[face * 3] * 3, b = J[face * 3 + 1] * 3, c = J[face * 3 + 2] * 3;
    const ax = Q[a], ay = Q[a + 1], az = Q[a + 2];
    const abx = Q[b] - ax, aby = Q[b + 1] - ay, abz = Q[b + 2] - az;
    const acx = Q[c] - ax, acy = Q[c + 1] - ay, acz = Q[c + 2] - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const away = (v: number, w: number) => (apx - v * abx - w * acx) ** 2 + (apy - v * aby - w * acy) ** 2 + (apz - v * abz - w * acz) ** 2;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return away(0, 0);
    const abab = abx * abx + aby * aby + abz * abz, abac = abx * acx + aby * acy + abz * acz, acac = acx * acx + acy * acy + acz * acz;
    const d3 = d1 - abab, d4 = d2 - abac;
    if (d3 >= 0 && d4 <= d3) return away(1, 0);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return away(d1 / (d1 - d3 || 1), 0);
    const d5 = d1 - abac, d6 = d2 - acac;
    if (d6 >= 0 && d5 <= d6) return away(0, 1);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return away(0, d2 / (d2 - d6 || 1));
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
      return away(1 - w, w);
    }
    const sum = va + vb + vc;
    return sum > 0 ? away(vb / sum, vc / sum) : Math.min(away(0, 0), away(1, 0), away(0, 1));
  }
}
