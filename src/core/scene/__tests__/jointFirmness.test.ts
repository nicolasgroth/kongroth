/**
 * @file src/core/scene/__tests__/jointFirmness.test.ts
 * @description Hechos de la firmeza de una unión (`firmnessFacts`): cada uno va una sola vez para todo el que los
 * muestre (resumen previo, notas de las piezas ya divididas) y sin perder los que son distintos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { SplitJointRecordStrength } from '../../../types/kura';
import { firmnessFacts } from '../jointFirmness';

const glue = (widths: number[]): SplitJointRecordStrength => ({
  level: 'glue', reasons: ['no-connector'], count: 0, sizeMm: 0, depthMm: 0, areaRatio: 0, islands: widths.length, islandsCovered: 0,
  shrunk: [], discarded: widths.map((measuredMm, island) => ({ island, reason: 'section-narrow', measuredMm })),
});
const widthsOf = (widths: number[], widthMm?: number) =>
  firmnessFacts({ strength: glue(widths), widthMm }).filter((f) => f.key === 'sectionNarrow').map((f) => f.params.width);

describe('firmnessFacts', () => {
  it('dos partes del mismo ancho: un solo hecho, también con el ancho de la sección', () => {
    expect(widthsOf([2.2, 2.2])).toEqual([2.2]);
    expect(widthsOf([2.2, 2.2], 5)).toEqual([2.2]);
  });

  it('anchos que se muestran iguales (redondeados a 0,1 mm) también son el mismo hecho', () => {
    expect(widthsOf([2.21, 2.19, 2.2])).toEqual([2.2]);
  });

  it('anchos distintos: un hecho por ancho, en el orden de las partes', () => {
    expect(widthsOf([3.1, 2.2, 3.1])).toEqual([3.1, 2.2]);
  });

  it('hechos de clase distinta con los mismos números se conservan', () => {
    const shrunk: SplitJointRecordStrength['shrunk'] = [{ reason: 'section-width', fromMm: 2, toMm: 1 }, { reason: 'count', fromMm: 4, toMm: 2 }];
    const facts = firmnessFacts({ strength: { ...glue([]), level: 'fair', reasons: [], shrunk } });
    expect(facts).toEqual([{ key: 'shrunkSize', params: { from: 4, to: 2 } }, { key: 'shrunkCount', params: { from: 4, to: 2 } }]);
  });
});
