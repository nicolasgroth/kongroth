/**
 * @file src/engine/measure/shellWinding.ts
 * @description Comprobación exacta de cáscaras, sin Manifold: si dos se atraviesan (o una a sí misma) y cuántas veces
 * encierran los puntos junto a una cara. La usa el volumen real: una parte bien armada encierra cada punto una vez o
 * ninguna, y un hueco solo quita donde hay material. Los triángulos se giran en un ángulo oblicuo (así un rayo vertical
 * no roza aristas de cajas alineadas a los ejes) y se reparten en una rejilla vista desde arriba: cada consulta mira solo
 * los de su celda. Que dos caras se toquen o coincidan no es atravesarse.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

/** Comparaciones entre triángulos de todas las consultas de una comprobación; sobre él no se sabe (`null`). */
export const MAX_WINDING_CHECKS = 2e7;
/** Celdas por lado de la rejilla, y entradas por triángulo que admite antes de agrandar las celdas. */
const MAX_GRID_SIDE = 1024;
const MAX_ENTRIES_PER_TRIANGLE = 16;

/** Giro oblicuo (filas ortonormales): ningún eje queda cerca de una dirección habitual de modelado. */
const TURN = (() => {
  const [a, b] = [0.6180339, 0.4142135];
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  return [[ca, -sa, 0], [cb * sa, cb * ca, -sb], [sb * sa, sb * ca, cb]] as const;
})();

export class ShellWinding {
  /** Nueve coordenadas giradas por triángulo de la lista. */
  private readonly q: Float64Array;
  private readonly lo: [number, number];
  private readonly step: [number, number];
  private readonly side: number;
  private readonly start: Uint32Array;
  private readonly items: Uint32Array;
  /** Comparaciones que quedan. */
  private left: number;

  /**
   * `tris`: triángulos de `T` que entran; todas las consultas usan su posición en esta lista. `tolMm`: separación bajo la
   * que dos caras coinciden. `maxChecks`: tope de comparaciones.
   */
  constructor(
    P: ArrayLike<number>, T: ArrayLike<number>, readonly tris: ArrayLike<number>, private readonly tolMm: number, maxChecks = MAX_WINDING_CHECKS,
  ) {
    this.left = maxChecks;
    const n = tris.length;
    const q = (this.q = new Float64Array(9 * n));
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const v = 3 * T[3 * tris[i] + k];
        for (let d = 0; d < 3; d++) {
          const x = TURN[d][0] * P[v] + TURN[d][1] * P[v + 1] + TURN[d][2] * P[v + 2];
          q[9 * i + 3 * k + d] = x;
          if (d < 2) {
            if (x < lo[d]) lo[d] = x;
            if (x > hi[d]) hi[d] = x;
          }
        }
      }
    }
    this.lo = [lo[0], lo[1]];
    let side = Math.max(1, Math.min(MAX_GRID_SIDE, Math.ceil(Math.sqrt(n))));
    const stepOf = (s: number): [number, number] => [Math.max(hi[0] - lo[0], 1e-9) / s, Math.max(hi[1] - lo[1], 1e-9) / s];
    // Con pocos triángulos muy grandes entre muchos chicos, la rejilla fina repetiría los grandes en casi todas las celdas.
    for (; ; side = Math.ceil(side / 2)) {
      this.step = stepOf((this.side = side));
      let entries = 0;
      for (let i = 0; i < n; i++) {
        const [x0, x1, y0, y1] = this.cellsOf(i);
        entries += (x1 - x0 + 1) * (y1 - y0 + 1);
      }
      if (side === 1 || entries <= MAX_ENTRIES_PER_TRIANGLE * n) break;
    }
    const start = (this.start = new Uint32Array(side * side + 1));
    const each = (visit: (cell: number, i: number) => void): void => {
      for (let i = 0; i < n; i++) {
        const [x0, x1, y0, y1] = this.cellsOf(i);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) visit(y * side + x, i);
      }
    };
    each((cell) => start[cell + 1]++);
    for (let c = 0; c < side * side; c++) start[c + 1] += start[c];
    this.items = new Uint32Array(start[side * side]);
    const next = start.slice();
    each((cell, i) => (this.items[next[cell]++] = i));
  }

  private min(i: number, d: number): number {
    return Math.min(this.q[9 * i + d], this.q[9 * i + 3 + d], this.q[9 * i + 6 + d]);
  }

  private max(i: number, d: number): number {
    return Math.max(this.q[9 * i + d], this.q[9 * i + 3 + d], this.q[9 * i + 6 + d]);
  }

  private cell(x: number, d: 0 | 1): number {
    return Math.max(0, Math.min(this.side - 1, Math.floor((x - this.lo[d]) / this.step[d])));
  }

  private cellsOf(i: number): [number, number, number, number] {
    return [this.cell(this.min(i, 0), 0), this.cell(this.max(i, 0), 0), this.cell(this.min(i, 1), 1), this.cell(this.max(i, 1), 1)];
  }

  /** Si algún par de triángulos admitido por `pairable` se atraviesa; `null` si pasa el tope. */
  crosses(pairable: (i: number, j: number) => boolean): boolean | null {
    for (let c = 0; c < this.side * this.side; c++) {
      if (this.start[c + 1] - this.start[c] < 2) continue;
      const here = Array.from(this.items.subarray(this.start[c], this.start[c + 1]), (i) => ({ i, z0: this.min(i, 2), z1: this.max(i, 2) }));
      here.sort((a, b) => a.z0 - b.z0);
      for (let a = 0; a < here.length; a++) {
        for (let b = a + 1; b < here.length && here[b].z0 < here[a].z1; b++) {
          if (--this.left < 0) return null;
          if (pairable(here[a].i, here[b].i) && this.pierces(here[a].i, here[b].i)) return true;
        }
      }
    }
    return false;
  }

  /** Distancia de los vértices de `j` al plano de `i` (0 bajo la tolerancia) y su normal; `null` si `i` no tiene área. */
  private heights(i: number, j: number): { n: number[]; d: number[] } | null {
    const { q } = this;
    const [a, b] = [9 * i, 9 * j];
    const u = [0, 1, 2].map((k) => q[a + 3 + k] - q[a + k]);
    const v = [0, 1, 2].map((k) => q[a + 6 + k] - q[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (!(len > 0)) return null;
    for (let k = 0; k < 3; k++) n[k] /= len;
    const d = [0, 3, 6].map((k) => {
      const h = n[0] * (q[b + k] - q[a]) + n[1] * (q[b + k + 1] - q[a + 1]) + n[2] * (q[b + k + 2] - q[a + 2]);
      return Math.abs(h) < this.tolMm ? 0 : h;
    });
    return { n, d };
  }

  /** Los dos triángulos se atraviesan: cada uno tiene vértices a ambos lados del otro y comparten un tramo de la recta común. */
  private pierces(i: number, j: number): boolean {
    for (const d of [0, 1]) if (this.max(i, d) <= this.min(j, d) || this.max(j, d) <= this.min(i, d)) return false;
    const bothSides = (d: readonly number[]): boolean => Math.min(...d) < 0 && Math.max(...d) > 0;
    const ofJ = this.heights(i, j);
    if (!ofJ || !bothSides(ofJ.d)) return false;
    const ofI = this.heights(j, i);
    if (!ofI || !bothSides(ofI.d)) return false;
    const [m, n] = [ofJ.n, ofI.n];
    const line = [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]];
    const len = Math.hypot(line[0], line[1], line[2]);
    if (!(len > 0)) return false;
    const [a0, a1] = this.span(i, ofI.d, line), [b0, b1] = this.span(j, ofJ.d, line);
    return (Math.min(a1, b1) - Math.max(a0, b0)) / len > this.tolMm;
  }

  /** Tramo de la recta `line` dentro del triángulo `i`, cuyos vértices están a distancias `d` del otro plano. */
  private span(i: number, d: readonly number[], line: readonly number[]): [number, number] {
    const at = (k: number): number => line[0] * this.q[9 * i + 3 * k] + line[1] * this.q[9 * i + 3 * k + 1] + line[2] * this.q[9 * i + 3 * k + 2];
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

  /**
   * Cuántas veces encierran los triángulos admitidos por `counts` los puntos a cada lado del centro de `i` (arriba y
   * abajo de esa cara y de las que coinciden con ella): 1 dentro de un cuerpo, 0 fuera, −1 dentro de uno al revés. `null` si pasa el tope.
   */
  aroundFace(i: number, counts: (j: number) => boolean): [number, number] | null {
    const { q } = this;
    const c = [0, 1, 2].map((d) => (q[9 * i + d] + q[9 * i + 3 + d] + q[9 * i + 6 + d]) / 3);
    const at = this.cell(c[1], 1) * this.side + this.cell(c[0], 0);
    if ((this.left -= this.start[at + 1] - this.start[at]) < 0) return null;
    let above = 0, here = 0;
    for (let s = this.start[at]; s < this.start[at + 1]; s++) {
      const j = this.items[s], o = 9 * j;
      if (!counts(j)) continue;
      const [ax, ay, bx, by, dx, dy] = [q[o] - c[0], q[o + 1] - c[1], q[o + 3] - c[0], q[o + 4] - c[1], q[o + 6] - c[0], q[o + 7] - c[1]];
      const wa = bx * dy - by * dx, wb = dx * ay - dy * ax, wc = ax * by - ay * bx;
      if (!((wa >= 0 && wb >= 0 && wc >= 0) || (wa <= 0 && wb <= 0 && wc <= 0))) continue;
      const area = wa + wb + wc;
      if (area === 0) continue;
      const z = (wa * q[o + 2] + wb * q[o + 5] + wc * q[o + 8]) / area - c[2];
      if (z > this.tolMm) above += Math.sign(area);
      else if (z >= -this.tolMm) here += Math.sign(area);
    }
    return [above, above + here];
  }
}
