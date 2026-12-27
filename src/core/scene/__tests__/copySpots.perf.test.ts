/**
 * @file src/core/scene/__tests__/copySpots.perf.test.ts
 * @description Tiempo de ubicar en la cama 500 copias de 10 piezas distintas (el máximo de un Patrón), la mayoría de las
 * cuales no cabe: corre en el hilo principal, así que debe quedar bajo 1,5 s.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { FootprintXZ } from '../../../engine/io/importPlacement';
import { settleCopies, type CopyToSettle } from '../copySpots';
import { solidAt } from './copyFixtures';

describe('copySpots (perf)', () => {
  it('500 copias de 10 medidas distintas en menos de 1,5 s', () => {
    const items: CopyToSettle[] = Array.from({ length: 500 }, (_, i) => {
      const copy = solidAt(`c${i}`, 7 + (i % 10) * 1.5, [(i % 10) * 23 - 110, (i % 10) * 7 - 30]);
      return { copy, cell: Math.floor(i / 10), pose: { position: copy.position, rotation: copy.rotation } };
    });
    const t0 = performance.now();
    const poses = settleCopies([], items, () => ({ bed: { width: 256, depth: 256 }, unlimited: false }));
    const ms = performance.now() - t0;
    console.info(`[perf] ubicar 500 copias: ${ms.toFixed(0)} ms`);
    const boxes = items.map(({ copy }, i): FootprintXZ => {
      const [x, , z] = poses.get(copy.id)!.position, half = (7 + (i % 10) * 1.5) / 2;
      return { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half };
    });
    const clash = boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.minX < b.maxX - 1e-3 && b.minX < a.maxX - 1e-3 && a.minZ < b.maxZ - 1e-3 && b.minZ < a.maxZ - 1e-3));
    expect(clash).toBe(false);
    expect(ms).toBeLessThan(1500);
  });
});
