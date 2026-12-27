/**
 * @file src/core/scene/footprints.ts
 * @description Cuentas con huellas en planta (rectángulos XZ) que comparten quienes ubican piezas en una cama: si dos se
 * pisan, si una cabe en la cama, correrla y la que envuelve a varias.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { FootprintXZ } from '../../engine/io/importPlacement';
import { EDGE_MM } from './bedFootprint';

const EPS = 1e-6;
export const overlapXZ = (a: FootprintXZ, b: FootprintXZ): boolean =>
  a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minZ < b.maxZ - EPS && a.maxZ > b.minZ + EPS;

export const shiftedXZ = (b: FootprintXZ, [dx, dz]: readonly [number, number]): FootprintXZ =>
  ({ minX: b.minX + dx, maxX: b.maxX + dx, minZ: b.minZ + dz, maxZ: b.maxZ + dz });

export const unionXZ = (boxes: readonly FootprintXZ[]): FootprintXZ => ({
  minX: Math.min(...boxes.map((b) => b.minX)), maxX: Math.max(...boxes.map((b) => b.maxX)),
  minZ: Math.min(...boxes.map((b) => b.minZ)), maxZ: Math.max(...boxes.map((b) => b.maxZ)),
});

/** Rectángulo que ocupa una cama centrada en `origin` (o en [0, 0]). */
export const bedRect = ({ width, depth, origin: [x, z] = [0, 0] }: { width: number; depth: number; origin?: readonly [number, number] }): FootprintXZ =>
  ({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 });

/** true si la huella cabe donde está dentro de la cama (centrada en `origin`, o en [0, 0]). */
export function insideBed(b: FootprintXZ, bed: { width: number; depth: number; origin?: readonly [number, number] }): boolean {
  const area = bedRect(bed);
  return b.minX >= area.minX - EDGE_MM && b.maxX <= area.maxX + EDGE_MM && b.minZ >= area.minZ - EDGE_MM && b.maxZ <= area.maxZ + EDGE_MM;
}
