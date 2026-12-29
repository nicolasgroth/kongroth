/**
 * @file scripts/comparar-figura/medir.ts
 * @description Corre Silueta y Cortador sobre una imagen, toma el contorno en puntos que usó el motor y mide la pieza: cerrada,
 * tamaño, y partes, agujeros, superficie y borde contra la figura dibujada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, ManifoldToplevel, SimplePolygon } from 'manifold-3d';
import type { ImageTo3DOptions, MeshData } from '../../src/types/kura';
import { countRings, perimeterOf, ringArea } from '../../src/engine/__tests__/figureDrawing';
import type { Caso } from './casos';

export interface Motor {
  generateSilhouetteOrCutterFromImage(o: ImageTo3DOptions): Promise<MeshData>;
}

/** Ancho pedido (mm) para todas las piezas. */
export const ANCHO_MM = 70;

/** Lo que manda el panel, salvo la imagen. */
export const OPCIONES = {
  name: 'comparar', widthMm: ANCHO_MM, depthMm: ANCHO_MM, baseThicknessMm: 2, reliefHeightMm: 10, invert: false, smoothing: 0, threshold: 128, cutterWallMm: 1.2,
} satisfies Partial<ImageTo3DOptions>;

export const mismaMalla = (a: MeshData, b: MeshData): boolean =>
  a.positions.length === b.positions.length && a.indices.length === b.indices.length
  && a.positions.every((v, i) => v === b.positions[i]) && a.indices.every((v, i) => v === b.indices[i]);

export interface Salida {
  /** Código del error, si no salió pieza. */
  error?: string;
  /** Contorno en puntos de la imagen, con Y hacia arriba, antes de ajustar al tamaño pedido. */
  contorno: SimplePolygon[];
  /** Aristas sin pareja, sumando las dos piezas. */
  abiertas: number;
  /** La pieza no corresponde al contorno: superficie de la silueta o ancho del cortador. */
  incoherente?: string;
  msSilueta: number;
  msCortador: number;
}

/** El contorno que deja el gancho del complemento de Vite (vitest.config.ts). */
type Gancho = { __contornoDeFigura?: (anillos: SimplePolygon[], pxW: number, pxH: number) => void };

function aristasSinPareja({ positions, indices }: MeshData): number {
  const ids = new Map<string, number>();
  const id = Array.from({ length: positions.length / 3 }, (_, i) => {
    const k = positions.subarray(i * 3, i * 3 + 3).join();
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k)!;
  });
  const saldo = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) for (let e = 0; e < 3; e++) {
    const [p, q] = [id[indices[t + e]], id[indices[t + ((e + 1) % 3)]]];
    if (p === q) continue;
    const k = p < q ? p + '_' + q : q + '_' + p;
    saldo.set(k, (saldo.get(k) ?? 0) + (p < q ? 1 : -1));
  }
  return [...saldo.values()].filter(Boolean).length;
}

function volumen({ positions: P, indices: I }: MeshData): number {
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return Math.abs(v) / 6;
}

const medida = (m: MeshData, eje: number) => {
  let [a, b] = [Infinity, -Infinity];
  for (let i = eje; i < m.positions.length; i += 3) [a, b] = [Math.min(a, m.positions[i]), Math.max(b, m.positions[i])];
  return b - a;
};

export async function correr(motor: Motor, caso: Pick<Caso, 'rgba' | 'w' | 'h'>): Promise<Salida> {
  const { rgba, w, h } = caso;
  const [widthMm, depthMm] = [ANCHO_MM, (ANCHO_MM * h) / w];
  const opciones: ImageTo3DOptions = { ...OPCIONES, rgba, pixelWidth: w, pixelHeight: h, widthMm, depthMm, shapeMode: 'silhouette' };
  let contorno: SimplePolygon[] = [];
  (globalThis as Gancho).__contornoDeFigura = (anillos, pxW, pxH) => {
    contorno = anillos.map((r) => r.map(([x, y]) => [x / pxW, y / pxH] as [number, number]));
  };
  const salida: Salida = { contorno: [], abiertas: 0, msSilueta: 0, msCortador: 0 };
  for (const shapeMode of ['silhouette', 'cutter'] as const) {
    const t0 = performance.now();
    let malla: MeshData;
    try {
      malla = await motor.generateSilhouetteOrCutterFromImage({ ...opciones, shapeMode });
    } catch (e) {
      return { ...salida, error: shapeMode + ': ' + ((e as { code?: string }).code ?? String(e)) };
    }
    const ms = performance.now() - t0;
    salida.abiertas += aristasSinPareja(malla);
    const [ancho, fondo] = [medida(malla, 0), medida(malla, 2)];
    if (Math.max(ancho / widthMm, fondo / depthMm) < 0.999 || ancho > widthMm + 0.05 || fondo > depthMm + 0.05) salida.incoherente = shapeMode + ' mide ' + ancho.toFixed(2) + ' × ' + fondo.toFixed(2);
    if (shapeMode === 'silhouette') {
      salida.msSilueta = ms;
      salida.contorno = contorno;
      const xs = contorno.flat().map((p) => p[0]);
      const escala = ancho / (Math.max(...xs) - Math.min(...xs));
      const esperada = contorno.reduce((s, r) => s + ringArea(r), 0) * escala * escala;
      const real = volumen(malla) / 12;
      if (Math.abs(real - esperada) > 0.005 * esperada + 0.05) salida.incoherente = 'silueta de ' + real.toFixed(1) + ' mm², contorno de ' + esperada.toFixed(1);
    } else salida.msCortador = ms;
  }
  return salida;
}

export interface Medida {
  partes: number;
  agujeros: number;
  /** Error de superficie, con signo (1 = 100 %). */
  superficie: number;
  /** Error medio de borde, en mm: superficie que no coincide, repartida en el perímetro de la figura. */
  borde: number;
}

export interface ContraVerdad extends Medida {
  verdad: { partes: number; agujeros: number };
  bien: boolean;
}

/** Ajusta al tamaño pedido, centrada, como lo hace el motor. */
function ajustar(cs: CrossSection, w: number, h: number): CrossSection {
  const { min, max } = cs.bounds();
  const s = Math.min(ANCHO_MM / (max[0] - min[0]), (ANCHO_MM * h) / w / (max[1] - min[1]));
  return cs.translate([-(max[0] + min[0]) / 2, -(max[1] + min[1]) / 2]).scale([s, s]);
}

/** Error de borde (mm) hasta el que una imagen cuenta como bien. */
const BORDE_BIEN_MM = 0.5;

/** Compara el contorno con la figura dibujada, los dos ajustados al tamaño de la pieza. */
export function contraVerdad(wasm: ManifoldToplevel, contorno: SimplePolygon[], verdad: CrossSection, w: number, h: number): ContraVerdad {
  const figura = ajustar(verdad.translate([0, -h]).scale([1, -1]), w, h);
  const pieza = ajustar(wasm.CrossSection.ofPolygons(contorno, 'Positive'), w, h);
  const [t, p] = [countRings(figura, 0.01), countRings(pieza, 0.01)];
  const borde = (pieza.subtract(figura).area() + figura.subtract(pieza).area()) / perimeterOf(figura);
  return {
    partes: p.parts, agujeros: p.holes, superficie: pieza.area() / figura.area() - 1, borde,
    verdad: { partes: t.parts, agujeros: t.holes },
    bien: p.parts === t.parts && p.holes === t.holes && borde <= BORDE_BIEN_MM,
  };
}

/** Holgura de borde (mm) bajo la que no se dice que una versión es peor que la otra. */
const HOLGURA_MM = 0.02;

/** En qué es peor la nueva que la de `main` contra la figura dibujada. */
export function peorQueMain(main: ContraVerdad | null, nueva: ContraVerdad | null): string[] {
  if (!main) return [];
  if (!nueva) return ['no sale pieza'];
  const peor: string[] = [];
  const falla = (m: ContraVerdad, k: 'partes' | 'agujeros') => Math.abs(m[k] - m.verdad[k]);
  for (const k of ['partes', 'agujeros'] as const) if (falla(nueva, k) > falla(main, k)) peor.push(k + ' ' + nueva[k] + ' de ' + nueva.verdad[k] + ' (main ' + main[k] + ')');
  if (nueva.borde > main.borde + HOLGURA_MM) peor.push('borde ' + nueva.borde.toFixed(3) + ' mm (main ' + main.borde.toFixed(3) + ')');
  return peor;
}
