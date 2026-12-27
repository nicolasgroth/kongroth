/**
 * @file src/engine/measure/volumeNoise.ts
 * @description Desde qué volumen cuenta una diferencia en el volumen real; bajo eso es ruido numérico o una migaja.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { SPLIT_OVERLAP_EPS_MM3 } from '../split/splitOverlaps';

/** Volumen bajo el que una parte es ruido (como `MIN_BODY_MM3` de Dividir). */
export const MIN_PART_MM3 = 1e-6;

/** Parte del volumen del modelo bajo la que una diferencia es ruido. */
export const NOISE_VOLUME_FRACTION = 1e-5;

/**
 * Diferencia mínima (mm³) para que cuente un cruce, en esta medición y en `PARTS_OVERLAP`, o un hueco que se sale: el
 * umbral de Dividir o 1e-5 de la suma, lo mayor. Bajo eso son partes que solo se tocan (caras enfrentadas con ruido
 * numérico, como en modelos importados) y sale la suma de siempre. No cambia Dividir, que sigue con
 * `SPLIT_OVERLAP_EPS_MM3`.
 */
export function crossingThresholdMm3(sumMm3: number): number {
  return Math.max(SPLIT_OVERLAP_EPS_MM3, NOISE_VOLUME_FRACTION * Math.abs(sumMm3));
}

/** Volumen desde el que la parte de la suma es mayor que el umbral de Dividir, y el de un cruce es relativo. */
export const VOLUME_WITH_RELATIVE_NOISE_MM3 = SPLIT_OVERLAP_EPS_MM3 / NOISE_VOLUME_FRACTION;
