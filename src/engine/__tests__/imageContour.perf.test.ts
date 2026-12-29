/**
 * @file src/engine/__tests__/imageContour.perf.test.ts
 * @description Tiempo de la silueta desde una imagen: menos de 0,1 s con la que manda el panel (140 puntos) y menos de 0,5 s con
 * una de 2.048 puntos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { expect, it } from 'vitest';
import { generateSilhouetteOrCutterFromImage } from '../generators';

/** Rejilla de discos con su agujero, de borde suavizado, sobre transparente o sobre blanco. */
function discs(size: number, opaque: boolean): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(size * size * 4);
  const pitch = size / 7;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.abs(Math.hypot((x % pitch) - pitch / 2, (y % pitch) - pitch / 2) - pitch * 0.25) - pitch * 0.12;
      const v = Math.round(Math.max(0, Math.min(1, 0.5 - d)) * 255);
      rgba.set(opaque ? [255 - v, 255 - v, 255 - v, 255] : [0, 0, 0, v], (y * size + x) * 4);
    }
  }
  return rgba;
}

it.each([[140, 100], [2048, 500]])('silueta de una imagen de %i puntos en menos de %i ms', async (size, limitMs) => {
  for (const opaque of [false, true]) {
    const run = () => generateSilhouetteOrCutterFromImage({
      name: 'discos', rgba, pixelWidth: size, pixelHeight: size, widthMm: 70, depthMm: 70, baseThicknessMm: 2, reliefHeightMm: 10,
      invert: false, smoothing: 0, shapeMode: 'silhouette', threshold: 128,
    });
    const rgba = discs(size, opaque);
    await run();
    const start = performance.now();
    await run();
    const ms = performance.now() - start;
    console.log(`${size} puntos, ${opaque ? 'blanco' : 'transparente'}: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(limitMs);
  }
});
