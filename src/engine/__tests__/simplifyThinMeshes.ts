/**
 * @file src/engine/__tests__/simplifyThinMeshes.ts
 * @description Mallas con partes finísimas para las pruebas de la desviación de Simplificar: dos cubos unidos por un hilo
 * (al quitarlo, la superficie se aparta la mitad de su largo), una placa de 0,1 mm con un ala, un cubo con una aguja y una
 * ventana tapada por una membrana (al quitarla, el punto más lejano queda en el interior de una cara).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { MeshData } from '../../types/kura';
import { initManifoldEngine, manifoldToMeshData } from '../manifoldKernel';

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

/** Placa de 12 × 12 × 4 mm con una ventana de siete lados (radio 1,5 mm) tapada por una membrana de `thickness` mm. */
export async function membraneWindow(thickness: number): Promise<MeshData> {
  const wasm = await initManifoldEngine();
  const outline = Array.from({ length: 7 }, (_, i): [number, number] => [1.5 * Math.cos((2 * Math.PI * i) / 7), 1.5 * Math.sin((2 * Math.PI * i) / 7)]);
  const window = new wasm.CrossSection([outline]);
  const wider = window.offset(0.2, 'Miter');
  const plate = wasm.Manifold.cube([12, 12, 4], true);
  const hole = window.extrude(6).translate([-1, -1, -3]);
  const membrane = wider.extrude(thickness).translate([-1, -1, 0.3]);
  const open = plate.subtract(hole);
  for (const used of [window, wider, plate, hole]) used.delete();
  return meshOf(open, membrane);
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
