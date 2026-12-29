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
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const abab = abx * abx + aby * aby + abz * abz, abac = abx * acx + aby * acy + abz * acz, acac = acx * acx + acy * acy + acz * acz;
  const d3 = d1 - abab, d4 = d2 - abac, d5 = d1 - abac, d6 = d2 - acac;
  // El punto más cercano es a + v·ab + w·ac. Va sin funciones internas: es la cuenta que más se repite en la medida.
  let v = 0, w = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4, sum = va + vb + vc;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3 || 1);
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6 || 1);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
      v = 1 - w;
    } else if (sum > 0) {
      v = vb / sum;
      w = vc / sum;
    } else {
      // Triángulo sin área y cuentas que no deciden: la esquina más cercana.
      const toA = apx * apx + apy * apy + apz * apz, toB = toA - 2 * d1 + abab, toC = toA - 2 * d2 + acac;
      if (toB < toA && toB <= toC) v = 1;
      else if (toC < toA) w = 1;
    }
  }
  const x = apx - v * abx - w * acx, y = apy - v * aby - w * acy, z = apz - v * abz - w * acz;
  return x * x + y * y + z * z;
}
