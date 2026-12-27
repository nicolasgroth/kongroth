/**
 * @file src/engine/measure/__tests__/sharedCubesFixtures.ts
 * @description Cubos y cajas para las pruebas del volumen real con partes que comparten una cara, una arista o un punto
 * (lote G de `docs/diseno/CORRECCIONES_QA_CLASICO.md`): la malla con los vértices compartidos, como la deja la
 * importación, la misma sin compartir ninguno y el STL en texto que la produce. También pares de cuerpos no planos que
 * comparten todo un contorno (`rimPair`) y cuerpos con las caras hacia dentro (`insideOut`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshData, Vec3 } from '../../../types/kura';

/** Caja `[esquina mínima, tamaño]`. */
export type Box = [Vec3, Vec3];

const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2];
const CORNERS: Vec3[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];

/** Cubos de lado `size` con la esquina mínima en cada posición. */
export const cubesAt = (at: Vec3[], size = 40): Box[] => at.map((p) => [p, [size, size, size]]);

/** Los triángulos de las cajas, cada uno con sus tres puntos, en el orden de las cajas. */
export function boxTriangles(boxes: Box[]): Vec3[][] {
  return boxes.flatMap(([min, size]) => {
    const corner = (i: number) => CORNERS[i].map((c, d) => min[d] + c * size[d]) as Vec3;
    return Array.from({ length: FACES.length / 3 }, (_, t) => [0, 1, 2].map((k) => corner(FACES[3 * t + k])));
  });
}

/** Malla con un vértice por posición: lo que deja la importación de un STL. */
export function weldedMesh(tris: Vec3[][]): MeshData {
  const ids = new Map<string, number>();
  const positions: number[] = [];
  const indices = tris.flat().map((p) => {
    const key = p.join(' ');
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, (id = ids.size));
      positions.push(...p);
    }
    return id;
  });
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** Malla sin compartir ningún vértice (tres por triángulo). */
export function looseMesh(tris: Vec3[][]): MeshData {
  return { positions: Float32Array.from(tris.flat(2)), indices: Uint32Array.from({ length: 3 * tris.length }, (_, i) => i) };
}

/** Los mismos triángulos en otro orden (barajado fijo): las partes quedan intercaladas en el archivo. */
export function shuffled(tris: Vec3[][], seed = 7): Vec3[][] {
  const out = [...tris];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Los mismos triángulos con las caras hacia el otro lado: un cuerpo pasa a ser un hueco, y un hueco, un cuerpo. */
export const insideOut = (tris: Vec3[][]): Vec3[][] => tris.map(([a, b, c]) => [a, c, b]);

/**
 * Pares de cuerpos que comparten todo un contorno en zigzag de 3 a 6 vértices, cada uno hecho de un abanico por abajo y
 * otro por arriba, siempre los mismos (semilla fija). `count` pares; el número `i` tiene `3 + i % 4` vértices.
 */
export function rimPairs(count: number): [Vec3[][], Vec3[][]][] {
  let seed = 777;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const apexAt = (z: number): Vec3 => [(rnd() - 0.5) * 16, (rnd() - 0.5) * 16, z];
  return Array.from({ length: count }, (_, i) => {
    const n = 3 + (i % 4);
    const rim = Array.from({ length: n }, (_, k): Vec3 => [20 * Math.cos((2 * Math.PI * k) / n), 20 * Math.sin((2 * Math.PI * k) / n), (rnd() - 0.5) * 10]);
    const [low1, high1, low2, high2] = [apexAt(-15 + 14 * rnd()), apexAt(0), apexAt(-15 + 14 * rnd()), apexAt(0)];
    high1[2] = low1[2] + 12 + 25 * rnd();
    high2[2] = low2[2] + 12 + 25 * rnd();
    for (const p of [...rim, low1, high1, low2, high2]) p.forEach((x, d) => (p[d] = Math.fround(x)));
    const body = (low: Vec3, high: Vec3): Vec3[][] => [
      ...rim.map((p, k) => [rim[(k + 1) % n], p, low]),
      ...rim.map((p, k) => [p, rim[(k + 1) % n], high]),
    ];
    return [body(low1, high1), body(low2, high2)];
  });
}

/** STL en texto de los triángulos, en bytes. */
export function stlOf(tris: Vec3[][]): ArrayBuffer {
  const facets = tris.map((t) => `facet normal 0 0 0\nouter loop\n${t.map((p) => `vertex ${p.join(' ')}`).join('\n')}\nendloop\nendfacet`);
  return new TextEncoder().encode(`solid cubos\n${facets.join('\n')}\nendsolid cubos`).buffer as ArrayBuffer;
}
