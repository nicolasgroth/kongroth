/**
 * @file scripts/comparar-figura/navegador.grupo.ts
 * @description Dibuja en Chrome las imágenes de la comparación que dependen del navegador: figuras al azar a gran tamaño que él
 * reduce a 140 puntos como lo hace el diálogo de Imagen a 3D, en PNG y JPG, y unas diez imágenes reales (logos del repositorio,
 * íconos de Lucide, texto y una foto simulada). Las guarda en un archivo que después lee comparar.grupo.ts.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { initManifoldEngine } from '../../src/engine/manifoldKernel';
import { dibujante } from './casos';

const env = process.env;
const SALIDA = env.KURA_NAVEGADOR ?? '.eval-tmp/comparar-figura/navegador.json';
const [SEMILLA, PNG, JPG] = [Number(env.KURA_SEMILLA_NAVEGADOR ?? 9000), 100, 40];

interface Pedido {
  nombre: string;
  /** Tamaño del original y formato en que se guarda antes de reducirlo. */
  lado: number;
  alto?: number;
  calidad?: number;
  fondo?: string;
  svg?: string;
  capas?: Array<{ d: string; alfa: number; difuminado?: number }>;
  texto?: { s: string; fuente: string; color: string };
  foto?: boolean;
}

/** Los íconos de Lucide (licencia ISC) como SVG. */
async function lucide(nombre: string): Promise<string> {
  const ruta = pathToFileURL('node_modules/lucide-react/dist/esm/icons/' + nombre + '.mjs').href;
  const { __iconData } = (await import(/* @vite-ignore */ ruta)) as { __iconData: { node: Array<[string, Record<string, string>]> } };
  const hijos = __iconData.node.map(([tipo, { key: _key, ...atributos }]) => '<' + tipo + ' ' + Object.entries(atributos).map(([k, v]) => k + '="' + v + '"').join(' ') + '/>');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + hijos.join('') + '</svg>';
}

it('dibuja en Chrome', async () => {
  const dibujo = dibujante(await initManifoldEngine());
  const marca = (n: string) => readFileSync('public/branding/' + n + '.svg', 'utf8');
  const reales: Pedido[] = [
    { nombre: 'Logo de Kurra, PNG transparente', lado: 1024, svg: marca('kurra-studio-logo') },
    { nombre: 'Logo de Kurra sobre blanco, JPG 80', lado: 1024, svg: marca('kurra-studio-logo'), fondo: '#fff', calidad: 0.8 },
    { nombre: 'Ícono de Kurra, PNG transparente', lado: 512, svg: marca('kurra-studio-icono') },
    { nombre: 'Ícono de Lucide «bike», PNG transparente', lado: 480, svg: await lucide('bike') },
    { nombre: 'Ícono de Lucide «heart», 24 puntos', lado: 24, svg: await lucide('heart') },
    { nombre: 'Ícono de Lucide «flower-2» sobre blanco, JPG 60', lado: 480, svg: await lucide('flower-2'), fondo: '#fff', calidad: 0.6 },
    { nombre: 'Ícono de Lucide «key-round», JPG 40', lado: 300, svg: await lucide('key-round'), fondo: '#fff', calidad: 0.4 },
    { nombre: 'Texto manuscrito «Sofía», PNG transparente', lado: 900, alto: 450, texto: { s: 'Sofía', fuente: 'italic 260px "Segoe Script", cursive', color: '#222' } },
    { nombre: 'Texto con serifas «Panadería», JPG 70', lado: 900, alto: 300, texto: { s: 'Panadería', fuente: '170px Georgia, serif', color: '#7a1f1f' }, fondo: '#fff', calidad: 0.7 },
    { nombre: 'Foto simulada: taza sobre mesa clara, JPG 75', lado: 800, foto: true, calidad: 0.75 },
  ];
  const alAzar: Array<{ pedido: Pedido; semilla: number }> = [];
  for (let semilla = SEMILLA; alAzar.length < PNG + JPG; semilla++) {
    const { nombre, clase, capas, background } = dibujo.capasAlAzar(semilla);
    const jpg = alAzar.length >= PNG;
    // Un JPG no guarda transparencia: va sobre blanco, y entonces como los demás dibujos sobre blanco, opaco y sin sombra. Un
    // marco a sangre sobre blanco no tiene figura conocida (el borde de la imagen es el marco).
    if (jpg && clase === 'marco') continue;
    const lado = [140, 280, 512, 700, 1024][semilla % 5];
    const calidad = [90, 75, 60][semilla % 3];
    alAzar.push({
      semilla,
      pedido: {
        nombre: (jpg ? semilla + ' ' + clase : nombre.replace(', borde duro', '')) + ', desde ' + lado + (jpg ? ', JPG ' + calidad : ''), lado,
        fondo: jpg || background === 'white' ? '#fff' : undefined, calidad: jpg ? calidad / 100 : undefined,
        capas: capas.filter((c) => !(jpg && c.blur)).map((c) => ({ d: c.cs.toPolygons().map((r) => 'M' + r.map((p) => p.join(' ')).join('L') + 'Z').join(''), alfa: jpg ? 1 : c.alpha ?? 1, difuminado: c.blur })),
      },
    });
  }

  const navegador = await chromium.launch();
  const pagina = await navegador.newPage();
  const dibujar = (p: Pedido) => pagina.evaluate(async (o) => {
    const lienzo = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const cargar = (url: string) => new Promise<HTMLImageElement>((si, no) => { const i = new Image(); i.onload = () => si(i); i.onerror = no; i.src = url; });
    const svg = o.svg && await cargar('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(o.svg));
    const alto = o.alto ?? (svg ? Math.round((o.lado * svg.naturalHeight) / svg.naturalWidth) : o.lado);
    const grande = lienzo(o.lado, alto);
    const g = grande.getContext('2d')!;
    if (o.fondo) { g.fillStyle = o.fondo; g.fillRect(0, 0, o.lado, alto); }
    if (svg) g.drawImage(svg, 0, 0, o.lado, alto);
    if (o.texto) { g.font = o.texto.fuente; g.fillStyle = o.texto.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.texto.s, o.lado / 2, alto / 2); }
    if (o.foto) {
      const luz = g.createLinearGradient(0, 0, o.lado, alto); luz.addColorStop(0, '#f4efe6'); luz.addColorStop(1, '#c9bfae');
      g.fillStyle = luz; g.fillRect(0, 0, o.lado, alto);
      g.filter = 'blur(18px)'; g.fillStyle = 'rgba(40,30,20,.45)'; g.beginPath(); g.ellipse(430, 640, 230, 45, 0, 0, 7); g.fill(); g.filter = 'none';
      const loza = g.createLinearGradient(230, 0, 570, 0); loza.addColorStop(0, '#5a2230'); loza.addColorStop(0.4, '#8c3a4a'); loza.addColorStop(1, '#3a1420');
      g.fillStyle = loza; g.beginPath(); g.roundRect(230, 230, 340, 400, [10, 10, 70, 70]); g.fill();
      g.strokeStyle = '#6b2a38'; g.lineWidth = 42; g.beginPath(); g.arc(585, 400, 85, -1.35, 1.5); g.stroke();
      const datos = g.getImageData(0, 0, o.lado, alto); let s = 7;
      for (let i = 0; i < datos.data.length; i += 4) { s = (s * 16807) % 2147483647; const r = ((s % 1000) / 1000 - 0.5) * 24; for (let k = 0; k < 3; k++) datos.data[i + k] += r; }
      g.putImageData(datos, 0, 0);
    }
    for (const c of o.capas ?? []) {
      const k = o.lado / 140;
      g.fillStyle = '#000';
      g.save(); g.scale(k, k); g.globalAlpha = c.alfa; if (c.difuminado) g.filter = 'blur(' + c.difuminado * k + 'px)';
      g.fill(new Path2D(c.d), 'nonzero'); g.restore();
    }
    const imagen = await cargar(o.calidad ? grande.toDataURL('image/jpeg', o.calidad) : grande.toDataURL('image/png'));
    // La misma reducción que ImageTo3DModal.tsx.
    const escala = Math.min(1, 140 / Math.max(imagen.width, imagen.height));
    const chico = lienzo(Math.max(16, Math.round(imagen.width * escala)), Math.max(16, Math.round(imagen.height * escala)));
    const x = chico.getContext('2d')!;
    x.drawImage(imagen, 0, 0, chico.width, chico.height);
    let binario = '';
    for (const b of x.getImageData(0, 0, chico.width, chico.height).data) binario += String.fromCharCode(b);
    return { w: chico.width, h: chico.height, rgba: btoa(binario), png: chico.toDataURL('image/png') };
  }, p);

  const salida = [];
  for (const p of reales) salida.push({ nombre: p.nombre, ...(await dibujar(p)) });
  for (const { pedido, semilla } of alAzar) {
    const { png: _png, ...imagen } = await dibujar(pedido);
    const { capas } = dibujo.capasAlAzar(semilla);
    salida.push({ nombre: pedido.nombre, ...imagen, verdad: dibujo.figura(capas, 140, 140).toPolygons() });
  }
  await navegador.close();
  mkdirSync(dirname(SALIDA), { recursive: true });
  writeFileSync(SALIDA, JSON.stringify(salida));
  expect(salida).toHaveLength(reales.length + PNG + JPG);
});
