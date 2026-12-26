/**
 * @file src/engine/measure/shellWinding.ts
 * @description Cáscaras de triángulos sin Manifold: si se atraviesan o se tocan y cuántas veces encierran un punto. La
 * usa el volumen real: una parte bien armada encierra cada punto una vez o ninguna, y un hueco solo quita donde hay
 * material. Los triángulos se buscan con un BVH (`three-mesh-bvh`), así que dos paredes paralelas y cercanas no se
 * comparan todas con todas. Los rayos van en una dirección oblicua, para no rozar aristas de cajas alineadas a los ejes.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { BufferAttribute, BufferGeometry, Matrix4, type Box3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Vec3 } from '../../types/kura';

/** Pasos de búsqueda (nodos y triángulos mirados) por malla; sobre él no se sabe (`null`). */
export const MAX_WINDING_CHECKS = 3e7;

/** Pasos que quedan; todas las comprobaciones de una malla comparten la cuenta. */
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

/** Cómo están dos triángulos: `touch`, si no se atraviesan pero podrían tocarse (de más, nunca de menos). */
type Contact = 'apart' | 'touch' | 'cross';

export class ShellWinding {
  /** Nueve coordenadas giradas (`TURN`) por triángulo de la lista. */
  private readonly q: Float64Array;
  /** Plano de cada triángulo: normal unitaria y distancia al origen; NaN si no tiene área. */
  private readonly planes: Float64Array;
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
    const planes = (this.planes = new Float64Array(4 * n));
    const index = new Uint32Array(3 * n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const v = (index[3 * i + k] = T[3 * tris[i] + k]);
        for (let d = 0; d < 3; d++) q[9 * i + 3 * k + d] = TURN[d][0] * P[3 * v] + TURN[d][1] * P[3 * v + 1] + TURN[d][2] * P[3 * v + 2];
      }
      const o = 9 * i;
      const ux = q[o + 3] - q[o], uy = q[o + 4] - q[o + 1], uz = q[o + 5] - q[o + 2];
      const vx = q[o + 6] - q[o], vy = q[o + 7] - q[o + 1], vz = q[o + 8] - q[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      planes.set([nx / len, ny / len, nz / len, (nx * q[o] + ny * q[o + 1] + nz * q[o + 2]) / len], 4 * i);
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

  /** Las cajas de los dos triángulos se tocan. */
  private isNear(i: number, other: ShellWinding, j: number): boolean {
    for (let d = 0; d < 3; d++) {
      if (this.max(i, d) + this.tolMm < other.min(j, d) || other.max(j, d) + this.tolMm < this.min(i, d)) return false;
    }
    return true;
  }

  /** Recorre los pares (uno de aquí, otro de `other`) cercanos hasta que `stop` responda verdadero; falso si pasa el tope. */
  private eachPair(other: ShellWinding, stop: (i: number, j: number) => boolean): boolean {
    const { checks } = this;
    this.bvh.bvhcast(other.bvh, SAME_SPACE, {
      intersectsRanges: (o1, n1, o2, n2) => {
        checks.left -= n1 * n2;
        if (checks.left < 0) return true;
        for (let a = o1; a < o1 + n1; a++) {
          const i = this.bvh.resolveTriangleIndex(a);
          for (let b = o2; b < o2 + n2; b++) if (stop(i, other.bvh.resolveTriangleIndex(b))) return true;
        }
        return false;
      },
    });
    return checks.left >= 0;
  }

  /**
   * Si algún triángulo de aquí toca o atraviesa a uno de `other`. `null` si no se sabe, o si operarlos como sólidos pasaría
   * de `maxPairs` pares de triángulos con las cajas encimadas (lo que tarda Manifold depende de eso).
   */
  meets(other: ShellWinding, maxPairs: number): boolean | null {
    let isMet = false, pairs = 0;
    const isKnown = this.eachPair(other, (i, j) => {
      if (isMet && pairs > maxPairs) return true;
      if (!this.isNear(i, other, j)) return false;
      pairs++;
      isMet ||= this.contact(i, other, j) !== 'apart';
      return false;
    });
    return !isKnown || (isMet && pairs > maxPairs) ? null : isMet;
  }

  /** Si algún par de triángulos de la lista admitido por `pairable` se atraviesa; `null` si pasa el tope. */
  crosses(pairable: (i: number, j: number) => boolean): boolean | null {
    let isCrossed = false;
    const isKnown = this.eachPair(this, (i, j) => {
      isCrossed = i < j && pairable(i, j) && this.isNear(i, this, j) && this.contact(i, this, j) === 'cross';
      return isCrossed;
    });
    return isCrossed || (isKnown ? false : null);
  }

  /** Distancia del vértice `k` del triángulo `j` de `other` al plano de `i`; 0 bajo la tolerancia. */
  private height(i: number, other: ShellWinding, j: number, k: number): number {
    const { planes } = this, r = other.q, a = 4 * i, b = 9 * j + 3 * k;
    const h = planes[a] * r[b] + planes[a + 1] * r[b + 1] + planes[a + 2] * r[b + 2] - planes[a + 3];
    return Math.abs(h) < this.tolMm ? 0 : h;
  }

  /** `cross`: cada uno tiene vértices a ambos lados del otro y comparten un tramo de la recta común. */
  private contact(i: number, other: ShellWinding, j: number): Contact {
    const a0 = this.height(i, other, j, 0), a1 = this.height(i, other, j, 1), a2 = this.height(i, other, j, 2);
    // Sin área, las distancias son NaN y ninguna comparación vale.
    if (!(Math.min(a0, a1, a2) <= 0 && Math.max(a0, a1, a2) >= 0)) return 'apart';
    const b0 = other.height(j, this, i, 0), b1 = other.height(j, this, i, 1), b2 = other.height(j, this, i, 2);
    if (!(Math.min(b0, b1, b2) <= 0 && Math.max(b0, b1, b2) >= 0)) return 'apart';
    const [mx, my, mz] = this.planes.subarray(4 * i, 4 * i + 3), [nx, ny, nz] = other.planes.subarray(4 * j, 4 * j + 3);
    const line: Vec3 = [my * nz - mz * ny, mz * nx - mx * nz, mx * ny - my * nx];
    const len = Math.hypot(line[0], line[1], line[2]);
    // Casi paralelos: la recta común no dice nada.
    if (!(len > 1e-6)) return 'touch';
    for (let k = 0; k < 3; k++) line[k] /= len;
    const [lo1, hi1] = this.span(i, [b0, b1, b2], line), [lo2, hi2] = other.span(j, [a0, a1, a2], line);
    const shared = Math.min(hi1, hi2) - Math.max(lo1, lo2);
    const isThrough = Math.min(a0, a1, a2) < 0 && Math.max(a0, a1, a2) > 0
      && Math.min(b0, b1, b2) < 0 && Math.max(b0, b1, b2) > 0;
    if (isThrough && shared > this.tolMm) return 'cross';
    // Mientras más paralelos, más se alarga la tolerancia sobre la recta.
    return shared < -this.tolMm / len ? 'apart' : 'touch';
  }

  /** Tramo de la recta de dirección `line` dentro del triángulo `i`, cuyos vértices están a distancias `d` del otro plano. */
  private span(i: number, d: Vec3, line: Vec3): [number, number] {
    const { q } = this;
    const at = (k: number): number => line[0] * q[9 * i + 3 * k] + line[1] * q[9 * i + 3 * k + 1] + line[2] * q[9 * i + 3 * k + 2];
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 3; k++) {
      const m = (k + 1) % 3;
      const hit = d[k] === 0 ? at(k) : d[k] * d[m] < 0 ? at(k) + ((at(m) - at(k)) * d[k]) / (d[k] - d[m]) : null;
      if (hit === null) continue;
      if (hit < lo) lo = hit;
      if (hit > hi) hi = hit;
    }
    return [lo, hi];
  }

  /** Centro del triángulo `i`, en coordenadas giradas. */
  centre(i: number): Vec3 {
    const { q } = this;
    return [0, 1, 2].map((d) => (q[9 * i + d] + q[9 * i + 3 + d] + q[9 * i + 6 + d]) / 3) as Vec3;
  }

  /**
   * Cuántas veces encierran el punto `c` (coordenadas giradas) los triángulos admitidos por `counts`: 1 dentro de un
   * cuerpo, 0 fuera, −1 dentro de uno al revés. Si `c` está sobre una cara, por encima y por debajo de las que pasan por
   * él. `through`: triángulo que pasa por `c`, sin comprobarlo. `null` si pasa el tope.
   */
  private levelsAt(c: Vec3, counts?: (j: number) => boolean, through = -1): [number, number] | null {
    const { q, tolMm, checks } = this;
    // El rayo parte bajo la tolerancia, para ver también las caras que pasan por el punto.
    const origin = [0, 1, 2].map((d) => TURN[0][d] * c[0] + TURN[1][d] * c[1] + TURN[2][d] * (c[2] - 2 * tolMm));
    let above = 0, here = 0;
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
      else if (z >= -tolMm) here += Math.sign(area);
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
    return checks.left < 0 ? null : [above, above + here];
  }

  /** Cuántas veces encierra la cáscara el punto `c` (coordenadas giradas), que no está sobre ella; `null` si pasa el tope. */
  windingAt(c: Vec3): number | null {
    return this.levelsAt(c)?.[0] ?? null;
  }

  /** Vueltas a los dos lados de la cara `i` (arriba y abajo de ella y de las que coinciden con ella); `null` si pasa el tope. */
  aroundFace(i: number, counts: (j: number) => boolean): [number, number] | null {
    return this.levelsAt(this.centre(i), counts, i);
  }
}
