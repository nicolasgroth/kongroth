/**
 * @file src/engine/simplify/triangleDistance.ts
 * @description Distancia al cuadrado de un punto a un triángulo de una malla (regiones de Voronoi; Ericson, «Real-Time
 * Collision Detection», 5.1.5). Siempre mide a un punto que está en el triángulo: si el redondeo, o un triángulo sin área,
 * hace elegir mal la región, el resultado es mayor que la distancia real, nunca menor. `SurfaceCover` se apoya en eso.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

export interface TriangleMesh { positions: ArrayLike<number>; indices: ArrayLike<number> }

export function distanceSqToTriangle(px: number, py: number, pz: number, mesh: TriangleMesh, face: number): number {
  const Q = mesh.positions, J = mesh.indices;
  const a = J[face * 3] * 3, b = J[face * 3 + 1] * 3, c = J[face * 3 + 2] * 3;
  const ax = Q[a], ay = Q[a + 1], az = Q[a + 2];
  const abx = Q[b] - ax, aby = Q[b + 1] - ay, abz = Q[b + 2] - az;
  const acx = Q[c] - ax, acy = Q[c + 1] - ay, acz = Q[c + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  /** Hasta el punto a + v·ab + w·ac. */
  const to = (v: number, w: number) => (apx - v * abx - w * acx) ** 2 + (apy - v * aby - w * acy) ** 2 + (apz - v * abz - w * acz) ** 2;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return to(0, 0);
  const abab = abx * abx + aby * aby + abz * abz, abac = abx * acx + aby * acy + abz * acz, acac = acx * acx + acy * acy + acz * acz;
  const d3 = d1 - abab, d4 = d2 - abac;
  if (d3 >= 0 && d4 <= d3) return to(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return to(d1 / (d1 - d3 || 1), 0);
  const d5 = d1 - abac, d6 = d2 - acac;
  if (d6 >= 0 && d5 <= d6) return to(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return to(0, d2 / (d2 - d6 || 1));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
    return to(1 - w, w);
  }
  const sum = va + vb + vc;
  return sum > 0 ? to(vb / sum, vc / sum) : Math.min(to(0, 0), to(1, 0), to(0, 1));
}
