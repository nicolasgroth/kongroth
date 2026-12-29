/**
 * @file scripts/comparar-figura/casos.ts
 * @description Imágenes de la comparación de Silueta y Cortador: la lista fija (37), las imágenes al azar por semilla y las
 * que dibuja Chrome (dibujos con figura conocida, íconos y fotos simuladas, en PNG y JPG).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { existsSync, readFileSync } from 'node:fs';
import type { CrossSection, ManifoldToplevel, SimplePolygon } from 'manifold-3d';
import * as opentype from 'opentype.js';
import { drawLayers, ringArea, shapes, type Background, type Layer } from '../../src/engine/__tests__/figureDrawing';

export interface Caso {
  nombre: string;
  grupo: 'fija' | 'azar' | 'navegador' | 'real';
  clase?: string;
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  /** La figura dibujada; las imágenes reales no la tienen. */
  verdad?: CrossSection;
}

const LADO = 140;
const FUENTES: Record<string, string> = {
  roboto: new URL('../../src/assets/fonts/Roboto-Bold-latin.woff', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  arial: process.env.KURA_FUENTE_FINA ?? 'C:/Windows/Fonts/arial.ttf',
};
const cargadas: Record<string, opentype.Font> = {};
function fuente(nombre: string): opentype.Font {
  if (!cargadas[nombre]) {
    const ruta = decodeURIComponent(FUENTES[nombre]);
    if (!existsSync(ruta)) throw new Error('Falta la fuente ' + ruta + ' (KURA_FUENTE_FINA indica otra de trazo fino)');
    const b = readFileSync(ruta);
    cargadas[nombre] = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  }
  return cargadas[nombre];
}

/** Azar con semilla (mulberry32). */
const azar = (semilla: number) => () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function dibujante(wasm: ManifoldToplevel) {
  const S = shapes(wasm);
  const { poly, rect, disc, union, stroke, rotate, star } = S;

  function texto(s: string, x: number, y: number, cuerpo: number, tipo = 'roboto', separacion = 0): CrossSection {
    const f = fuente(tipo);
    const anillos: SimplePolygon[] = [];
    let px = x;
    for (const letra of s) {
      let anillo: SimplePolygon = [];
      let [lx, ly] = [0, 0];
      for (const c of f.getPath(letra, px, y, cuerpo).commands) {
        if (c.type === 'Z') continue;
        if (c.type === 'M') anillos.push((anillo = [[c.x, c.y]]));
        else if (c.type === 'L') anillo.push([c.x, c.y]);
        else for (let i = 1; i <= 8; i++) {
          const [t, u] = [i / 8, 1 - i / 8];
          anillo.push(c.type === 'Q'
            ? [u * u * lx + 2 * u * t * c.x1 + t * t * c.x, u * u * ly + 2 * u * t * c.y1 + t * t * c.y]
            : [u ** 3 * lx + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, u ** 3 * ly + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y]);
        }
        [lx, ly] = [c.x, c.y];
      }
      px += f.getAdvanceWidth(letra, cuerpo) + separacion;
    }
    return poly(anillos, 'NonZero');
  }

  const figura = (capas: readonly Layer[], w: number, h: number) => union(capas.filter((c) => !c.notFigure).map((c) => c.cs)).intersect(rect(0, 0, w, h));

  function lista(): Caso[] {
    const casos: Caso[] = [];
    const add = (nombre: string, capas: Layer[], o: { background?: Background; tone?: number; hard?: boolean; alfaRaya?: number } = {}) => {
      const rgba = drawLayers(capas, { w: LADO, h: LADO, ...o });
      if (o.alfaRaya) for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 100 && rgba[i] < 150) rgba[i] = o.alfaRaya;
      casos.push({ nombre, grupo: 'fija', w: LADO, h: LADO, rgba, verdad: figura(capas, LADO, LADO) });
    };
    const blanco = { background: 'white' } as const;
    const fino = texto('Kurra', 8, 85, 48, 'arial');
    add('Texto fino, transparente', [{ cs: fino }]);
    add('Texto fino, sobre blanco', [{ cs: fino }], blanco);
    add('Texto chico (trazo de 1,3 puntos)', [{ cs: texto('Hola mundo gris', 5, 75, 17, 'arial') }]);
    add('Texto con «i» y punto', [{ cs: texto('Sí, ariñi.', 6, 85, 30, 'arial') }]);
    add('Letras muy juntas (separadas 2 puntos)', [{ cs: texto('aeoB8', 6, 90, 45, 'roboto', 0.5) }]);
    add('Barras separadas 2 puntos', [0, 1, 2, 3].map((i) => ({ cs: rect(30 + i * 12, 30, 10, 80) })));
    add('Marco con centro transparente', [{ cs: rect(0, 0, 140, 140).subtract(rect(20, 20, 100, 100)) }]);
    const estrella = star(70, 70, 5, 42, 20);
    for (const s of [3, 10]) add('Sombra difusa ' + s * 2 + ' puntos', [{ cs: estrella.translate([2, 4]), alpha: 0.4, blur: s, notFigure: true }, { cs: estrella }]);
    add('Texto fino con sombra', [{ cs: fino.translate([2, 3]), alpha: 0.4, blur: 4, notFigure: true }, { cs: fino }]);
    const placas = union([rect(20, 40, 30, 60), rect(90, 40, 30, 60), rect(49, 69.5, 42, 1)]);
    for (const alfaRaya of [126, 127, 128]) add('Dos placas y raya de 1 punto, opacidad ' + alfaRaya, [{ cs: placas }], { alfaRaya });
    add('Raya de 1 punto a media cobertura, blanco', [{ cs: placas }], blanco);
    const ele = union([rect(20, 20, 3, 100), rect(20, 117, 80, 3)]);
    add('«L» de 3 puntos, 40 %', [{ cs: ele, alpha: 0.4 }]);
    add('«L» 40 %, mota opaca en la punta', [{ cs: ele, alpha: 0.4 }, { cs: rect(98, 118, 2, 2) }]);
    add('Parte 4×4 al 40 % con mota dentro', [{ cs: union([ele, rect(60, 40, 4, 4)]), alpha: 0.4 }, { cs: rect(61, 41, 2, 2) }]);
    const tenue = rect(20, 60, 90, 2);
    add('Figura tenue chica 90×2, 40 %', [{ cs: tenue, alpha: 0.4 }]);
    add('La misma con rayita opaca 1×4', [{ cs: tenue, alpha: 0.4 }, { cs: rect(60, 90, 1, 4), notFigure: true }]);
    add('Cuadrado 40 % y punto opaco 2×2', [{ cs: rect(40, 40, 60, 60), alpha: 0.4 }, { cs: rect(10, 10, 2, 2), notFigure: true }]);
    const d = disc(60, 70, 40);
    for (const n of [4, 8, 16, 30]) add('Disco y rayita opaca suelta 1×' + n, [{ cs: d }, { cs: rect(130, 60, 1, n), notFigure: true }]);
    add('Disco y rayita 1×4, blanco', [{ cs: d }, { cs: rect(130, 60, 1, 4), notFigure: true }], blanco);
    add('Disco y rayita 1×4 a medio punto', [{ cs: d }, { cs: rect(130.5, 60.5, 1, 4), notFigure: true }]);
    add('Disco 40 %, 30 motas opacas 2×1', [{ cs: d, alpha: 0.4 }, ...Array.from({ length: 30 }, (_, i) => ({ cs: rect(5 + ((i * 37) % 130), (i * 53) % 24, 2, 1), notFigure: true }))]);
    const icono = union([rect(18, 0, 104, 140), rect(0, 18, 140, 104), disc(18, 18, 18), disc(122, 18, 18), disc(18, 122, 18), disc(122, 122, 18)]);
    add('Ícono redondeado a sangre', [{ cs: icono.subtract(texto('K', 40, 105, 95)) }]);
    const logo = union([disc(70, 55, 35).subtract(disc(70, 55, 22)), texto('LOGO nuevo', 20, 120, 20)]);
    add('Logo sobre blanco opaco', [{ cs: logo }], blanco);
    add('Logo, transparente', [{ cs: logo }]);
    add('Disco de borde duro', [{ cs: disc(70, 70, 50) }], { hard: true });
    const kura = texto('Kura', 8, 90, 55);
    add('Texto de borde duro', [{ cs: kura }], { hard: true });
    add('Texto de borde duro girado', [{ cs: rotate(kura, 17) }], { hard: true });
    add('Raya de 1 punto, borde duro, diagonal', [{ cs: stroke(20, 20, 120, 93, 1.01) }], { hard: true });
    add('Contorno opaco 5 puntos, relleno 45 %', [{ cs: disc(70, 70, 50), alpha: 0.45, notFigure: true }, { cs: disc(70, 70, 50).subtract(disc(70, 70, 45)) }]);
    add('Texto fino claro sobre negro', [{ cs: fino }], { background: 'black' });
    add('Logo gris medio (luz 100) sobre blanco', [{ cs: logo }], { background: 'white', tone: 100 });
    return casos;
  }

  /** Capas de la imagen al azar `semilla`. Una rayita cuenta como figura desde el tamaño que fija el diseño (decisión 2). */
  function capasAlAzar(semilla: number) {
    const r = azar(semilla * 7919 + 13);
    const elige = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)];
    const u = (a: number, b: number) => a + r() * (b - a);
    const palabras = ['Kurra', 'Ana', 'LOGO', 'Mia 24', 'gato', 'Buen día', 'R&B', 'peña', 'Wifi'];
    const clase = elige(['texto', 'texto fino', 'trazos', 'figura', 'anillo', 'logo', 'marco']);
    let cs: CrossSection;
    if (clase === 'texto' || clase === 'texto fino') {
      const [s, tipo] = [elige(palabras), clase === 'texto' ? 'roboto' : 'arial'];
      const b20 = texto(s, 0, 0, 20, tipo).bounds();
      cs = texto(s, 0, 0, (20 * u(75, 105)) / (b20.max[0] - b20.min[0]), tipo);
      const b = cs.bounds();
      cs = cs.translate([70 - (b.max[0] + b.min[0]) / 2, 70 - (b.max[1] + b.min[1]) / 2]);
    } else if (clase === 'trazos') {
      const t = elige([1, 1, 1.5, 2, 3]);
      const p = Array.from({ length: 3 + Math.floor(r() * 4) }, () => [Math.round(u(25, 115)), Math.round(u(25, 115))]);
      const tramos = p.slice(1).map((q, i) => [p[i], q]).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 3);
      cs = union([...tramos.map(([a, b]) => stroke(a[0], a[1], b[0], b[1], t)), ...p.map((q) => disc(q[0], q[1], u(4, 8)))]);
    } else if (clase === 'anillo') {
      const [R, t] = [u(30, 48), u(1.5, 12)];
      cs = union([disc(70, 70, R).subtract(disc(70, 70, R - t)), rect(70 - R + t / 2, 69, 2 * R - t, u(1.5, 4))]);
    } else if (clase === 'logo') cs = union([disc(70, 50, u(20, 32)).subtract(disc(70, 50, u(8, 16))), texto(elige(palabras), 30, 112, u(20, 28))]);
    else if (clase === 'marco') {
      const b = u(8, 25);
      cs = rect(0, 0, 140, 140).subtract(rect(b, b, 140 - 2 * b, 140 - 2 * b));
      if (r() < 0.5) cs = cs.subtract(disc(b / 2, b / 2, 2.5));
    } else {
      const [n, a] = [3 + Math.floor(r() * 7), u(25, 45)];
      cs = star(70, 70, n, a, a * u(0.45, 1));
      if (r() < 0.5) cs = cs.subtract(disc(70, 70, u(3, 12)));
    }
    let postura = 'recta';
    if (clase !== 'marco') {
      const g = elige([0, 0, 1, 2]);
      if (g === 1) [cs, postura] = [rotate(cs, elige([45, 90, 17, 33])), 'girada'];
      else if (g === 2) [cs, postura] = [cs.translate([0.5, 0.5]), 'medio punto'];
      else {
        const b = cs.bounds();
        cs = cs.translate([Math.round(b.min[0]) - b.min[0], Math.round(b.min[1]) - b.min[1]]);
      }
    }
    const background: Background = clase !== 'marco' && r() < 0.35 ? 'white' : 'transparent';
    const alpha = background === 'white' || r() < 0.4 ? 1 : u(0.3, 1);
    const extra = clase === 'marco' ? '' : background === 'transparent' && r() < 0.25 ? 'sombra' : r() < 0.4 ? 'rayitas' : '';
    const capas: Layer[] = [];
    if (extra === 'sombra') capas.push({ cs: cs.translate([u(-3, 3), u(1, 4)]), alpha: 0.4 * alpha, blur: u(2, 10), notFigure: true });
    capas.push({ cs, alpha });
    if (extra === 'rayitas') {
      const mayor = Math.max(...cs.toPolygons().map(ringArea));
      const minimo = Math.max(6, 0.002 * mayor);
      const b = cs.bounds();
      for (let i = 0, n = 1 + Math.floor(r() * 4); i < n; i++) {
        const [ancho, largo] = [elige([1, 1, 2]), r() < 0.6 ? 1 + Math.floor(r() * 5) : 1 + Math.floor(r() * 40)];
        const arriba = r() < 0.5 && b.min[1] > 8;
        const [x, y] = [Math.round(u(2, 98)), Math.round(arriba ? u(1, b.min[1] - 6) : u(Math.min(135, b.max[1] + 4), 136))];
        capas.push({ cs: rect(x, y, largo, ancho), alpha: r() < 0.5 ? 1 : alpha, notFigure: largo * ancho < minimo });
      }
    }
    const hard = r() < 0.12;
    const nombre = [semilla + ' ' + clase, postura, background === 'white' ? 'blanco' : 'transp.' + (alpha < 1 ? ' ' + Math.round(alpha * 100) + ' %' : ''), extra, hard ? 'borde duro' : ''].filter(Boolean).join(', ');
    return { nombre, clase, capas, background, hard };
  }

  const alAzar = (semilla: number): Caso => {
    const { nombre, clase, capas, background, hard } = capasAlAzar(semilla);
    return { nombre, clase, grupo: 'azar', w: LADO, h: LADO, rgba: drawLayers(capas, { w: LADO, h: LADO, background, hard }), verdad: figura(capas, LADO, LADO) };
  };

  return { texto, figura, lista, capasAlAzar, alAzar, ...S };
}
