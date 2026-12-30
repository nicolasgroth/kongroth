/**
 * @file e2e/visor-medir.spec.ts
 * @description Mediciones del visor 3D, solo a pedido (`KURA_MEDIR=imagen|reposo|menu|giro`): si dos dibujos seguidos dan la
 * misma imagen, qué datos cambian solos en un minuto, cuánto tarda en abrir Importar con 95 piezas y cuántos cuadros se
 * dibujan al girar. Escribe los números en `KURA_SALIDA`. Con `KURA_GPU=real|software` elige la tarjeta o el dibujo por software.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { abrir, cmd } from './qa25a-helpers';
import { comparar, descansar, dibujosEn, forzar, foto, instalarSonda, navegadorDePrueba } from './visor-sonda';

const QUE = (process.env.KURA_MEDIR ?? '').split(',');
const MODELOS = process.env.KURA_MODELS_DIR ?? '.eval-tmp/modelos';
const ETIQUETA = process.env.KURA_ETIQUETA ?? 'sin-etiqueta';
const SOFTWARE = process.env.KURA_GPU === 'software';
const anotar = (dato: Record<string, unknown>) => {
  const linea = JSON.stringify({ etiqueta: ETIQUETA, gpu: process.env.KURA_GPU ?? 'normal', ...dato });
  console.log(linea);
  if (process.env.KURA_SALIDA) appendFileSync(process.env.KURA_SALIDA, `${linea}\n`);
};

test.use({ ...navegadorDePrueba(), viewport: { width: 1024, height: 768 } });
test.describe.configure({ timeout: 600_000 });

async function importarLlaveros(page: Page): Promise<void> {
  const selector = page.waitForEvent('filechooser');
  await page.locator('.kura-import-split > button').first().click();
  const archivo = await selector;
  const desde = Date.now();
  await archivo.setFiles(join(MODELOS, 'llaveros.3mf'));
  await page.waitForFunction(() => {
    const s = (window as any).__s.getState();
    return s.objects.length >= 95 && !s.busyOperation;
  }, undefined, { timeout: 180_000, polling: 50 });
  anotar({ que: 'importar', ms: Date.now() - desde });
}

async function preparar(page: Page, foco: boolean): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('kura3d-recent-remember', '0'));
  await abrir(page);
  if (foco) await page.getByTestId('layout-switch').click();
  await expect(page.locator('.foco-spaces')).toBeVisible({ visible: foco });
  const entorno = await instalarSonda(page);
  if (process.env.KURA_GPU) expect(entorno.software, entorno.gpu).toBe(SOFTWARE);
}

for (const foco of [false, true]) {
  const interfaz = foco ? 'Foco' : 'Clásico';

  test(`imagen: dos dibujos seguidos son iguales (${interfaz})`, async ({ page }) => {
    test.skip(!QUE.includes('imagen'));
    await preparar(page, foco);
    const medir = async (escena: string) => {
      for (let i = 0; i < Number(process.env.KURA_VUELTAS ?? 4); i += 1) {
        await descansar(page, 500, 60_000);
        await foto(page, 'a');
        await forzar(page, 1);
        await foto(page, 'b');
        await forzar(page, 1);
        await foto(page, 'c');
        anotar({ que: 'imagen', interfaz, escena, vuelta: i, ab: await comparar(page, 'a', 'b'), bc: await comparar(page, 'b', 'c') });
      }
    };
    await medir('vacía');
    for (let i = 0; i < 3; i += 1) await cmd(page, 'create_primitive', { type: i === 1 ? 'sphere' : 'box', width: 20, height: 20, depth: 20, radius: 12, name: `P${i}`, position: [i * 30 - 30, 0, 0] });
    await medir('tres piezas');
    await page.evaluate(() => (window as any).__s.getState().clearSelection());
    await importarLlaveros(page);
    await medir('llaveros');
  });

  test(`reposo: qué cambia solo en un minuto (${interfaz})`, async ({ page }) => {
    test.skip(!QUE.includes('reposo'));
    await preparar(page, foco);
    await cmd(page, 'create_primitive', { type: 'box', width: 20, height: 20, depth: 20, name: 'Cubo', position: [0, 0, 0] });
    await page.mouse.move(500, 400);
    await descansar(page, 1000);
    // Todos los almacenes de zustand que la app ya cargó, por su archivo.
    const archivos: string[] = [];
    const recorrer = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const ruta = join(dir, n);
        if (statSync(ruta).isDirectory()) { if (n !== '__tests__') recorrer(ruta); }
        else if (/\.tsx?$/.test(n) && !/\.test\./.test(n) && /import \{[^}]*\bcreate\b[^}]*\} from '(zustand|[^']*viewportWake)'/.test(readFileSync(ruta, 'utf8'))) archivos.push('/' + ruta.replace(/\\/g, '/'));
      }
    };
    recorrer('src');
    const almacenes = await page.evaluate(async (rutas) => {
      const w = window as any;
      w.__cambios = {};
      const vistos: string[] = [];
      for (const ruta of rutas) {
        const m = await import(/* @vite-ignore */ ruta);
        for (const [nombre, v] of Object.entries<any>(m)) {
          if (typeof v !== 'function' || typeof v.subscribe !== 'function' || typeof v.getState !== 'function') continue;
          vistos.push(nombre);
          v.subscribe((a: any, b: any) => {
            for (const k of Object.keys(a)) if (!Object.is(a[k], b[k])) w.__cambios[`${nombre}.${k}`] = (w.__cambios[`${nombre}.${k}`] ?? 0) + 1;
          });
        }
      }
      return vistos;
    }, archivos);
    const fase = async (nombre: string, fn: () => Promise<void>) => {
      await page.evaluate(() => { (window as any).__cambios = {}; });
      const antes = await page.evaluate(() => (window as any).__sonda.dibujos as number);
      await fn();
      anotar({ que: 'reposo', interfaz, fase: nombre, almacenes: almacenes.length, cambios: await page.evaluate(() => (window as any).__cambios), dibujos: (await page.evaluate(() => (window as any).__sonda.dibujos as number)) - antes });
    };
    await fase('60 s quieto', () => page.waitForTimeout(60_000));
    await fase('mover el ratón por el visor y las barras', async () => {
      for (const [x, y] of [[500, 400], [520, 380], [700, 300], [300, 20], [500, 20], [20, 300], [600, 500], [512, 420]] as const) { await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(500); }
    });
    await fase('abrir y cerrar Importar', async () => {
      await page.locator('.kura-import-split > button').nth(1).click();
      await page.waitForTimeout(700);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
    });
  });

  test(`menu: abrir Importar con 95 piezas (${interfaz})`, async ({ page }) => {
    test.skip(!QUE.includes('menu'));
    await preparar(page, foco);
    await importarLlaveros(page);
    // Sin tarjeta un dibujo dura unos 1,8 s: una espera más corta que eso daría por quieto un visor que está dibujando.
    await descansar(page, SOFTWARE ? 6000 : 1500, 40_000);
    await page.evaluate(() => {
      const w = window as any;
      document.querySelector('.kura-import-popover')!.addEventListener('beforetoggle', (e: any) => {
        if (e.newState !== 'open') return;
        const inicio = performance.now();
        w.__apertura = new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(() => ok(performance.now() - inicio))); });
      });
    });
    const boton = page.locator('.kura-import-split > button').nth(1);
    const menu = page.locator('.kura-import-popover');
    for (let i = 0; i < Number(process.env.KURA_VUELTAS ?? 4); i += 1) {
      const enReposo = await dibujosEn(page, SOFTWARE ? 5500 : 1200);
      const caja = (await boton.boundingBox())!;
      const desde = Date.now();
      await page.mouse.click(caja.x + caja.width / 2, caja.y + caja.height / 2);
      await menu.waitFor({ state: 'visible' });
      const visibleMs = Date.now() - desde;
      const dobleRafMs = await page.evaluate(() => (window as any).__apertura as Promise<number>);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      anotar({ que: 'menu', interfaz, vuelta: i, enReposo, visibleMs, dobleRafMs: +dobleRafMs.toFixed(1) });
    }
  });

  test(`giro: cuadros dibujados al girar con 95 piezas (${interfaz})`, async ({ page }) => {
    test.skip(!QUE.includes('giro'));
    await preparar(page, foco);
    await importarLlaveros(page);
    await page.evaluate(() => (window as any).__s.getState().clearSelection());
    await descansar(page, 1500, 90_000);
    const caja = (await page.locator('.kura-viewport-canvas canvas').boundingBox())!;
    const [x, y] = [caja.x + caja.width * 0.3, caja.y + caja.height * 0.8];
    for (let i = 0; i < Number(process.env.KURA_VUELTAS ?? 4); i += 1) {
      await page.mouse.move(x, y);
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(800);
      // El giro se mueve desde la página, al ritmo del navegador, para no medir la automatización.
      const dato = await page.evaluate(async ([px, py]) => {
        const w = window as any;
        const lienzo = w.__sonda.gl.domElement as HTMLCanvasElement;
        const enviar = (tipo: string, cx: number, cy: number, buttons: number) => lienzo.dispatchEvent(new PointerEvent(tipo, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: tipo === 'pointermove' ? -1 : 0, buttons, clientX: cx, clientY: cy }));
        lienzo.setPointerCapture = () => undefined;
        lienzo.releasePointerCapture = () => undefined;
        const antes = w.__sonda.dibujos;
        const inicio = performance.now();
        let cuadros = 0;
        enviar('pointerdown', px, py, 1);
        while (performance.now() - inicio < 2000) {
          await new Promise((ok) => requestAnimationFrame(ok));
          cuadros += 1;
          enviar('pointermove', px + Math.sin(cuadros / 12) * 80, py, 1);
        }
        const ms = performance.now() - inicio;
        const dibujados = w.__sonda.dibujos - antes;
        enviar('pointerup', px, py, 0);
        return { cuadros, dibujados, ms };
      }, [x, y] as const);
      await page.waitForTimeout(1500);
      anotar({ que: 'giro', interfaz, vuelta: i, ...dato, porSegundo: +(dato.dibujados * 1000 / dato.ms).toFixed(1) });
    }
  });
}
