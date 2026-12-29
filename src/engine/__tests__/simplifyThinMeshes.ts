/**
 * @file src/engine/__tests__/simplifyThinMeshes.ts
 * @description Mallas con partes finísimas para las pruebas de la desviación de Simplificar: dos cubos unidos por un hilo
 * (al quitarlo, la superficie se aparta la mitad de su largo), una placa de 0,1 mm con un ala, un cubo con una aguja, una
 * placa con ventanas tapadas por membranas (al quitarlas, el punto más lejano queda en el interior de una cara), un
 * bloque con una ranura cruzada por un hilo y una bandeja grande con un agujero chico en el fondo.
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

/**
 * Bloque de 20 × 10 × 5 mm con una ranura de 1,5 mm cruzada por un hilo de 0,001 mm. Quitar el hilo deja quietos todos los
 * vértices y mueve la superficie 0,75 mm a mitad de las caras del hilo: fijar solo los vértices que se alejan no sirve.
 */
export async function bridgedSlot(): Promise<MeshData> {
  const { Manifold } = await initManifoldEngine();
  const made = [Manifold.cube([20, 10, 5]), Manifold.cube([1.5, 6, 6]), Manifold.cube([1.7, 0.001, 0.001])];
  const keep = (solid: Manifold) => { made.push(solid); return solid; };
  const slotted = keep(keep(made[0].refine(4)).subtract(keep(made[1].translate([5, 2, 1]))));
  try {
    return manifoldToMeshData(keep(slotted.add(keep(made[2].translate([4.9, 5, 4])))));
  } finally {
    for (const solid of made) solid.delete();
  }
}

/** Bandeja de 300 × 300 × 20 mm con fondo de 0,2 mm y un agujero de radio `r` en el fondo. */
export const tray = (r: number) => ({ Manifold }: ManifoldToplevel): Manifold => Manifold.cube([300, 300, 20], true).translate([0, 0, 10])
  .subtract(Manifold.cube([296, 296, 20], true).translate([0, 0, 10.2]))
  .subtract(Manifold.cylinder(5, r, r, 24, true).translate([40, 30, 0]));

/** La malla de `tray` (para el recorrido en navegador). */
export async function pinholeTray(r: number): Promise<MeshData> {
  return meshOf(tray(r)(await initManifoldEngine()));
}
