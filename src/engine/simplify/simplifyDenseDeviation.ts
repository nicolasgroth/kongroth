/**
 * @file src/engine/simplify/simplifyDenseDeviation.ts
 * @description Desviación densa entre la original y el resultado de Simplificar, para verificar el candidato elegido:
 * en ambos sentidos, TODOS los vértices y centroides de cada malla más puntos de superficie repartidos por área (cantidad
 * proporcional a los triángulos, entre `surfaceMin` y `surfaceMax` por malla, con una secuencia determinista) y las
 * aristas completas y el centro de los agujeros tapados (`SurfaceSweep`): un hilo finísimo no tiene área y su punto más
 * lejano está a mitad de arista. La
 * medición muestreada de la búsqueda (25 mil vértices y centroides) subestimaba: frieren a 0,1 mm daba 0,080 y a
 * 200 mil muestras 0,119. `denseExceeds` decide «¿pasa del límite?» con los mismos puntos y las mismas aristas: es lo
 * que usa la búsqueda «Por tolerancia», que al final comprueba su resultado con `denseDeviation`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { MeshBVH } from 'three-mesh-bvh';
import type { MeshData } from '../../types/kura';
import { SurfaceSweep } from './simplifySurfaceSweep';

/**
 * Verificación densa:
 * - `perTriangle` 2, `surfaceMin` 50 000, `surfaceMax` 200 000 puntos de superficie por malla (además de sus vértices);
 * - `startRel` 1/8: «Por tolerancia» parte del nivel de error de tolerancia/8 (lado seguro: la desviación medida
 *   queda 2–4× sobre el error de meshoptimizer) y sube desde ahí.
 */
export const SIMPLIFY_DENSE = { perTriangle: 2, surfaceMin: 50_000, surfaceMax: 200_000, startRel: 1 / 8 } as const;

/** Diferencia que no cuenta al recorrer aristas: 0,1 µm (en mm; con escala, dividida por ella). */
export const DENSE_NEGLIGIBLE_MM = 1e-4;

export interface DenseDeviation {
  /** Mayor distancia hallada (unidades de las mallas). */
  maxMm: number;
  /** Puntos medidos, o en una cara que un solo triángulo ya cubre, en total (ambos sentidos). */
  samples: number;
}

/**
 * ¿La desviación densa entre `a` y `b` pasa de `limit`? Mismos puntos y aristas que `denseDeviation`, pero termina en el
 * primero que lo pasa. Si una arista roza el límite (`unsure`), decide la medida. Solo `denseDeviation` busca el punto más
 * lejano alrededor del centro de cada hueco y puede dar algo más: por eso «Por tolerancia» y la versión segura comprueban con
 * ella lo que van a entregar.
 */
export function denseExceeds(a: MeshData, aBvh: MeshBVH, b: MeshData, bBvh: MeshBVH, limit: number, negligible = DENSE_NEGLIGIBLE_MM): boolean {
  const ba = new SurfaceSweep(b, aBvh, limit, false);
  if (ba.points(denseSurfaceSamples(b.indices.length / 3))) return true;
  const ab = new SurfaceSweep(a, bBvh, limit, false);
  if (ab.points(denseSurfaceSamples(a.indices.length / 3))) return true;
  if (ba.voids(ab) || ab.voids(ba)) return true;
  const answer = ba.edges();
  if (answer === 'over') return true;
  const other = ab.edges();
  if (other === 'over') return true;
  return (answer === 'unsure' || other === 'unsure') && denseDeviation(a, aBvh, b, bBvh, negligible).maxMm > limit;
}

/** Puntos de superficie por malla según su cantidad de triángulos. */
export function denseSurfaceSamples(triangles: number): number {
  const D = SIMPLIFY_DENSE;
  return Math.min(D.surfaceMax, Math.max(D.surfaceMin, Math.round(D.perTriangle * triangles)));
}

/**
 * Desviación densa en ambos sentidos entre `a` (con su BVH) y `b` (con el suyo). `negligible`: diferencias bajo esto no
 * se buscan en las aristas (ruido de coma flotante en caras coplanares).
 */
export function denseDeviation(a: MeshData, aBvh: MeshBVH, b: MeshData, bBvh: MeshBVH, negligible = DENSE_NEGLIGIBLE_MM): DenseDeviation {
  const ab = new SurfaceSweep(a, bBvh, negligible, true);
  ab.points(denseSurfaceSamples(a.indices.length / 3));
  const ba = new SurfaceSweep(b, aBvh, negligible, true, ab.worst);
  ba.points(denseSurfaceSamples(b.indices.length / 3));
  ab.voids(ba);
  ba.voids(ab);
  ab.edges(ba.worst);
  ba.edges(ab.worst);
  return { maxMm: Math.max(ab.worst, ba.worst), samples: ab.samples + ba.samples };
}
