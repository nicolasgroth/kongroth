/**
 * @file src/engine/measure/shellWinding.ts
 * @description Comprobación exacta de cáscaras, sin Manifold: qué triángulos se atraviesan y cuántas veces encierran las
 * cáscaras un punto. La usa el volumen real: una parte bien armada encierra cada punto una vez o ninguna, y un hueco solo
 * quita donde hay material. Los triángulos se buscan con un BVH (`three-mesh-bvh`), así que dos paredes paralelas y
 * cercanas no se comparan todas con todas. Los rayos van en una dirección oblicua, para no rozar aristas de cajas
 * alineadas a los ejes. Que dos caras se toquen o coincidan no es atravesarse.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { BufferAttribute, BufferGeometry, Matrix4, type Box3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Vec3 } from '../../types/kura';

/** Pasos de búsqueda (nodos y triángulos mirados) de una comprobación completa; sobre él no se sabe (`null`). */
export const MAX_WINDING_CHECKS = 1e8;

/** Pasos que quedan; varias `ShellWinding` de una misma comprobación comparten la cuenta. */
export interface WindingChecks {
  left: number;
}

/** Base oblicua (filas ortonormales): los rayos van por la tercera, lejos de las direcciones habituales de modelado. */
const TURN = (() => {
  const [a, b] = [0.6180339, 0.4142135];
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  return [[ca, -sa, 0], [cb * sa, cb * ca, -sb], [sb * sa, sb * ca, cb]] as const;
})();
const RAY = TURN[2];
const SAME_SPACE = new Matrix4();

/** Lo que un rayo desde un punto dice de las cáscaras de un árbol; los valores se suman entre árboles. */
export interface RayLevels {
  /** Vueltas que encierran el punto si se corre por encima de las caras que pasan por él. */
  above: number;
  /** Vueltas si se corre por debajo de ellas. */
  below: number;
  /** Vueltas si se corre hacia `toward`; sin ella, 0. */
  aside: number;
}

export class ShellWinding {
  /** Nueve coordenadas giradas (`TURN`) por triángulo de la lista. */
  private readonly q: Float64Array;
  private readonly bvh: MeshBVH;

  /**
   * `tris`: triángulos de `T` que entran, al menos uno; todas las consultas usan su posición en esta lista. `tolMm`:
   * separación bajo la que dos caras coinciden.
   */
  constructor(
    P: ArrayLike<number>, T: ArrayLike<number>, readonly tris: ArrayLike<number>, private readonly tolMm: number,
    private readonly checks: WindingChecks = { left: MAX_WINDING_CHECKS },
  ) {
    const n = tris.length;
    const q = (this.q = new Float64Array(9 * n));
    const index = new Uint32Array(3 * n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const v = (index[3 * i + k] = T[3 * tris[i] + k]);
        for (let d = 0; d < 3; d++) q[9 * i + 3 * k + d] = TURN[d][0] * P[3 * v] + TURN[d][1] * P[3 * v + 1] + TURN[d][2] * P[3 * v + 2];
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(P instanceof Float32Array ? P : Float32Array.from(P), 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    // `indirect`: no reordena los triángulos, y su número sigue siendo la posición en `tris`.
    this.bvh = new MeshBVH(geometry, { indirect: true });
  }

  private min(i: number, d: number): number {
    return Math.min(this.q[9 * i + d], this.q[9 * i + 3 + d], this.q[9 * i + 6 + d]);
  }

  private max(i: number, d: number): number {
    return Math.max(this.q[9 * i + d], this.q[9 * i + 3 + d], this.q[9 * i + 6 + d]);
  }

  /**
   * Recorre los pares (uno de aquí, otro de `other`) que se atraviesan, con un punto del cruce en coordenadas giradas,
   * hasta que `visit` responda verdadero. Devuelve si eso pasó; `null` si pasa el tope. `onTouch`: los de aquí que podrían
   * tocar a uno de `other` sin atravesarlo (de más, nunca de menos).
   */
  eachCrossing(other: ShellWinding, visit: (i: number, j: number, at: Vec3) => boolean, onTouch?: (i: number) => void): boolean | null {
    let found = false;
    const { checks } = this;
    this.bvh.bvhcast(other.bvh, SAME_SPACE, {
      intersectsRanges: (o1, n1, o2, n2) => {
        checks.left -= n1 * n2;
        for (let a = o1; a < o1 + n1 && checks.left >= 0 && !found; a++) {
          const i = this.bvh.resolveTriangleIndex(a);
          for (let b = o2; b < o2 + n2 && !found; b++) {
            const j = other.bvh.resolveTriangleIndex(b);
            const at = this.piercedAt(i, other, j);
            if (at === 'touch') onTouch?.(i);
            else if (at && visit(i, j, at)) found = true;
          }
        }
        return found || checks.left < 0;
      },
    });
    if (found) return true;
    return checks.left < 0 ? null : false;
  }

  /** Si algún par de triángulos de la lista admitido por `pairable` se atraviesa; `null` si pasa el tope. */
  crosses(pairable: (i: number, j: number) => boolean): boolean | null {
    return this.eachCrossing(this, (i, j) => i < j && pairable(i, j));
  }

  /** Distancia de los vértices del triángulo `j` de `other` al plano de `i` (0 bajo la tolerancia) y su normal; `null` si `i` no tiene área. */
  private heights(i: number, other: ShellWinding, j: number): { n: Vec3; d: Vec3 } | null {
    const q = this.q, r = other.q, a = 9 * i, b = 9 * j;
    let [nx, ny, nz] = this.normal(i);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(len > 0)) return null;
    nx /= len;
    ny /= len;
    nz /= len;
    const at = (k: number): number => {
      const h = nx * (r[b + k] - q[a]) + ny * (r[b + k + 1] - q[a + 1]) + nz * (r[b + k + 2] - q[a + 2]);
      return Math.abs(h) < this.tolMm ? 0 : h;
    };
    return { n: [nx, ny, nz], d: [at(0), at(3), at(6)] };
  }

  /**
   * Punto del cruce si los dos triángulos se atraviesan (cada uno tiene vértices a ambos lados del otro y comparten un
   * tramo de la recta común): el medio de ese tramo. `touch` si no se atraviesan pero podrían tocarse; `null` si están aparte.
   */
  private piercedAt(i: number, other: ShellWinding, j: number): Vec3 | 'touch' | null {
    for (let d = 0; d < 3; d++) if (this.max(i, d) < other.min(j, d) || other.max(j, d) < this.min(i, d)) return null;
    const oneSide = (d: Vec3): boolean => Math.min(d[0], d[1], d[2]) > 0 || Math.max(d[0], d[1], d[2]) < 0;
    const bothSides = (d: Vec3): boolean => Math.min(d[0], d[1], d[2]) < 0 && Math.max(d[0], d[1], d[2]) > 0;
    const ofJ = this.heights(i, other, j);
    if (!ofJ || oneSide(ofJ.d)) return null;
    const ofI = other.heights(j, this, i);
    if (!ofI || oneSide(ofI.d)) return null;
    if (!bothSides(ofJ.d) || !bothSides(ofI.d)) return 'touch';
    const [m, n] = [ofJ.n, ofI.n];
    const line: Vec3 = [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]];
    const len = Math.hypot(line[0], line[1], line[2]);
    if (!(len > 0)) return 'touch';
    for (let k = 0; k < 3; k++) line[k] /= len;
    const [p0, a0, a1] = this.span(i, ofI.d, line), [, b0, b1] = other.span(j, ofJ.d, line);
    const lo = Math.max(a0, b0), hi = Math.min(a1, b1);
    if (!(hi - lo > this.tolMm)) return hi - lo < -this.tolMm ? null : 'touch';
    const step = (lo + hi) / 2 - a0;
    return [p0[0] + step * line[0], p0[1] + step * line[1], p0[2] + step * line[2]];
  }

  /**
   * Tramo de la recta de dirección `line` dentro del triángulo `i`, cuyos vértices están a distancias `d` del otro plano:
   * su primer punto y las posiciones de los dos sobre la recta.
   */
  private span(i: number, d: Vec3, line: Vec3): [Vec3, number, number] {
    const { q } = this;
    let first: Vec3 = [0, 0, 0], lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 3; k++) {
      const m = (k + 1) % 3;
      const f = d[k] === 0 ? 0 : d[k] * d[m] < 0 ? d[k] / (d[k] - d[m]) : -1;
      if (f < 0) continue;
      const a = 9 * i + 3 * k, b = 9 * i + 3 * m;
      const p: Vec3 = [q[a] + f * (q[b] - q[a]), q[a + 1] + f * (q[b + 1] - q[a + 1]), q[a + 2] + f * (q[b + 2] - q[a + 2])];
      const t = line[0] * p[0] + line[1] * p[1] + line[2] * p[2];
      if (t < lo) [first, lo] = [p, t];
      if (t > hi) hi = t;
    }
    return [first, lo, hi];
  }

  /** Área del triángulo `i`, vista en la dirección de los rayos. */
  area(i: number): number {
    return Math.abs(this.normal(i)[2]) / 2;
  }

  /** Normal (de largo proporcional al área) del triángulo `i`, en coordenadas giradas. */
  private normal(i: number): Vec3 {
    const { q } = this, o = 9 * i;
    const ux = q[o + 3] - q[o], uy = q[o + 4] - q[o + 1], uz = q[o + 5] - q[o + 2];
    const vx = q[o + 6] - q[o], vy = q[o + 7] - q[o + 1], vz = q[o + 8] - q[o + 2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  }

  /** Dirección que se aleja a la vez del triángulo `i` y del `j` de `other`, que se atraviesan, por el lado de sus normales. */
  asideOf(i: number, other: ShellWinding, j: number): Vec3 {
    const a = this.normal(i), b = other.normal(j);
    const la = Math.hypot(...a), lb = Math.hypot(...b);
    return [a[0] / la + b[0] / lb, a[1] / la + b[1] / lb, a[2] / la + b[2] / lb];
  }

  /** Centro del triángulo `i`, en coordenadas giradas. */
  centre(i: number): Vec3 {
    const { q } = this;
    return [0, 1, 2].map((d) => (q[9 * i + d] + q[9 * i + 3 + d] + q[9 * i + 6 + d]) / 3) as Vec3;
  }

  /**
   * Cuántas veces encierran el punto `c` (coordenadas giradas) los triángulos admitidos por `counts`: 1 dentro de un
   * cuerpo, 0 fuera, −1 dentro de uno al revés. `through`: triángulo que pasa por `c`, sin comprobarlo. `toward`: ver
   * `RayLevels.aside`. `null` si pasa el tope.
   */
  levelsAt(c: Vec3, { counts, through = -1, toward }: { counts?: (j: number) => boolean; through?: number; toward?: Vec3 } = {}): RayLevels | null {
    const { q, tolMm, checks } = this;
    // El rayo parte bajo la tolerancia, para ver también las caras que pasan por el punto.
    const origin = [0, 1, 2].map((d) => TURN[0][d] * c[0] + TURN[1][d] * c[1] + TURN[2][d] * (c[2] - 2 * tolMm));
    let above = 0, here = 0, side = 0;
    const isHit = ({ min, max }: Box3): boolean => {
      if (--checks.left < 0) return false;
      let near = 0, far = Infinity;
      for (let d = 0; d < 3; d++) {
        const [lo, hi] = d === 0 ? [min.x, max.x] : d === 1 ? [min.y, max.y] : [min.z, max.z];
        const t0 = (lo - tolMm - origin[d]) / RAY[d], t1 = (hi + tolMm - origin[d]) / RAY[d];
        near = Math.max(near, Math.min(t0, t1));
        far = Math.min(far, Math.max(t0, t1));
      }
      return near <= far;
    };
    const cross = (j: number): void => {
      const o = 9 * j;
      const ax = q[o] - c[0], ay = q[o + 1] - c[1], bx = q[o + 3] - c[0], by = q[o + 4] - c[1], dx = q[o + 6] - c[0], dy = q[o + 7] - c[1];
      const wa = bx * dy - by * dx, wb = dx * ay - dy * ax, wc = ax * by - ay * bx;
      const area = wa + wb + wc;
      if (area === 0) return;
      let z = 0;
      if (j !== through) {
        if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) return;
        z = (wa * q[o + 2] + wb * q[o + 5] + wc * q[o + 8]) / area - c[2];
      }
      if (z > tolMm) above += Math.sign(area);
      else if (z >= -tolMm) {
        here += Math.sign(area);
        if (!toward) return;
        // Desde el lado de su normal, el rayo la cruza solo si ella mira hacia abajo; desde el otro, solo si mira hacia arriba.
        const n = this.normal(j);
        const inFront = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] > 0;
        if (inFront !== area > 0) side += Math.sign(area);
      }
    };
    this.bvh.shapecast({
      intersectsBounds: isHit,
      intersectsRange: (offset, count) => {
        checks.left -= count;
        for (let s = offset; s < offset + count; s++) {
          const j = this.bvh.resolveTriangleIndex(s);
          if (!counts || counts(j)) cross(j);
        }
        return checks.left < 0;
      },
    });
    return checks.left < 0 ? null : { above, below: above + here, aside: toward ? above + side : 0 };
  }

  /** `levelsAt` a los dos lados de la cara `i`: arriba y abajo de ella y de las que coinciden con ella. */
  aroundFace(i: number, counts: (j: number) => boolean): [number, number] | null {
    const r = this.levelsAt(this.centre(i), { counts, through: i });
    return r && [r.above, r.below];
  }
}
