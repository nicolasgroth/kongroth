/**
 * @file e2e/visor-reposo.spec.ts
 * @description El visor descansa: con la escena quieta no dibuja ni una vez, tampoco con el reloj de tiempo trabajado corriendo,
 * al mover el ratón, escribir en un campo o abrir un menú; tras una animación vuelve al reposo enseguida; y «Dibujar el visor
 * siempre», en Ajustes, devuelve el dibujo continuo sin reiniciar. `KURA_GPU=real|software` elige con o sin tarjeta gráfica.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { abrir, cmd } from './qa25a-helpers';
import { descansar, dibujosEn, instalarSonda, navegadorDePrueba, trasMoverse } from './visor-sonda';

test.use({ ...navegadorDePrueba(), viewport: { width: 1024, height: 768 } });
test.describe.configure({ timeout: 300_000 });

const LLAVEROS = join(process.env.KURA_MODELS_DIR ?? '.eval-tmp/modelos', 'llaveros.3mf');

/** Tres piezas, sin avisos en pantalla y el visor ya en reposo. */
async function preparar(page: Page, foco: boolean): Promise<{ software: boolean; quieto: number; errores: string[] }> {
  const errores = await abrir(page);
  if (foco) await page.getByTestId('layout-switch').click();
  await expect(page.locator('.foco-spaces')).toBeVisible({ visible: foco });
  const { software } = await instalarSonda(page);
  for (const [i, x] of [-30, 0, 30].entries()) await cmd(page, 'create_primitive', { type: 'box', width: 20, height: 20, depth: 20, name: `P${i}`, position: [x, 0, 0] });
  await page.evaluate(() => (window as any).__s.getState().dismissAllToasts());
  // Un par de segundos después de crear piezas llega el diagnóstico de la malla, y eso también es un cambio de datos.
  const descanso = await descansar(page, 4500, 90_000);
  expect(descanso.descansa, 'el visor llega al reposo').toBe(true);
  return { software, quieto: software ? 5500 : 1200, errores };
}

for (const foco of [false, true]) {
  const interfaz = foco ? 'Foco' : 'Clásico';

  test(`quieto no dibuja, y lo que no se ve en el visor no lo despierta (${interfaz})`, async ({ page }) => {
    const { quieto, errores } = await preparar(page, foco);
    expect(await dibujosEn(page, quieto), 'escena quieta').toBe(0);

    const lienzo = (await page.locator('.kura-viewport-canvas canvas').boundingBox())!;
    await page.mouse.move(lienzo.x + 20, lienzo.y + lienzo.height * 0.45);
    await descansar(page, 900, 60_000);
    const mover = dibujosEn(page, quieto);
    await page.mouse.move(lienzo.x + 60, lienzo.y + lienzo.height * 0.5, { steps: 10 });
    expect(await mover, 'mover el ratón sin apretar').toBe(0);

    const importar = dibujosEn(page, quieto);
    await page.locator('.kura-import-split > button').nth(1).click();
    await expect(page.locator('.kura-import-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await importar, 'abrir y cerrar un menú').toBe(0);

    // Un «soltar» perdido, como al cambiar de ventana con el botón apretado: moverse sin botones despierta una vez, no siempre.
    // Va con un botón que los controles de cámara no atienden: con el izquierdo seguirían girando.
    await page.locator('.kura-viewport-canvas canvas').evaluate((c) => c.parentElement!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 4, buttons: 16 })));
    await page.mouse.move(lienzo.x + 20, lienzo.y + lienzo.height * 0.45, { steps: 3 });
    await descansar(page, 900, 60_000);
    const suelto = dibujosEn(page, quieto);
    await page.mouse.move(lienzo.x + 60, lienzo.y + lienzo.height * 0.5, { steps: 10 });
    expect(await suelto, 'mover el ratón tras un soltar perdido').toBe(0);
    expect(errores).toEqual([]);
  });

  test(`un minuto quieto con el reloj de tiempo trabajado corriendo (${interfaz})`, async ({ page }) => {
    await preparar(page, foco);
    const segundos = () => page.evaluate(() => (window as any).__s.getState().projectWorkSeconds as number);
    const antes = await segundos();
    // El reloj solo suma con actividad reciente: el ratón se mueve fuera del visor.
    await page.mouse.move(500, 20);
    expect(await dibujosEn(page, 60_000)).toBe(0);
    expect(await segundos(), 'el reloj corrió durante la espera').toBeGreaterThan(antes);
  });

  test(`descansa enseguida tras mover la cámara (${interfaz})`, async ({ page }) => {
    const { software } = await preparar(page, foco);
    if (software) {
      // El tope de tres dibujos vale donde uno tarda más que el medio segundo; con tres cubos caben varios en ese plazo.
      test.skip(!existsSync(LLAVEROS), 'falta llaveros.3mf en KURA_MODELS_DIR');
      const selector = page.waitForEvent('filechooser');
      await page.locator('.kura-import-split > button').first().click();
      await (await selector).setFiles(LLAVEROS);
      await page.waitForFunction(() => { const s = (window as any).__s.getState(); return s.objects.length >= 95 && !s.busyOperation; }, undefined, { timeout: 120_000 });
      await descansar(page, 6000, 90_000);
    }
    for (const vista of ['1', '3', '7', '2']) {
      await page.keyboard.press(vista);
      const descanso = await descansar(page, software ? 6000 : 1200, 90_000);
      expect(descanso.dibujos, `vista ${vista}: se dibujó`).toBeGreaterThan(1);
      const tras = await trasMoverse(page);
      if (software) expect(tras.dibujos, `vista ${vista}: dibujos después de llegar`).toBeLessThanOrEqual(3);
      else expect(tras.ms, `vista ${vista}: ms después de llegar`).toBeLessThanOrEqual(1000);
    }
  });

  test(`«Dibujar el visor siempre» vuelve al dibujo continuo sin reiniciar (${interfaz})`, async ({ page }) => {
    const { quieto, errores, software } = await preparar(page, foco);
    await page.evaluate(() => { (window as any).__misma = true; });
    const ajuste = page.getByRole('checkbox', { name: 'Dibujar el visor siempre' });
    const ajustes = (abrirlos: boolean) => page.evaluate((si) => {
      const s = (window as any).__s.getState();
      if (si) s.openSettings('appearance');
      else s.setActiveDialog(null);
    }, abrirlos);

    await ajustes(true);
    await expect(ajuste).not.toBeChecked();
    await ajuste.check();
    await ajustes(false);
    await expect(ajuste).toBeHidden();
    expect(await dibujosEn(page, quieto), 'encendido: dibuja sin que nada cambie').toBeGreaterThan(1);
    // El cubo de vistas gira según el tiempo entre dibujos: con el reloj mal puesto, la cámara avanza a pasos mínimos y no llega.
    const pose = () => page.evaluate(() => (window as any).__r3f.getState().camera.position.toArray().map((n: number) => n.toFixed(2)).join());
    const antes = await pose();
    const lienzo = (await page.locator('.kura-viewport-canvas canvas').boundingBox())!;
    await page.mouse.click(lienzo.x + lienzo.width - 62, lienzo.y + 118);
    await expect.poll(async () => {
      const una = await pose();
      await page.waitForTimeout(software ? 5000 : 300);
      return una !== antes && una === await pose();
    }, { message: 'encendido: la cámara llega a la cara elegida', timeout: software ? 90_000 : 3000 }).toBe(true);

    await ajustes(true);
    await ajuste.uncheck();
    await ajustes(false);
    await descansar(page, 2500, 90_000);
    expect(await dibujosEn(page, quieto), 'apagado: vuelve al reposo').toBe(0);
    expect(await page.evaluate(() => (window as any).__misma), 'sin recargar la página').toBe(true);
    expect(errores).toEqual([]);
  });
}
