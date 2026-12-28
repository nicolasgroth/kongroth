/**
 * @file src/engine/__tests__/simplifyThinMeshes.ts
 * @description Mallas con partes finísimas para las pruebas de la desviación de Simplificar: dos cubos unidos por un hilo
 * (al quitarlo, la superficie se aparta la mitad de su largo), una placa de 0,1 mm con un ala, un cubo con una aguja y una
 * placa con ventanas tapadas por membranas y una bandeja con agujeros chicos en su fondo de 0,2 mm (al quitar las membranas
 * o tapar los agujeros, el punto más lejano queda en el interior de una cara).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { MeshData } from '../../types/kura';
import { initManifoldEngine, manifoldToMeshData } from '../manifoldKernel';
import { seededRandom } from './simplifyReference';

type V3 = [number, number, number];

const block = (wasm: ManifoldToplevel, at: V3, size: V3): Manifold => wasm.Manifold.cube(size).translate(at);

/** Une los sólidos, devuelve la malla y libera todo. */
function meshOf(first: Manifold, ...rest: Manifold[]): MeshData {
  let solid = first;
  for (const next of rest) {
    const sum = solid.add(next);
    solid.delete();
    next.delete();
    solid = sum;
  }
  try {
    return manifoldToMeshData(solid);
  } finally {
    solid.delete();
  }
}

/** Dos cubos de 10 mm separados `gap` mm y unidos por un hilo de `width` × `width` mm. */
export async function threadedCubes(gap: number, width: number): Promise<MeshData> {
  const wasm = await initManifoldEngine();
  return meshOf(
    block(wasm, [0, 0, 0], [10, 10, 10]),
    block(wasm, [10 + gap, 0, 0], [10, 10, 10]),
    block(wasm, [9.9, 5 - width / 2, 5 - width / 2], [gap + 0.2, width, width]),
  );
}

/**
 * Placa de 200 × 200 × 4 mm con 12 ventanas de tamaño y forma al azar (`seed`), cada una tapada por una membrana de
 * 0,0005 mm: al quitarlas, los puntos más lejanos quedan en el interior de caras repartidas por toda la placa.
 */
export async function coveredWindows(seed: number): Promise<MeshData> {
  const wasm = await initManifoldEngine();
  const random = seededRandom(seed);
  // Los pasos intermedios se liberan al final: si no están vivos, Manifold junta las operaciones y triangula de otra forma.
  const made: Manifold[] = [];
  const keep = (solid: Manifold) => { made.push(solid); return solid; };
  const membranes: Manifold[] = [];
  let plate = keep(wasm.Manifold.cube([200, 200, 4], true));
  for (let i = 0; i < 12; i++) {
    const x = -80 + (i % 4) * 50, y = -70 + Math.floor(i / 4) * 60;
    const sides = 3 + Math.floor(random() * 6), radius = 1 + random() * 4, stretch = 0.4 + random() * 3, turn = random() * 360;
    const prism = (height: number, r: number, z: number) =>
      keep(wasm.Manifold.cylinder(height, r, r, sides, true).scale([stretch, 1, 1]).rotate([0, 0, turn]).translate([x, y, z]));
    plate = keep(plate.subtract(prism(6, radius, 0)));
    membranes.push(prism(0.0005, radius + 0.2, 0.3));
  }
  for (const membrane of membranes) plate = keep(plate.add(membrane));
  try {
    return manifoldToMeshData(plate);
  } finally {
    for (const solid of made) solid.delete();
  }
}

/** Un agujero de la bandeja: su centro y su mayor radio. */
export interface DrilledHole { x: number; y: number; radius: number }

/**
 * Bandeja de `size` × `size` × 20 mm, con pared de 5 mm y fondo de 0,2 mm, con `count` agujeros de `sides` lados y 0,35 a
 * 0,55 mm de radio al azar (`seed`). `taper`: radio abajo dividido por el de arriba.
 */
export async function drilledTray(o: { seed: number; size: number; sides: number; count?: number; taper?: number }): Promise<{ mesh: MeshData; holes: DrilledHole[] }> {
  const wasm = await initManifoldEngine();
  const random = seededRandom(o.seed);
  const made: Manifold[] = [];
  const keep = (solid: Manifold) => { made.push(solid); return solid; };
  const holes: DrilledHole[] = [];
  const inside = keep(keep(wasm.Manifold.cube([o.size - 10, o.size - 10, 20], true)).translate([0, 0, 0.2]));
  let tray = keep(keep(wasm.Manifold.cube([o.size, o.size, 20], true)).subtract(inside));
  for (let i = 0; i < (o.count ?? 1); i++) {
    const x = (random() - 0.5) * (o.size - 30), y = (random() - 0.5) * (o.size - 30), radius = 0.35 + 0.2 * random();
    holes.push({ x, y, radius });
    // El fondo va de −10 a −9,8: el prisma lo cruza justo, para que la inclinación caiga toda en él.
    const prism = keep(wasm.Manifold.cylinder(0.2002, radius * (o.taper ?? 1), radius, o.sides));
    tray = keep(tray.subtract(keep(prism.rotate([0, 0, random() * 90]).translate([x, y, -10.0001]))));
  }
  try {
    return { mesh: manifoldToMeshData(tray), holes };
  } finally {
    for (const solid of made) solid.delete();
  }
}

/** Placa de 20 × 20 × 0,1 mm con un ala de 1 mm de alto en un borde. */
export async function thinPlate(): Promise<MeshData> {
  const wasm = await initManifoldEngine();
  return meshOf(block(wasm, [0, 0, 0], [20, 20, 0.1]), block(wasm, [19.9, 0, 0], [0.1, 20, 1]));
}

/** Cubo de 10 mm con una aguja de 0,3 mm de alto en la tapa. */
export async function needleCube(): Promise<MeshData> {
  const wasm = await initManifoldEngine();
  return meshOf(block(wasm, [0, 0, 0], [10, 10, 10]), wasm.Manifold.cylinder(0.3, 0.02, 0.005, 6).translate([5, 5, 9.99]));
}
