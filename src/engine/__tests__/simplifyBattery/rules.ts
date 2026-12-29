/**
 * @file src/engine/__tests__/simplifyBattery/rules.ts
 * @description Clasificación automática de las diferencias de Simplificar entre `main` y otra copia. Las reglas son las
 * tres del diseño (`docs/diseno/SIMPLIFICAR_DESVIACION.md`) y no hay más: 1) la cifra sube hasta la real más 1 %; 2) más
 * triángulos porque `main` se pasaba de lo pedido; 3) más triángulos en el borde, que se listan. Una diferencia que no cae
 * en ninguna queda sin explicar y hace fallar la comparación. Aparte, `breaches` revisa cada salida contra los criterios
 * que no dependen de `main` (cifra corta, resultado que se pasa, cifra de más, tiempo).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

/** Una operación medida. Distancias en mm de mundo. */
export interface BatteryRow {
  group: string;
  piece: string;
  request: string;
  mode: 'tolerance' | 'target' | 'lossless';
  /** Lo que promete lo entregado: la tolerancia pedida o el tope de lo destructivo, el menor; null si no promete nada. */
  limitMm: number | null;
  before: number;
  after: number;
  volume: number;
  genus: number;
  bodies: number | null;
  applied: boolean;
  variant: string;
  toleranceMm: number;
  floorMm: number | null;
  warnings: string[];
  destructive: string[];
  deviationMm: number;
  /** Huella de la malla entregada, o null si no se aplicó. */
  mesh: string | null;
  /** Desviación real de la malla entregada, entre `lower` y `upper` (con `closed: false` solo vale `lower`). */
  real: { lower: number; upper: number; closed: boolean } | null;
  ms: number;
}

/** Margen de los criterios 1 y 2 (mm). */
export const MARGIN_MM = 0.001;
/** Holgura de la cifra sobre la real (criterio 3) y diferencia que no se distingue de cero (mm). */
export const EXCESS_REL = 0.01;
export const NEGLIGIBLE_MM = 1e-4;
/** Diferencia de cifra que es solo redondeo (mm). */
const SAME_MM = 1e-6;
const SLOW_MS = 10_000;
/** Los avisos y motivos que dependen de la cifra: lo único que puede cambiar en ellos cuando solo cambió la cifra. */
const FIGURE_CODES = ['deviation_high', 'holes_lost'];

export type Rule = 'same' | 1 | 2 | 3 | null;

export const keyOf = (r: BatteryRow): string => `${r.group} | ${r.piece} | ${r.request}`;

const withinExcess = (r: BatteryRow): boolean => r.real !== null && r.deviationMm <= r.real.lower * (1 + EXCESS_REL) + NEGLIGIBLE_MM;

const otherCodes = (codes: string[]) => codes.filter((c) => !FIGURE_CODES.includes(c)).sort().join();

export function classify(main: BatteryRow, other: BatteryRow): Rule {
  const sameShape = main.mesh === other.mesh && main.after === other.after && main.volume === other.volume && main.genus === other.genus
    && main.bodies === other.bodies && main.applied === other.applied && main.variant === other.variant;
  if (sameShape) {
    const sameCodes = main.warnings.join() === other.warnings.join() && main.destructive.join() === other.destructive.join();
    const sameFigures = Math.abs(main.deviationMm - other.deviationMm) <= SAME_MM && Math.abs(main.toleranceMm - other.toleranceMm) <= NEGLIGIBLE_MM
      && main.floorMm === other.floorMm;
    if (sameCodes && sameFigures) return 'same';
    const rises = other.deviationMm >= main.deviationMm - SAME_MM && (other.floorMm ?? 0) >= (main.floorMm ?? 0);
    const honest = other.mesh === null ? other.floorMm !== main.floorMm : withinExcess(other);
    const onlyFigure = otherCodes(main.warnings) === otherCodes(other.warnings) && otherCodes(main.destructive) === otherCodes(other.destructive);
    return rises && honest && onlyFigure ? 1 : null;
  }
  if (other.after <= main.after || main.limitMm === null || !main.real) return null;
  return main.real.lower > main.limitMm + SAME_MM ? 2 : 3;
}

/** Criterios que `r` incumple por sí sola. `small`: pieza chica, con tope de tiempo. */
export function breaches(r: BatteryRow, small: boolean): string[] {
  const out: string[] = [];
  const mm = (x: number) => x.toFixed(5);
  if (r.real) {
    if (r.deviationMm < r.real.lower - MARGIN_MM) out.push(`cifra corta: informa ${mm(r.deviationMm)} y son ${mm(r.real.lower)}`);
    if (r.limitMm !== null && r.real.lower > r.limitMm + MARGIN_MM) out.push(`se pasa: ${mm(r.real.lower)} con tope ${mm(r.limitMm)}`);
    if (!withinExcess(r)) {
      // Sin la real encerrada no se puede afirmar que la cifra sobre: se dice como duda.
      out.push(`${r.real.closed ? 'cifra de más' : 'cifra de más, por confirmar'}: informa ${mm(r.deviationMm)} y son ${mm(r.real.lower)}`);
    }
  }
  if (r.applied && r.limitMm !== null && r.deviationMm > r.limitMm) out.push(`la cifra no cabe en lo pedido: ${mm(r.deviationMm)} con tope ${mm(r.limitMm)}`);
  if (small && r.ms > SLOW_MS) out.push(`toma ${(r.ms / 1000).toFixed(1)} s`);
  return out;
}
