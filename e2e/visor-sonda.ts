/**
 * @file e2e/visor-sonda.ts
 * @description Sonda del visor 3D para las pruebas de pantalla atrasada y las mediciones de dibujo. Cuenta los dibujos de la
 * escena al lienzo, espera a que el visor descanse, guarda lo que se ve (imagen del lienzo, barra flotante, rótulos y
 * piezas fuera de vista), obliga a dibujar de nuevo y compara. Leer la imagen no despierta al visor: el lienzo conserva
 * la última (`preserveDrawingBuffer`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import type { Page } from '@playwright/test';
import { enlazarVisor } from './visor-helpers';

/**
 * Margen entre dos dibujos de la misma escena, medido en `main` el 29-dic-2026 antes de cambiar el visor. Por software la
 * imagen es idéntica. Con una GTX 1080 Ti varían los bordes suavizados: hasta 99 puntos y 14 de 255 con 95 piezas. Con
 * tarjeta un punto cuenta si algún canal cambia más de `CANAL`, y la pantalla está atrasada con más de `PUNTOS`.
 */
export const MARGEN = { CANAL: 24, PUNTOS: 20 } as const;

/** Diferencia entre dos fotos: puntos distintos (y los que pasan el margen), mayor diferencia de un canal, su caja y qué cambió fuera del lienzo. */
export interface Diferencia {
  puntos: number;
  sobreMargen: number;
  maximo: number;
  caja: [number, number, number, number] | null;
  aparte: string[];
}

export interface Entorno {
  gpu: string;
  software: boolean;
  modo: string;
  lienzo: [number, number];
}

/**
 * Argumentos y canal del navegador. `KURA_GPU=real` usa la tarjeta del equipo sin ventana (Edge); `KURA_GPU=software`
 * dibuja por software. Sin la variable, el navegador de siempre.
 */
export function navegadorDePrueba(): { channel?: string; launchOptions?: { args: string[] } } {
  const gpu = process.env.KURA_GPU;
  if (gpu === 'real') return { channel: 'msedge', launchOptions: { args: ['--enable-gpu'] } };
  if (gpu === 'software') return { channel: 'msedge', launchOptions: { args: ['--enable-gpu', '--use-angle=swiftshader'] } };
  return {};
}

/** Deja la sonda en `window.__sonda` para el lienzo montado ahora. Se vuelve a instalar si el lienzo cambia. */
export async function instalarSonda(page: Page): Promise<Entorno> {
  await enlazarVisor(page);
  return page.evaluate(async () => {
    const w = window as any;
    const st = () => w.__r3f.getState();
    const { gl } = st();
    const { useOffscreenPieces } = await import('/src/store/offscreenPieces.ts');
    const dormir = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
    if (w.__sonda?.gl !== gl) {
      const s: any = { gl, dibujos: 0, ultimo: performance.now(), marcas: [] as number[], fotos: new Map<string, any>(), camara: '', movida: { ms: 0, dibujos: 0 } };
      const original = gl.render;
      gl.render = function (...args: any[]) {
        const alLienzo = args[0] === st().scene && !gl.getRenderTarget();
        const r = original.apply(this, args);
        if (alLienzo) {
          s.dibujos += 1;
          s.ultimo = performance.now();
          s.marcas.push(s.ultimo);
          // Último dibujo en que la cámara se movió: desde ahí se cuenta cuánto tarda en descansar.
          const ahora = camara();
          if (ahora !== s.camara) { s.camara = ahora; s.movida = { ms: s.ultimo, dibujos: s.dibujos }; }
          if (s.marcas.length > 5000) s.marcas.splice(0, 2500);
        }
        return r;
      };
      const camara = () => {
        const { camera, size } = st();
        return [...camera.position.toArray(), ...camera.quaternion.toArray(), size.width, size.height].map((n: number) => n.toFixed(5)).join();
      };
      /** Sin dibujos durante `quietoMs`; con dibujo continuo, la cámara quieta ese tiempo. */
      s.descansar = async (quietoMs = 700, topeMs = 20_000) => {
        const inicio = performance.now();
        const antes = s.dibujos;
        let previa = camara();
        let desde = inicio;
        while (performance.now() - inicio < topeMs) {
          await dormir(40);
          const ahora = performance.now();
          if (st().frameloop === 'always') {
            const actual = camara();
            if (actual !== previa) { previa = actual; desde = ahora; }
            if (ahora - desde >= quietoMs) return { descansa: false, ms: ahora - inicio, dibujos: s.dibujos - antes };
          } else if (ahora - Math.max(s.ultimo, inicio) >= quietoMs) {
            return { descansa: true, ms: s.ultimo - inicio, dibujos: s.dibujos - antes };
          }
        }
        return { descansa: false, ms: topeMs, dibujos: s.dibujos - antes };
      };
      /** Obliga a dibujar `n` veces más, de a una. */
      s.forzar = async (n = 2, topeMs = 20_000) => {
        for (let i = 0; i < n; i += 1) {
          const antes = s.dibujos;
          const limite = performance.now() + topeMs;
          st().invalidate();
          while (s.dibujos === antes) {
            if (performance.now() > limite) throw new Error('El visor no volvió a dibujar');
            await dormir(8);
          }
        }
      };
      s.foto = (nombre: string) => {
        const c = gl.domElement as HTMLCanvasElement;
        const copia = document.createElement('canvas');
        copia.width = c.width;
        copia.height = c.height;
        const ctx = copia.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(c, 0, 0);
        const barra = document.querySelector<HTMLElement>('.kura-floating-bar');
        const rotulos = [...document.querySelectorAll<HTMLElement>('.kura-split-label')].map((e) =>
          e.style.display === 'none' ? `${e.dataset.labelId}:oculto` : `${e.dataset.labelId}:${e.textContent}:${e.style.visibility}:${e.style.transform}`);
        const aparte: Record<string, string> = {
          barra: barra ? [barra.dataset.busy, barra.dataset.offscreen, barra.dataset.placed, barra.dataset.side, barra.style.transform].join('|') : 'sin barra',
          rotulos: rotulos.join('\n'),
          fuera: [...useOffscreenPieces.getState().ids].join(),
        };
        s.fotos.set(nombre, { ancho: c.width, alto: c.height, datos: ctx.getImageData(0, 0, c.width, c.height).data, aparte, copia });
      };
      s.comparar = (a: string, b: string, canal: number) => {
        const x = s.fotos.get(a);
        const y = s.fotos.get(b);
        const aparte = Object.keys(x.aparte).filter((k) => x.aparte[k] !== y.aparte[k]).map((k) => `${k}: «${x.aparte[k]}» → «${y.aparte[k]}»`);
        if (x.ancho !== y.ancho || x.alto !== y.alto) return { puntos: -1, sobreMargen: 1e9, maximo: 255, caja: null, aparte };
        let puntos = 0, sobreMargen = 0, maximo = 0, x0 = x.ancho, y0 = x.alto, x1 = -1, y1 = -1;
        for (let i = 0; i < x.datos.length; i += 4) {
          const d = Math.max(Math.abs(x.datos[i] - y.datos[i]), Math.abs(x.datos[i + 1] - y.datos[i + 1]), Math.abs(x.datos[i + 2] - y.datos[i + 2]), Math.abs(x.datos[i + 3] - y.datos[i + 3]));
          if (d === 0) continue;
          if (d > maximo) maximo = d;
          puntos += 1;
          if (d <= canal) continue;
          sobreMargen += 1;
          const px = (i / 4) % x.ancho, py = Math.floor(i / 4 / x.ancho);
          if (px < x0) x0 = px;
          if (px > x1) x1 = px;
          if (py < y0) y0 = py;
          if (py > y1) y1 = py;
        }
        return { puntos, sobreMargen, maximo, caja: sobreMargen ? [x0, y0, x1, y1] : null, aparte };
      };
      s.png = (nombre: string) => s.fotos.get(nombre).copia.toDataURL('image/png');
      w.__sonda = s;
    }
    const ctx = gl.getContext();
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
    return { gpu, software: /SwiftShader/i.test(gpu), modo: st().frameloop, lienzo: [ctx.drawingBufferWidth, ctx.drawingBufferHeight] as [number, number] };
  });
}

export interface Descanso { descansa: boolean; ms: number; dibujos: number }

export const descansar = (page: Page, quietoMs = 700, topeMs = 20_000): Promise<Descanso> =>
  page.evaluate(([q, t]) => (window as any).__sonda.descansar(q, t), [quietoMs, topeMs] as const);

export const forzar = (page: Page, n = 2): Promise<void> => page.evaluate((k) => (window as any).__sonda.forzar(k), n);

export const foto = (page: Page, nombre: string): Promise<void> => page.evaluate((n) => (window as any).__sonda.foto(n), nombre);

export const comparar = (page: Page, a: string, b: string, software = false): Promise<Diferencia> =>
  page.evaluate(([x, y, c]) => (window as any).__sonda.comparar(x, y, c), [a, b, software ? 0 : MARGEN.CANAL] as const);

/** ¿La diferencia pasa el margen (o cambió algo fuera del lienzo)? */
export const atrasada = (d: Diferencia, software = false): boolean => d.aparte.length > 0 || d.sobreMargen > (software ? 0 : MARGEN.PUNTOS);

/** Desde el último dibujo en que se movió la cámara hasta el último dibujo de todos: tiempo y cuántos hubo. */
export const trasMoverse = (page: Page): Promise<{ ms: number; dibujos: number }> =>
  page.evaluate(() => { const s = (window as any).__sonda; return { ms: s.ultimo - s.movida.ms, dibujos: s.dibujos - s.movida.dibujos }; });

export const dibujos = (page: Page): Promise<number> => page.evaluate(() => (window as any).__sonda.dibujos as number);

export const png = async (page: Page, nombre: string): Promise<Buffer> =>
  Buffer.from((await page.evaluate((n) => (window as any).__sonda.png(n) as string, nombre)).split(',')[1], 'base64');

/** Cuántos dibujos hay en `ms` sin tocar nada. */
export async function dibujosEn(page: Page, ms: number): Promise<number> {
  const antes = await dibujos(page);
  await page.waitForTimeout(ms);
  return (await dibujos(page)) - antes;
}
