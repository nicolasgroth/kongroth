/**
 * @file e2e/foco-accesibilidad.spec.ts
 * @description Comprueba la tarjeta de Foco, la vuelta desde Proyecto y la separación entre avisos y barra flotante.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test } from '@playwright/test';
import { abrir, cmd, pasos, seleccionar } from './qa25a-helpers';
import { camaraQuieta, enlazarVisor } from './visor-helpers';

test.use({ locale: 'es-CL', viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kurra-studio-layout', 'foco'));
  await abrir(page);
  const pieza = await cmd(page, 'create_primitive', { type: 'box', name: 'Cuerpo', width: 30,
    height: 30, depth: 30, position: [0, 15, 0] });
  await seleccionar(page, [pieza.id]);
  await expect(page.getByTestId('foco-dock')).toBeVisible();
});

test('El teclado identifica la pieza y al cerrar Proyecto recupera la tarjeta que estaba visible', async ({ page }) => {
  const tarjeta = page.getByTestId('foco-dock');
  const antes = await pasos(page);
  await expect(tarjeta.locator('.foco-name')).toHaveAttribute('aria-keyshortcuts', 'F2');
  await expect(tarjeta.locator('.foco-name')).toHaveAccessibleName(/Cuerpo.*Renombrar/);
  await expect(tarjeta.locator('.foco-counter')).toHaveAccessibleName(/Pieza.*Lista de piezas/);
  await page.keyboard.press('m');
  await expect(tarjeta).toBeFocused();
  await expect(tarjeta).toHaveCSS('outline-style', 'solid');
  const proyecto = page.locator('.kura-topbar .kura-project-trigger');
  await proyecto.click();
  const panel = page.locator('#kura-inspector-panel');
  await expect(panel).toHaveAttribute('data-context', 'project');
  await expect(panel.locator('.kura-ctx-heading')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(proyecto).toBeFocused();
  await expect(tarjeta).toBeVisible();
  await expect(panel).toBeHidden();
  expect(await pasos(page)).toBe(antes);

  await page.evaluate(() => {
    const s = (window as any).__s.getState();
    s.updateObjectMeta(s.selectedIds[0], { locked: true });
  });
  const nombre = tarjeta.locator('.foco-name');
  await expect(nombre).toBeDisabled();
  await expect(nombre).not.toHaveAttribute('aria-keyshortcuts', 'F2');
  await expect(nombre).toHaveAccessibleName(/Cuerpo.*bloquead/i);
});

for (const largo of [false, true]) {
  test(`Dos avisos ${largo ? 'largos' : 'cortos'} dejan libre la barra flotante de Foco`, async ({ page }) => {
    await page.keyboard.press('s');
    await enlazarVisor(page);
    await camaraQuieta(page);
    // Encuadrar la pieza en la zona inferior sin modificar el modelo. Con el margen
    // fijo los avisos largos se superponían unos 13 px al primer botón.
    await page.evaluate(() => {
      const { camera, controls } = (window as any).__r3f.getState();
      camera.position.y += 52;
      controls.target.y += 52;
      controls.update();
    });
    await camaraQuieta(page);
    await page.evaluate(mas => {
      const s = (window as any).__s.getState();
      const texto = mas
        ? 'Aviso de prueba con un texto bastante más largo, de los que ocupan varias líneas en un visor angosto y dejan menos sitio'
        : 'Aviso de prueba algo largo para ocupar espacio';
      s.addToast(texto + ' (1)', 'error');
      s.addToast(texto + ' (2)', 'error');
    }, largo);
    await expect(page.locator('.kura-toast')).toHaveCount(2);
    const barra = page.getByTestId('floating-action-bar');
    await expect(barra).toBeVisible();
    // Esperar el fin de la animación de entrada antes de medir ambos avisos.
    await page.locator('.kura-toast-stack').evaluate(el =>
      Promise.all(el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations === 1)
        .map(a => a.finished.catch(() => undefined))).then(() => undefined));
    const zonas = await barra.evaluate(el => {
      const pila = document.querySelector('.kura-toast-stack')!.getBoundingClientRect();
      const consejo = document.querySelector('.kura-protip-wrap')!.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const tapados = Array.from(el.querySelectorAll('button')).filter(b => {
        const r = b.getBoundingClientRect();
        return r.width && !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }).map(b => b.getAttribute('aria-label'));
      return { barra: pila.top - rect.bottom, consejo: consejo.top - pila.bottom, tapados };
    });
    expect(zonas.tapados).toEqual([]);
    expect(zonas.barra, JSON.stringify(zonas)).toBeGreaterThanOrEqual(0);
    expect(zonas.consejo, JSON.stringify(zonas)).toBeGreaterThanOrEqual(0);
    await expect(page.locator('.kura-toast')).toHaveCount(2);
  });
}

test('La pila respeta el área de vista en una ventana baja con el Consejo expandido', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  const plegado = page.locator('.kura-protip-collapsed');
  if (await plegado.isVisible()) await plegado.click();
  const expandir = page.getByTestId('protip-expand');
  await expandir.click();
  await expect(expandir).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => {
    const s = (window as any).__s.getState();
    for (const n of [1, 2]) s.addToast(n + ' ' + 'Mensaje largo de prueba. '.repeat(32), 'error');
  });
  await expect(page.locator('.kura-toast')).toHaveCount(2);
  await expect.poll(() => page.locator('.kura-toast-stack').evaluate(el => {
    const pila = el.getBoundingClientRect();
    const arriba = document.querySelector('.kura-hud-top-stack')!.getBoundingClientRect();
    const consejo = document.querySelector('.kura-protip-wrap')!.getBoundingClientRect();
    return pila.height > 0 && pila.top >= arriba.bottom && pila.bottom <= consejo.top;
  })).toBe(true);
});
