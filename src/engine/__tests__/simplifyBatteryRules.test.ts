/**
 * @file src/engine/__tests__/simplifyBatteryRules.test.ts
 * @description La comparación de Simplificar contra `main` (`simplifyBattery`) se prueba con casos conocidos: clasifica cada
 * diferencia en una de las tres reglas del diseño o la deja sin explicar, marca los criterios que se incumplen, y sus dos
 * medidores de referencia ven el agujero de 0,35 mm tapado en una bandeja de 300 mm, el caso que no veía el anterior.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { ACCEPTED_DIFFERENCES, isAccepted } from './simplifyBattery/acceptedDifferences';
import { meshFrom } from './simplifyBattery/pieces';
import { referenceBound } from './simplifyBattery/referenceBound';
import { breaches, classify, type BatteryRow } from './simplifyBattery/rules';
import { referenceDeviation } from './simplifyReference';
import { tray } from './simplifyThinMeshes';

const real = (mm: number) => ({ lower: mm, upper: mm * 1.002, closed: true });
const main: BatteryRow = {
  group: 'g', piece: 'p', request: '{}', mode: 'tolerance', limitMm: 0.2, before: 100, after: 40, volume: 10, genus: 1, bodies: 1, applied: true,
  variant: 'requested', toleranceMm: 0.2, floorMm: null, warnings: [], destructive: [], deviationMm: 0.15, mesh: 'a', real: real(0.18), ms: 5,
};
const other = (change: Partial<BatteryRow>): BatteryRow => ({ ...main, ...change });

describe('comparación de Simplificar: reglas', () => {
  it('lo idéntico no es una diferencia', () => {
    expect(classify(main, other({ ms: 900 }))).toBe('same');
  });

  it('regla 1: la misma malla con la cifra hasta la real más 1 %', () => {
    expect(classify(main, other({ deviationMm: 0.1815 }))).toBe(1);
    expect(classify(main, other({ deviationMm: 0.1815, warnings: ['deviation_high'] }))).toBe(1);
    expect(classify(main, other({ deviationMm: 0.183 })), 'sube de más').toBeNull();
    expect(classify(main, other({ deviationMm: 0.14 })), 'baja').toBeNull();
    expect(classify(main, other({ deviationMm: 0.1815, warnings: ['genus_changed'] })), 'cambia otro aviso').toBeNull();
  });

  it('reglas 2 y 3: más triángulos, según si `main` se pasaba', () => {
    const more = other({ mesh: 'b', after: 44, deviationMm: 0.19, real: real(0.189) });
    expect(classify({ ...main, real: real(0.21) }, more)).toBe(2);
    expect(classify(main, more)).toBe(3);
  });

  it('otra malla con igual o menos triángulos queda sin explicar', () => {
    expect(classify(main, other({ mesh: 'b', after: 36 }))).toBeNull();
    expect(classify({ ...main, real: real(0.21) }, other({ mesh: 'b' }))).toBeNull();
  });

  it('marca la cifra corta, el resultado que se pasa, la cifra de más y la demora', () => {
    expect(breaches(main, true)).toEqual([expect.stringContaining('cifra corta')]);
    expect(breaches(other({ deviationMm: 0.1805 }), true)).toEqual([]);
    expect(breaches(other({ deviationMm: 0.21, real: real(0.21) }), true)).toEqual([expect.stringContaining('se pasa'), expect.stringContaining('no cabe')]);
    expect(breaches(other({ deviationMm: 0.19 }), true)).toEqual([expect.stringContaining('cifra de más')]);
    expect(breaches(other({ deviationMm: 0.1805, ms: 11_000 }), true)).toEqual([expect.stringContaining('toma 11.0 s')]);
    expect(breaches(other({ deviationMm: 0.1805, ms: 11_000 }), false)).toEqual([]);
  });
});

describe('comparación de Simplificar: diferencias aceptadas una por una', () => {
  const rowsOf = ({ key, main: a, other: b }: (typeof ACCEPTED_DIFFERENCES)[number]) => {
    const [group, piece, request] = key.split(' | ');
    const row = (d: typeof a) => other({ group, piece, request, after: d.after, mesh: d.mesh, variant: d.variant, real: real(d.realMm) });
    return [row(a), row(b)];
  };

  it('son cinco, y ninguna cae en una regla', () => {
    expect(ACCEPTED_DIFFERENCES).toHaveLength(5);
    for (const accepted of ACCEPTED_DIFFERENCES) {
      const [before, after] = rowsOf(accepted);
      expect(isAccepted(before, after), accepted.key).toBe(true);
      expect(classify(before, { ...after, toleranceMm: after.toleranceMm + 0.01 }), accepted.key).toBeNull();
    }
  });

  it('otra pieza, otro pedido u otra malla sigue sin explicar', () => {
    for (const accepted of ACCEPTED_DIFFERENCES) {
      const [before, after] = rowsOf(accepted);
      expect(isAccepted({ ...before, piece: 'azar 35' }, { ...after, piece: 'azar 35' })).toBe(false);
      expect(isAccepted({ ...before, request: '{"mode":"tolerance","toleranceMm":0.3}' }, after)).toBe(false);
      expect(isAccepted(before, { ...after, mesh: 'otra' })).toBe(false);
      expect(isAccepted(before, { ...after, after: after.after - 1 })).toBe(false);
      expect(isAccepted(before, { ...after, real: real(after.real!.lower + 0.001) })).toBe(false);
    }
  });
});

describe('comparación de Simplificar: medidores de referencia', () => {
  it('los dos ven el agujero de 0,35 mm tapado en la bandeja', async () => {
    const open = await meshFrom(tray(0.35));
    const plugged = await meshFrom((w) => tray(0.35)(w).add(w.Manifold.cylinder(0.2, 1, 1, 24).translate([40, 30, 0])));
    const bound = referenceBound(open, plugged);
    expect(bound.closed).toBe(true);
    // Al taparlo, lo más lejano es el centro del tapón: el radio del agujero (algo menos, por sus 24 lados).
    expect(bound.lower).toBeGreaterThan(0.34);
    expect(bound.upper).toBeLessThan(0.352);
    const sampled = referenceDeviation(open, plugged, { spread: 2000 });
    expect(sampled).toBeGreaterThan(0.33);
    expect(sampled).toBeLessThanOrEqual(bound.upper);
  }, 60_000);
});
