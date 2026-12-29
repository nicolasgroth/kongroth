/**
 * @file scripts/comparar-figura/reglas.ts
 * @description Explica cada zona en que la pieza nueva difiere de la de `main` con una de las cinco reglas del diseño
 * (docs/diseno/SILUETA_Y_CORTADOR.md). Lo que ninguna explica es una falla. Lee la imagen por su cuenta, sin usar el motor.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, ManifoldToplevel, SimplePolygon } from 'manifold-3d';
import { ringArea } from '../../src/engine/__tests__/figureDrawing';

export type Regla = 'relleno' | 'borde' | 'tenue' | 'parte' | 'fondo';

export interface Diferencia {
  /** Superficie (puntos²) que explica cada regla. */
  porRegla: Partial<Record<Regla, number>>;
  /** Zonas sin regla que las explique. */
  sinRegla: Array<{ sentido: 'sale de más' | 'falta'; superficie: number; x: number; y: number }>;
}

/** Lo que `main` toma por figura: alfa de 32 o más, y sobre fondo opaco además el umbral. */
const ALFA_MAIN = 32;
const UMBRAL = 128;
/** El alisado de `main` rellena separaciones de hasta dos veces este radio (puntos). */
const RADIO_RELLENO = 3;
/** Cuánto se puede mover el borde (puntos). */
const BORDE = 1;
/** Holgura de cálculo (puntos): contornos de arcos poligonales y zonas en puntos enteros. */
const HOLGURA = 0.1;
/** El contorno pasa entre los centros de dos puntos: hasta medio punto más allá del cuadro del que es figura. */
const ENTRE_PUNTOS = 0.5;
/** Una zona sin regla más chica que esto (puntos²) es redondeo. */
const RESTO_MINIMO = 0.25;

type Mascara = (i: number) => boolean;

export function explicar(
  wasm: ManifoldToplevel, imagen: { rgba: Uint8ClampedArray; w: number; h: number }, main: SimplePolygon[], nueva: SimplePolygon[],
): Diferencia {
  const { rgba, w, h } = imagen;
  const vacia = wasm.CrossSection.square(1).subtract(wasm.CrossSection.square(2));
  const seccion = (p: SimplePolygon[]) => (p.length ? wasm.CrossSection.ofPolygons(p, 'Positive') : vacia);
  const crece = (cs: CrossSection, d: number) => cs.offset(d, 'Round', 2, 24);
  /** Los puntos de la imagen que cumplen, como superficie con Y hacia arriba. */
  const zona = (cumple: Mascara): CrossSection => {
    const corridas: SimplePolygon[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!cumple(y * w + x)) continue;
      const desde = x;
      while (x < w && cumple(y * w + x)) x++;
      const [y0, y1] = [h - 1 - y - 0.001, h - y + 0.001];
      corridas.push([[desde - 0.001, y0], [x + 0.001, y0], [x + 0.001, y1], [desde - 0.001, y1]]);
    }
    return seccion(corridas);
  };
  const alfa = (i: number) => rgba[i * 4 + 3];
  const luz = (i: number) => 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];

  // Opacidad de la figura: la mayor que alcanza al menos una décima parte de la tinta.
  const puntos = Array.from({ length: w * h }, (_, i) => i);
  const porOpacidad = puntos.map(alfa).sort((a, b) => b - a);
  const tinta = porOpacidad.reduce((a, b) => a + b, 0);
  let suma = 0;
  const opacidad = porOpacidad.find((a) => (suma += a) >= tinta * 0.1) ?? 255;
  const corte = opacidad / 2;
  const transparente = puntos.filter((i) => alfa(i) < corte).length >= 0.01 * w * h;

  // Cómo elegía el fondo `main`: por el borde de la imagen.
  const orilla = puntos.filter((i) => i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1));
  const orillaVacia = orilla.filter((i) => alfa(i) < ALFA_MAIN).length;
  const vacios = puntos.filter((i) => alfa(i) < ALFA_MAIN).length;
  const transparenteMain = orillaVacia >= orilla.length / 2 || (orillaVacia > 0 && vacios >= 0.01 * w * h);
  const fondoClaro = orilla.filter((i) => alfa(i) >= ALFA_MAIN && luz(i) >= UMBRAL).length >= (orilla.length - orillaVacia) / 2;
  const enMain: Mascara = (i) => alfa(i) >= ALFA_MAIN && (transparenteMain || luz(i) >= UMBRAL !== fondoClaro);
  const esFigura: Mascara = transparente ? (i) => alfa(i) >= corte : enMain;

  // Partes sueltas y agujeros chicos, según los puntos que cumplen (las partes, unidas también por la esquina).
  const etiquetar = (cumple: Mascara, esquinas: boolean) => {
    const grupo = new Int32Array(w * h).fill(-1);
    const grupos: number[][] = [];
    for (const inicio of puntos) {
      if (grupo[inicio] >= 0 || !cumple(inicio)) continue;
      const lista = [inicio];
      grupo[inicio] = grupos.length;
      for (const i of lista) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [x, y] = [(i % w) + dx, Math.floor(i / w) + dy];
        if ((!esquinas && dx !== 0 && dy !== 0) || x < 0 || y < 0 || x >= w || y >= h) continue;
        const j = y * w + x;
        if (grupo[j] < 0 && cumple(j)) lista.push(j), (grupo[j] = grupos.length);
      }
      grupos.push(lista);
    }
    return grupos;
  };
  const tamano = (g: number[]) => (transparente ? g.reduce((s, i) => s + Math.min(1, alfa(i) / opacidad), 0) : g.length);
  const partes = etiquetar(esFigura, true);
  // La parte más grande se mide con lo que encierra, agujeros incluidos.
  const mayor = Math.max(0, ...zona(esFigura).toPolygons().map(ringArea));
  const minimoAgujero = Math.min(6, mayor / 10);
  const minimoParte = Math.max(minimoAgujero, 0.002 * mayor);
  const conjunto = (gs: number[][]) => new Set(gs.flat());
  // El límite se mide en puntos enteros y el contorno, entre puntos: se deja media fila de margen a cada lado.
  const chicas = conjunto(partes.filter((g) => tamano(g) < minimoParte * 1.3));
  const quizaGrandes = conjunto(partes.filter((g) => tamano(g) >= minimoParte * 0.7));
  const agujerosChicos = conjunto(etiquetar((i) => !esFigura(i), false).filter((g) => g.length < minimoAgujero * 1.3));

  const [M, N] = [seccion(main), seccion(nueva)];
  const cruda = zona(enMain);
  const relleno = crece(crece(cruda, RADIO_RELLENO + HOLGURA), -RADIO_RELLENO).subtract(cruda);
  const cerca = (cs: CrossSection) => crece(cs, HOLGURA);

  const porRegla: Diferencia['porRegla'] = {};
  const sinRegla: Diferencia['sinRegla'] = [];
  const revisar = (sentido: 'sale de más' | 'falta', diferencia: CrossSection, reglas: Array<[Regla, CrossSection]>) => {
    let resto = diferencia;
    for (const [regla, explica] of reglas) {
      const queda = resto.subtract(explica);
      const parte = resto.area() - queda.area();
      if (parte > 1e-6) porRegla[regla] = (porRegla[regla] ?? 0) + parte;
      resto = queda;
    }
    for (const trozo of resto.decompose()) {
      const superficie = trozo.area();
      if (superficie <= RESTO_MINIMO) continue;
      const { min, max } = trozo.bounds();
      sinRegla.push({ sentido, superficie, x: (min[0] + max[0]) / 2, y: h - (min[1] + max[1]) / 2 });
    }
  };

  // Falta algo que en `main` salía.
  revisar('falta', M.subtract(N), [
    ['borde', crece(N, BORDE + HOLGURA)],
    ['relleno', cerca(relleno)],
    ['tenue', cerca(zona((i) => transparente && alfa(i) >= ALFA_MAIN && alfa(i) < corte))],
    ['parte', crece(zona((i) => chicas.has(i)), BORDE)],
    ['fondo', cerca(zona((i) => transparente && !transparenteMain && alfa(i) < corte))],
  ]);
  // Sale algo que en `main` no salía. Una parte que `main` borraba es figura para él y se perdía al alisar.
  const borrada = cruda.subtract(crece(M, BORDE));
  revisar('sale de más', N.subtract(M), [
    ['borde', crece(M, BORDE + HOLGURA)],
    ['parte', crece(borrada.intersect(crece(zona((i) => quizaGrandes.has(i)), HOLGURA)), BORDE).add(crece(zona((i) => agujerosChicos.has(i)), BORDE))],
    ['fondo', crece(zona((i) => transparente && !transparenteMain && alfa(i) >= corte), ENTRE_PUNTOS + HOLGURA)],
  ]);
  return { porRegla, sinRegla };
}
