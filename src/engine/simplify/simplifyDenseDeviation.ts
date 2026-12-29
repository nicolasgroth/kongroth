/**
 * @file src/engine/simplify/simplifyDenseDeviation.ts
 * @description Desviación densa entre la original y el resultado de Simplificar, en los dos sentidos: la que se informa y la
 * que decide. No es una muestra: es un tope garantizado (`SurfaceCover`) que la desviación real no supera y que queda a lo
 * más 1 % sobre ella, salvo que se alcance el máximo de consultas (entonces puede sobrar más, nunca faltar). `denseExceeds`
 * responde «¿pasa del límite?» con el mismo recorrido y corta en el primer punto que se pasa: es lo que usa la búsqueda.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { Box3 } from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { MeshData } from '../../types/kura';
import { CoverLimit, SURFACE_COVER, SurfaceCover } from './simplifySurfaceCover';

/**
 * `startRel` 1/8: «Por tolerancia» parte del nivel de error de tolerancia/8 (lado seguro: la desviación medida queda 2–4×
 * sobre el error de meshoptimizer) y sube desde ahí.
 */
export const SIMPLIFY_DENSE = { startRel: 1 / 8 } as const;

/** Distancia que no se distingue de cero al medir: 0,1 µm (en mm; con escala, dividida por ella). */
export const DENSE_NEGLIGIBLE_MM = 1e-4;

export interface DenseDeviation {
  /** Tope de la distancia entre las dos superficies (unidades de las mallas). */
  maxMm: number;
  /** Puntos medidos en total (ambos sentidos). */
  samples: number;
}

/** Mayor coordenada de una malla, en valor absoluto. */
export function extentOf(bvh: MeshBVH): number {
  const { min, max } = bvh.getBoundingBox(new Box3());
  return Math.max(...min.toArray().map(Math.abs), ...max.toArray().map(Math.abs));
}

/**
 * La cifra `mm` que informó `denseDeviation`, frente a un tope. Si lo pasa, pero la real podría caber (la cifra puede sobrar
 * `gapRel`), decide `fits`: así un resultado que cabe no se rechaza por lo que sobra. Devuelve el tope si cabe; si no, `mm`.
 */
export function fitToLimit(mm: number, limit: number, fits: () => boolean): number {
  return mm > limit && mm <= limit * (1 + SURFACE_COVER.gapRel) && fits() ? limit : mm;
}

/**
 * ¿La desviación densa entre `a` y `b` pasa de `limit`? Lo que no se puede asegurar dentro del límite cuenta como que pasa.
 * `aBvh` y `bBvh` son los de `bvhOf(a)` y `bvhOf(b)`, no sobre copias (ver `SurfaceCover.reversed`).
 */
export function denseExceeds(a: MeshData, aBvh: MeshBVH, b: MeshData, bBvh: MeshBVH, limit: number): boolean {
  const fixed = CoverLimit.fixed(limit, extentOf(aBvh));
  const ba = new SurfaceCover(b, aBvh, fixed);
  if (!ba.points()) return true;
  const ab = ba.reversed(bBvh);
  return !(ab.points() && ba.pieces() && ab.pieces());
}

/**
 * Desviación densa en ambos sentidos entre `a` y `b`, con sus BVH (`bvhOf`, no sobre copias). `negligible`: distancia bajo la que no se
 * afina (ruido de coma flotante en caras coplanares).
 */
export function denseDeviation(a: MeshData, aBvh: MeshBVH, b: MeshData, bBvh: MeshBVH, negligible = DENSE_NEGLIGIBLE_MM): DenseDeviation {
  const limit = CoverLimit.measuring(negligible);
  const ab = new SurfaceCover(a, bBvh, limit), covers = [ab, ab.reversed(aBvh)];
  // Primero los puntos de los dos sentidos: con el límite ya alto se parten menos caras.
  for (const cover of covers) cover.points();
  for (const cover of covers) cover.pieces();
  return { maxMm: Math.max(limit.farthest, limit.assured), samples: limit.queries };
}
