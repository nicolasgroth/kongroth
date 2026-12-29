/**
 * @file src/engine/__tests__/simplifyBattery/acceptedDifferences.ts
 * @description Las cinco diferencias con `main` que no caen en ninguna de las tres reglas y que el autor aceptó una por una
 * (29-dic-2026, `docs/DECISIONES.md`). En todas, lo pedido se pasaba en `main` y ahora cumple sin más triángulos. No es una
 * cuarta regla: cada una vale solo para su pieza, su pedido y esas dos mallas exactas; cualquier otra sigue sin explicar.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { keyOf, type BatteryRow } from './rules.ts';

/** Lo entregado: triángulos, huella de la malla, versión y desviación real (mm, a la diezmilésima). */
interface Delivered { after: number; mesh: string; variant: string; realMm: number }

export interface AcceptedDifference { key: string; main: Delivered; other: Delivered }

const byTolerance = (group: string, piece: string, toleranceMm: number): string =>
  keyOf({ group, piece, request: JSON.stringify({ mode: 'tolerance', toleranceMm }) } as BatteryRow);

export const ACCEPTED_DIFFERENCES: readonly AcceptedDifference[] = [
  {
    key: byTolerance('azar-4', 'azar 34', 0.2),
    main: { after: 60, mesh: 'b4bb273d4934431f', variant: 'requested', realMm: 0.2034 },
    other: { after: 60, mesh: 'fee4375afb9e2c06', variant: 'requested', realMm: 0.195 },
  },
  {
    key: byTolerance('azar-7', 'azar 107, girada', 0.05),
    main: { after: 1490, mesh: '6e58d8d561f244bd', variant: 'requested', realMm: 0.0612 },
    other: { after: 1490, mesh: 'c4c836bbe5e77a90', variant: 'requested', realMm: 0.0161 },
  },
  {
    key: byTolerance('azar-9', 'azar 9', 0.5),
    main: { after: 24, mesh: '6832a878e5604781', variant: 'requested', realMm: 0.5096 },
    other: { after: 24, mesh: '662e89a1df6d16ca', variant: 'requested', realMm: 0.2622 },
  },
  {
    // La misma malla: `main` la entregaba como versión segura, porque la que calculaba para 1 mm llegaba a 1,0232.
    key: byTolerance('azar-9', 'azar 169', 1),
    main: { after: 166, mesh: '88fbbcc160c4a974', variant: 'safe', realMm: 0.9986 },
    other: { after: 166, mesh: '88fbbcc160c4a974', variant: 'requested', realMm: 0.9986 },
  },
  {
    key: byTolerance('frieren', 'frieren', 0.05),
    main: { after: 368720, mesh: '4784eee10d4db7c4', variant: 'requested', realMm: 0.0716 },
    other: { after: 357058, mesh: 'e32e79e681943637', variant: 'requested', realMm: 0.0492 },
  },
];

const matches = (row: BatteryRow, expected: Delivered): boolean => row.after === expected.after && row.mesh === expected.mesh
  && row.variant === expected.variant && row.real !== null && Math.abs(row.real.lower - expected.realMm) <= 1e-4;

export const isAccepted = (main: BatteryRow, other: BatteryRow): boolean =>
  ACCEPTED_DIFFERENCES.some((d) => d.key === keyOf(main) && matches(main, d.main) && matches(other, d.other));
