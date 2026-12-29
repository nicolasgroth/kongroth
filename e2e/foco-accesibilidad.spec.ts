/**
 * @file e2e/foco-accesibilidad.spec.ts
 * @description Comprueba la tarjeta de Foco, la vuelta desde Proyecto y la separación entre avisos y barra flotante.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { abrir, cmd, pasos, seleccionar } from './qa25a-helpers';
import { camaraQuieta, enlazarVisor } from './visor-helpers';

test.use({ locale: 'es-CL', viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('kurra-studio-layout', 'foco'));
  await abrir(page);
});

async function seleccionarCuerpo(page: Page) {
  const pieza = await cmd(page, 'create_primitive', { type: 'box', name: 'Cuerpo', width: 30,
    height: 30, depth: 30, position: [0, 15, 0] });
  await seleccionar(page, [pieza.id]);
  await expect(page.getByTestId('foco-dock')).toBeVisible();
}

test('El teclado identifica la pieza y al cerrar Proyecto recupera la tarjeta que estaba visible', async ({ page }) => {
  await seleccionarCuerpo(page);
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
    await seleccionarCuerpo(page);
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
  await seleccionarCuerpo(page);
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

// Reproducir la sonda original (30 y 20 mm, redimensionando desde 640 px) y
// el caso descrito en el informe (dos cubos de 30 mm a su altura final).
// Comparamos rectángulos sin mover la cámara: elementFromPoint atraviesa texto pasivo.
for (const [alto, lado] of [[640, 20], [720, 20], [640, 30], [720, 30]] as const) {
  test(`La barra sigue accesible con dos avisos a 1280 × ${alto} y tapa de ${lado} mm`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: lado === 20 ? 640 : alto });
    await enlazarVisor(page);
    const id = await page.evaluate(async segundo => {
      const store = (window as any).__s;
      const cubo = (name: string, x: number, size: number) => store.getState().createPrimitive('box',
        { width: size, height: size, depth: size }, { name, position: [x, size / 2, 0] });
      const pieza = await cubo('Soporte', 0, 30);
      await cubo('Tapa', 60, segundo);
      store.setState({ selectedIds: [pieza.id] });
      return pieza.id;
    }, lado);
    await camaraQuieta(page);
    await page.setViewportSize({ width: 1280, height: alto });
    await camaraQuieta(page);
    const barra = page.getByTestId('floating-action-bar');
    await expect(barra).toBeVisible();
    await expect(barra).toHaveAttribute('data-side', 'below', { timeout: 4000 });
    const toggle = page.getByTestId('protip-expand');
    const plegado = page.locator('.kura-protip-collapsed');
    if (await plegado.isVisible()) await plegado.click();
    if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
    await page.mouse.move(5, 5);
    await page.evaluate(() => {
      const s = (window as any).__s.getState();
      for (const aviso of s.toasts) s.expireToast(aviso.id);
      for (const n of [1, 2]) s.addToast('Aviso ' + n + ' ' + 'texto largo que explica un problema de la pieza y su arreglo. '.repeat(6), 'error');
    });
    const pila = page.locator('.kura-toast-stack');
    await expect(pila.locator('.kura-toast')).toHaveCount(2);
    await pila.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations === 1)
      .map(a => a.finished.catch(() => undefined))).then(() => undefined));

    for (const expandido of [false, true]) {
      if (expandido) await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', String(expandido));
      const medir = () => barra.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const avisos = document.querySelector('.kura-toast-stack')!.getBoundingClientRect();
        const consejo = document.querySelector('.kura-protip-wrap')!.getBoundingClientRect();
        const cabecera = document.querySelector('.kura-hud-top-stack')!.getBoundingClientRect();
        const solapa = (a: DOMRect, b: DOMRect) =>
          Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return {
          posicion: el.getAttribute('data-side'),
          visible: rect.width > 0 && rect.height > 0 && avisos.height > 0,
          areaTapada: solapa(rect, avisos), cabe: avisos.top >= cabecera.bottom && avisos.bottom <= consejo.top,
        };
      });
      await expect.poll(medir, { message: 'Consejo expandido = ' + expandido, timeout: 3000 })
        .toEqual({ posicion: 'below', visible: true, areaTapada: 0, cabe: true });
      await expect(pila.locator('.kura-toast')).toHaveCount(2);
      await page.screenshot({ path: info.outputPath(`avisos-${alto}-${expandido}-${lado}.png`) });
      const antes = await pasos(page);
      const texto = pila.locator('.kura-toast > span').first();
      await texto.click({ timeout: 3000 });
      expect(await pasos(page)).toBe(antes);
      expect(await page.evaluate(() => (window as any).__s.getState().selectedIds)).toEqual([id]);
      if (alto === 640 && lado === 30 && expandido) {
        const estado = page.getByTestId('layout-announcement');
        await page.keyboard.press('F8');
        await expect(estado).toHaveText('Modo Clásico activo.');
        await expect(pila.locator('.kura-toast')).toHaveCount(2);
        await page.keyboard.press('F8');
        await expect(estado).toHaveText('Modo Foco activo.');
        await expect(barra).toBeVisible();
        await expect.poll(medir, { message: 'Al volver a Foco con F8', timeout: 3000 })
          .toEqual({ posicion: 'below', visible: true, areaTapada: 0, cabe: true });
        await expect(pila.locator('.kura-toast')).toHaveCount(2);
        // Aislar el CSS de los tres estados ocultos sin cambiar la cámara ni arrastrar la pieza.
        const puntero = await barra.evaluate(el => {
          const aviso = document.querySelector<HTMLElement>('.kura-toast-stack .kura-toast')!;
          const leer = () => getComputedStyle(aviso).pointerEvents;
          const durante = (atributo: string, valor: string) => {
            const previo = el.getAttribute(atributo);
            el.setAttribute(atributo, valor);
            try { return leer(); } finally {
              if (previo === null) el.removeAttribute(atributo);
              else el.setAttribute(atributo, previo);
            }
          };
          return [leer(), durante('data-placed', 'false'), durante('data-busy', 'true'), durante('data-offscreen', 'true')];
        });
        expect(puntero).toEqual(['auto', 'none', 'none', 'none']);
        expect(await pasos(page)).toBe(antes);
        expect(await page.evaluate(() => (window as any).__s.getState().selectedIds)).toEqual([id]);
      }
    }
  });
}
