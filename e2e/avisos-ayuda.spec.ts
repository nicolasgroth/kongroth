/**
 * @file e2e/avisos-ayuda.spec.ts
 * @description Avisos y ayuda en Clásico y Foco: la primera pieza importada más grande que la cama avisa una vez; la pila
 * de avisos conserva el desplazamiento; la ayuda no reaparece bajo el cursor quieto tras un Esc; y cada paso repetido
 * conserva su «Deshacer» en Mensajes.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { cmd, pasos, seleccionar } from './qa25a-helpers';
import { preparar, type Disposicion } from './qa29-foco-helpers';
import { importarStl, stlCubes } from './ux-escena-helpers';
import { enlazarVisor, ponerCamara } from './visor-helpers';

const DISPOSICIONES: Disposicion[] = ['clasico', 'foco'];
const estado = <T,>(page: Page, leer: string) => page.evaluate((f) => new Function('s', `return ${f}`)((window as any).__s.getState()), leer) as Promise<T>;

for (const disposicion of DISPOSICIONES) {
  test.describe(disposicion, () => {
    test('la primera pieza importada más grande que la cama queda centrada y avisa una vez', async ({ page }) => {
      const errores = await preparar(page, disposicion, false);
      await importarStl(page, 'grande.stl', stlCubes([[0, 0, 0]], 400));
      await expect.poll(() => estado<number>(page, 's.objects.length'), { timeout: 20_000 }).toBe(1);
      const aviso = page.locator('.kura-toast.warning', { hasText: 'no cabe en la cama' });
      await expect(aviso).toHaveCount(1);
      await expect(aviso).toContainText('400 × 400 mm');
      expect(await estado<number[]>(page, 's.objects[0].position')).toEqual([0, 0, 0]);
      expect(await estado<number>(page, "s.toastHistory.filter((x) => x.text.includes('no cabe en la cama')).length")).toBe(1);
      expect(errores).toEqual([]);
    });

    test('una primera pieza que cabe no avisa', async ({ page }) => {
      await preparar(page, disposicion, false);
      await importarStl(page, 'chica.stl', stlCubes([[0, 0, 0]], 40));
      await expect.poll(() => estado<number>(page, 's.objects.length'), { timeout: 20_000 }).toBe(1);
      await expect(page.locator('.kura-toast', { hasText: 'Importado' })).toBeVisible();
      expect(await estado<number>(page, "s.toastHistory.filter((x) => x.kind === 'warning').length")).toBe(0);
    });

    test('Espejar X dos veces: en Mensajes cada paso conserva su «Deshacer»', async ({ page }) => {
      await preparar(page, disposicion);
      const antes = await pasos(page);
      const id = await estado<string>(page, 's.objects[0].id');
      for (let i = 0; i < 2; i += 1) await page.evaluate((pieza) => (window as any).__s.getState().mirrorObject(pieza, 'x'), id);
      await page.locator('.kura-toast').getByRole('button', { name: 'Deshacer' }).click();
      await expect.poll(() => pasos(page)).toBe(antes + 1);
      await page.locator('.kura-toast-center-btn.is-info').click();
      const filas = page.locator('.kura-toast-center-panel li', { hasText: 'eje X' }).filter({ hasNotText: 'Deshecho' });
      await expect(filas).toHaveCount(2);
      await expect(filas.nth(0).getByText('Ya se aplicó')).toBeVisible();
      const primero = filas.nth(1).getByRole('button', { name: 'Deshacer' });
      await expect(primero).toBeEnabled();
      await primero.click();
      await expect.poll(() => pasos(page)).toBe(antes);
    });

    test('tras cerrar un panel con Esc, la ayuda no sale con el cursor quieto y vuelve al moverlo', async ({ page }) => {
      await preparar(page, disposicion);
      const boton = page.locator('[data-help]').filter({ visible: true }).first();
      const caja = (await boton.boundingBox())!;
      const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
      // Un velo encima del control: al quitarlo, el control «aparece» bajo el cursor sin que nadie lo mueva.
      await page.evaluate(() => {
        const velo = document.createElement('div');
        velo.id = 'velo';
        velo.style.cssText = 'position:fixed;inset:0;z-index:99999';
        document.body.append(velo);
      });
      await page.mouse.move(x, y);
      await page.keyboard.press('Escape');
      await page.evaluate(() => document.getElementById('velo')!.remove());
      await page.waitForTimeout(900);
      const ayuda = page.locator('.kura-help-tooltip');
      await expect(ayuda).toHaveCount(0);
      await page.mouse.move(x + 2, y);
      await expect(ayuda).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(ayuda).toHaveCount(0);
    });
  });
}

test('foco: Esc cierra el Inspector y, con el ratón quieto, el siguiente Esc sale del grupo', async ({ page }) => {
  await preparar(page, 'foco', false);
  const a = await cmd(page, 'create_primitive', { type: 'box', name: 'A', position: [-25, 0, 0] });
  const b = await cmd(page, 'create_primitive', { type: 'box', name: 'B', position: [25, 0, 0] });
  await seleccionar(page, [a.id, b.id]);
  await page.keyboard.press('Control+g');
  await page.keyboard.press('n');
  await expect.poll(() => estado(page, 's.groupContextId')).toBeTruthy();
  const ficha = page.locator('.foco-dock .foco-more');
  await ficha.click();
  await expect(page.locator('#kura-inspector-panel .kura-ctx-heading')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(ficha).toBeFocused();
  // Más que lo que tarda en salir la ayuda del control que quedó bajo el cursor.
  await page.waitForTimeout(900);
  await expect(page.locator('.kura-help-tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect.poll(() => estado(page, 's.groupContextId')).toBeNull();
});

test('foco: la rueda y el teclado llegan al final de la pila de avisos y la posición se conserva', async ({ page }) => {
  await preparar(page, 'foco', false);
  await enlazarVisor(page);
  await page.setViewportSize({ width: 1280, height: 640 });
  const pieza = await cmd(page, 'create_primitive', { type: 'box', name: 'Soporte', width: 30, depth: 30, height: 30, position: [0, 0, 0] });
  await seleccionar(page, [pieza.id]);
  const plegado = page.locator('.kura-protip-collapsed');
  if (await plegado.isVisible()) await plegado.click();
  const consejo = page.getByTestId('protip-expand');
  if ((await consejo.getAttribute('aria-expanded')) !== 'true') await consejo.click();
  const avisar = (n: number) => page.evaluate((i) => (window as any).__s.getState().addToast(
    `Aviso ${i} ${'texto largo que explica un problema de la pieza y su arreglo. '.repeat(6)}`, 'error', { label: 'Reparar todas las mallas abiertas', run: () => {} }), n);
  await avisar(1);
  await avisar(2);
  // La barra flotante queda a media altura: ni sobre ella ni debajo caben los dos avisos enteros.
  await ponerCamara(page, [100, 120, 330], [0, -90, 0]);
  const pila = page.locator('.kura-toast-stack');
  const barra = page.getByTestId('floating-action-bar');
  await expect(barra).toBeVisible();
  const falta = () => pila.evaluate((el) => Math.round(el.scrollHeight - el.clientHeight - el.scrollTop));
  const arriba = () => pila.evaluate((el) => Math.round(el.scrollTop));
  await expect.poll(falta, { message: 'los avisos no caben enteros' }).toBeGreaterThan(4);
  const separadas = async () => {
    const [a, b] = [(await pila.boundingBox())!, (await barra.boundingBox())!];
    return a.y + a.height <= b.y || b.y + b.height <= a.y;
  };
  expect(await separadas()).toBe(true);

  const caja = (await pila.boundingBox())!;
  await page.mouse.move(caja.x + caja.width / 3, caja.y + caja.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(falta).toBeLessThanOrEqual(1);
  await page.waitForTimeout(700);
  expect(await falta(), 'la posición se conserva').toBeLessThanOrEqual(1);
  // Mover un poco la cámara vuelve a medir la pila: los avisos son los mismos y no se pierde el lugar.
  const antes = await arriba();
  await ponerCamara(page, [104, 120, 330], [0, -90, 0]);
  expect(Math.abs((await arriba()) - antes)).toBeLessThanOrEqual(2);
  expect(await separadas()).toBe(true);

  await page.mouse.wheel(0, -400);
  await expect.poll(arriba).toBe(0);
  await pila.getByRole('button', { name: 'Cerrar' }).first().focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('End');
  await expect.poll(falta).toBeLessThanOrEqual(1);
  await page.waitForTimeout(500);
  expect(await falta()).toBeLessThanOrEqual(1);

  // Un aviso nuevo sí vuelve al inicio, que es donde sale.
  await avisar(3);
  await expect(pila.locator('.kura-toast').first()).toContainText('Aviso 3');
  await expect.poll(arriba).toBe(0);
});
