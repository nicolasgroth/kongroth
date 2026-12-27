/**
 * @file src/engine/__tests__/pinchedShells.test.ts
 * @description Cuerpos que comparten vértices (`../io/pinchedShells.ts`): la cuenta que habilita «Separar cuerpos» es la
 * de las piezas que entrega el motor, y cada pieza sale cerrada y con su volumen, en cualquier orden de los triángulos y
 * aunque haya otro cuerpo suelto o un hueco. Una pieza que se toca a sí misma, un hueco que toca la pared y una lámina sin
 * espesor siguen siendo un solo cuerpo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { MeshData, Vec3 } from '../../types/kura';
import { computeMeshStats, separateBodies, splitDisconnectedParts } from '../index';
import { countMeshBodies, countMeshShells } from '../io/meshBodies';
import { pinchedShells } from '../io/pinchedShells';
import { boxTriangles, cubesAt, insideOut, rimPairs, shuffled, weldedMesh, type Box } from '../measure/__tests__/sharedCubesFixtures';
import { signedVolumeMm3 } from '../meshOrientation';
import { makeObject } from './geometryTestUtils';

const cubes = (...at: Vec3[]): Vec3[][] => boxTriangles(cubesAt(at));

/** Separa la malla: cada pieza sale cerrada y entre todas suman el volumen. Devuelve los volúmenes, de menor a mayor. */
async function pieces(mesh: MeshData): Promise<number[]> {
  const parts = await splitDisconnectedParts({ ...makeObject('o', mesh), stats: computeMeshStats(mesh) });
  const volumes = parts.map((p) => signedVolumeMm3(p.mesh));
  for (const p of parts) expect(computeMeshStats(p.mesh).isManifold).toBe(true);
  expect(volumes.reduce((a, b) => a + b, 0) / signedVolumeMm3(mesh)).toBeCloseTo(1, 4);
  return volumes.map(Math.round).sort((a, b) => a - b);
}

describe('dos cuerpos que comparten vértices', () => {
  const HALF: Box[] = [[[0, 0, 0], [40, 20, 20]], [[20, 0, 0], [20, 20, 20]]];
  it.each([
    ['un vértice', cubes([0, 0, 0], [40, 40, 40]), [64_000, 64_000]],
    ['una arista', cubes([0, 0, 0], [40, 40, 0]), [64_000, 64_000]],
    ['una arista, con los triángulos mezclados', shuffled(cubes([0, 0, 0], [40, 40, 0]), 3), [64_000, 64_000]],
    ['varias aristas: uno es la mitad del otro, mezclados', shuffled(boxTriangles(HALF), 4), [8_000, 16_000]],
    ['dos aristas y sus caras a medias, mezclados', shuffled(boxTriangles([[[0, 0, 0], [40, 40, 40]], [[40, 0, 0], [40, 40, 20]]]), 2), [32_000, 64_000]],
  ])('%s: son dos, como los separa el motor', async (_name, tris, volumes) => {
    const mesh = weldedMesh(tris);
    expect(countMeshShells(mesh)).toBe(1);
    expect(countMeshBodies(mesh)).toBe(2);
    expect(await pieces(mesh)).toEqual(volumes);
  });

  it.each([
    ['', [], [], [32_000, 64_000]],
    [', y un tercer cuerpo suelto', boxTriangles([[[200, 0, 0], [10, 10, 10]]]), [], [1_000, 32_000, 64_000]],
    [', y un hueco en uno', [], insideOut(boxTriangles([[[5, 5, 5], [10, 10, 10]]])), [32_000, 63_000]],
  ])('una arista en común%s: en 40 órdenes de los triángulos, las mismas piezas', async (_name, loose, cavity, volumes) => {
    const pair = boxTriangles([[[0, 0, 0], [40, 40, 40]], [[40, 0, 0], [40, 40, 20]]]);
    for (let seed = 1; seed <= 40; seed++) {
      const mesh = weldedMesh(shuffled([...pair, ...loose, ...cavity], seed));
      expect(await pieces(mesh), `orden ${seed}`).toEqual(volumes);
      expect(countMeshBodies(mesh), `orden ${seed}`).toBe(volumes.length);
    }
  });

  it('cada pieza conserva los colores de sus caras', async () => {
    const tris = shuffled(cubes([0, 0, 0], [40, 40, 0]), 3);
    const mesh = { ...weldedMesh(tris), faceColors: tris.map((t) => (t.reduce((s, p) => s + p[0] + p[1], 0) > 3 * 80 ? '#ff0000' : '#00ff00')) };
    const parts = await splitDisconnectedParts({ ...makeObject('o', mesh), stats: computeMeshStats(mesh) });
    expect(parts.map((p) => [...new Set(p.mesh.faceColors)].join()).sort()).toEqual(['#00ff00', '#ff0000']);
  });

  it('todo un contorno en común: siempre dos, que suman el original', async () => {
    for (const [a, b] of rimPairs(60)) {
      const mesh = weldedMesh([...a, ...b]);
      expect(countMeshBodies(mesh)).toBe(2);
      expect(await pieces(mesh)).toHaveLength(2);
    }
  });

  it('cajas al azar unidas por vértices: la cuenta es la de las piezas, que suman el original', async () => {
    let seed = 5, several = 0;
    const rnd = (n: number): number => (seed = (seed * 16807) % 2147483647) % n;
    const box = (): Box => {
      const at: Vec3 = [rnd(5), rnd(5), rnd(5)];
      return [at.map((x) => 5 * x) as Vec3, at.map((x) => 5 * (1 + rnd(Math.min(3, 6 - x)))) as Vec3];
    };
    for (let c = 0; c < 1500; c++) {
      const tris = boxTriangles([box(), box()]);
      const mesh = weldedMesh(c % 2 ? shuffled(tris, c) : tris);
      if (countMeshShells(mesh) !== 1) continue;
      const split = await pieces(mesh);
      expect(countMeshBodies(mesh), JSON.stringify(tris)).toBe(split.length);
      if (split.length > 1) several++;
    }
    expect(several).toBeGreaterThan(50);
  });
});

describe('un solo cuerpo', () => {
  /** Anillo de cubos en el que el primero y el último se tocan en una arista. */
  const ring = cubes([0, 0, 0], [40, 0, 0], [80, 0, 0], [80, 40, 0], [80, 80, 0], [40, 80, 0], [0, 80, 0], [-40, 80, 0], [-40, 40, 0]);
  it.each([
    ['dos cubos con una cara entera en común', cubes([0, 0, 0], [40, 0, 0])],
    ['una pieza que se toca a sí misma en una arista', ring],
    ['una lámina de 0,0001 mm pegada en una arista', [...cubes([0, 0, 0]), ...boxTriangles([[[40, 40, 0], [5, 1e-4, 40]]])]],
    ['un hueco que toca una esquina por dentro', [...cubes([0, 0, 0]), ...insideOut(boxTriangles([[[0, 0, 0], [10, 10, 10]]]))]],
  ])('%s', (_name, tris) => {
    expect(countMeshBodies(weldedMesh(tris))).toBe(1);
  });

  it('una lámina pegada a un cuerpo no cuenta, y no une dos cuerpos ni los oculta', () => {
    const mesh = weldedMesh([...cubes([0, 0, 0]), ...boxTriangles([[[40, 40, 0], [5, 1e-4, 40]], [[90, 0, 0], [10, 10, 10]]])]);
    expect(countMeshBodies(mesh)).toBe(2);
    const between = weldedMesh([...cubes([0, 0, 0], [45, 40, 0]), ...boxTriangles([[[40, 40, 0], [5, 1e-4, 40]]])]);
    expect(countMeshBodies(between)).toBe(2);
  });

  it('una malla abierta que comparte un vértice con otra: no se reparte', () => {
    const mesh = weldedMesh(cubes([0, 0, 0], [40, 40, 40]).slice(1));
    expect(pinchedShells(mesh)).toBeNull();
    expect(countMeshBodies(mesh)).toBe(1);
  });
});

describe('las piezas se comprueban contra el original', () => {
  it('dos caras de un contorno común repartidas al revés: no suman, y se informa', async () => {
    const [a, b] = rimPairs(14)[13];
    const { parts, decided } = await separateBodies(makeObject('o', weldedMesh(shuffled([...a, ...b], 13))));
    expect(parts).toHaveLength(2);
    expect(decided).toBe(false);
  });

  it('la única forma de sumar deja dos cuerpos en una pieza: se entrega esa, y se informa', async () => {
    // Celdas de 3 mm: 270 mm³ en un cuerpo que se toca a sí mismo y una suelta de 27, unidas por aristas.
    const cells: Vec3[] = [[0, 0, 2], [0, 1, 1], [0, 2, 0], [0, 2, 1], [1, 0, 1], [1, 2, 0], [1, 2, 1], [2, 0, 0], [2, 0, 1], [2, 1, 0], [2, 2, 0]];
    const outside = cells.flatMap((c) => {
      const faces = boxTriangles([[c.map((x) => 3 * x) as Vec3, [3, 3, 3]]]);
      return faces.map((t) => ({ t, side: [0, 1, 2].findIndex((d) => t.every((p) => p[d] === t[0][d])) }))
        .map((f) => ({ ...f, up: f.t[0][f.side] > 3 * c[f.side] }))
        .filter(({ side, up }) => !cells.some((o) => o.every((x, d) => x === c[d] + (d === side ? (up ? 1 : -1) : 0))));
    });
    // Las caras vienen agrupadas por dirección: +X, −X, +Y, −Y, +Z, −Z en cada uno de los órdenes.
    const orders = [[0, 1, 2, 3, 4, 5], [5, 4, 3, 2, 1, 0], [2, 3, 0, 1, 4, 5], [4, 5, 2, 3, 0, 1], [1, 0, 3, 2, 5, 4], [0, 2, 4, 1, 3, 5]];
    const results = new Set<string>();
    for (const order of orders) {
      const mesh = weldedMesh(order.flatMap((k) => outside.filter((f) => 2 * f.side + (f.up ? 0 : 1) === k).map((f) => f.t)));
      expect(countMeshBodies(mesh)).toBe(2);
      const { parts, decided } = await separateBodies({ ...makeObject('o', mesh), stats: computeMeshStats(mesh) });
      const volumes = parts.map((p) => signedVolumeMm3(p.mesh).toFixed(0)).sort().join(' ');
      // Solo se da por decidido el resultado correcto.
      expect(decided, volumes).toBe(volumes === '27 270');
      results.add(volumes);
    }
    expect(results).toContain('297');
  });

  it('lejos del origen, girado y muy escalado, el redondeo no se toma por material perdido', async () => {
    const mesh = weldedMesh(shuffled(cubes([0, 0, 0], [40, 40, 0]), 3));
    for (const s of [0.03, 1, 50]) {
      const obj = { ...makeObject('o', mesh), position: [290, 80, -270] as Vec3, rotation: [0.4, 1.1, 2.3] as Vec3, scale: [s, 2 * s, s] as Vec3 };
      expect((await separateBodies(obj)).decided).toBe(true);
    }
  });
});
