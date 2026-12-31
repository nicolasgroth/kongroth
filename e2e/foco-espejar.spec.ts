/**
 * @file e2e/foco-espejar.spec.ts
 * @description Comprueba el espejo por eje y su reversión en ambos diseños.
 * Incluye el aviso de cada eje y la vigencia de «Deshacer» al cambiar de disposición.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { abrir, importarStl, stlCubes } from './ux-escena-helpers';

test.use({ locale: 'es-CL', viewport: { width: 1024, height: 768 } });

async function snapshot(page: Page) {
  return page.evaluate(() => {
    const s = (window as any).__s.getState();
    const o = s.objects[0];
    return {
      positions: Array.from(o.mesh.positions as Float32Array),
      indices: Array.from(o.mesh.indices as Uint32Array),
      id: o.id, selectedIds: s.selectedIds, position: o.position, rotation: o.rotation, scale: o.scale, history: s.past.length,
    };
  });
}

async function preparar(page: Page, foco: boolean) {
  await abrir(page);
  // El estado inicial puede venir de la URL de desarrollo. Comprobar lo que se está usando.
  const espacios = page.locator('.foco-spaces');
  if ((await espacios.isVisible()) !== foco) await page.getByTestId('layout-switch').click();
  await expect(espacios).toBeVisible({ visible: foco });
  // Una sola malla con una distribución asimétrica en todos los planos.
  const stl = stlCubes([[-12, 0, 0], [15, 23, 8], [4, 12, -15]], 6);
  await importarStl(page, 'ejes.stl', stl);
  await expect(page.getByTestId('status-count')).toHaveText(/^1 /);
  const before = await snapshot(page);
  await page.keyboard.press('s');
  const panel = foco ? page.getByTestId('foco-transform') : page.locator('#kura-inspector-panel');
  await expect(panel).toBeVisible();
  if (foco) {
    const mirror = panel.getByRole('group', { name: 'Espejar malla' });
    await expect(mirror.getByText('Espejar malla', { exact: true })).toBeVisible();
    await expect(mirror.getByRole('button')).toHaveCount(3);
  }
  return { panel, before };
}

const textoEje = (axis: string) => 'Objeto espejado en eje ' + axis;
const deshacer = { name: 'Deshacer', exact: true };

for (const modo of ['Clásico', 'Foco']) test(`${modo} a 1024 px permite espejar cada eje y deshacer desde su aviso`, async ({ page }) => {
  const { panel, before } = await preparar(page, modo === 'Foco');
  // La altura de la escena interna se guarda en Y. La interfaz la presenta en Z.
  for (const [axis, component] of [['X', 0], ['Y', 2], ['Z', 1]] as const) {
    const button = panel.getByTitle('Espejar ' + axis, { exact: true });
    await expect(button).toBeEnabled();
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 0.95 });
    await button.click();
    const after = await snapshot(page);
    expect(after.history).toBe(before.history + 1);
    expect(after.scale).toEqual(before.scale);
    // Al apoyarse sobre la cama, la malla se refleja en el centro de sus límites locales.
    const coords = before.positions.filter((_, i) => i % 3 === component);
    const twiceCenter = Math.max(...coords) + Math.min(...coords);
    expect(after.positions).toHaveLength(before.positions.length);
    before.positions.forEach((v, i) => {
      expect(after.positions[i]).toBeCloseTo(i % 3 === component ? twiceCenter - v : v, 5);
    });
    const aviso = page.locator('.kura-toast').filter({ hasText: textoEje(axis) });
    await aviso.getByRole('button', deshacer).click({ timeout: 5000 });
    expect(await snapshot(page)).toEqual(before);
  }
});

for (const inicio of ['Foco', 'Clásico']) test(`F8 desde ${inicio} conserva el paso de cada mensaje de Espejar`, async ({ page }) => {
  const foco = inicio === 'Foco';
  const otro = foco ? 'Clásico' : 'Foco';
  const { panel } = await preparar(page, foco);
  await page.evaluate(() => {
    const s = (window as any).__s.getState();
    s.setObjectTransform(s.objects[0].id, { rotation: [0, Math.PI / 6, 0] }, true);
  });
  const before = await snapshot(page);
  expect(before.rotation[1]).toBeCloseTo(Math.PI / 6);
  const aviso = (axis: string) => page.locator('.kura-toast').filter({ hasText: textoEje(axis) });
  const vigente = async (axis: string) => {
    const boton = aviso(axis).getByRole('button', deshacer);
    await expect(boton).toBeVisible();
    await expect(boton).toBeEnabled();
  };
  const espacios = page.locator('.foco-spaces');
  const centro = page.getByTestId('toast-center');
  const mensajes = centro.locator('[data-bucket="info"]');
  const paso = (axis: string) => centro.locator('[data-entry-id]').filter({ hasText: textoEje(axis) })
    .getByRole('button', deshacer);
  await panel.getByTitle('Espejar X', { exact: true }).click();
  const trasX = await snapshot(page);
  expect(trasX.history).toBe(before.history + 1);
  await vigente('X');
  await panel.getByTitle('Espejar Y', { exact: true }).click();
  const trasY = await snapshot(page);
  expect(trasY.history).toBe(before.history + 2);

  await test.step("Solo Y permite deshacer tras F8", async () => {
    await page.keyboard.press('F8');
    await expect(page.getByTestId('layout-announcement')).toHaveText(`Modo ${otro} activo.`);
    await expect(espacios).toBeVisible({ visible: !foco });
    await vigente('Y');
    // El aviso anterior sale de la pila. Su entrada sigue en Mensajes, sin acción.
    await expect(aviso('X')).toHaveCount(0);
    await mensajes.click();
    await expect(paso('X')).toBeDisabled();
    await expect(paso('Y')).toBeEnabled();
    expect(await snapshot(page)).toEqual(trasY);
    await paso('Y').click();
    expect(await snapshot(page)).toEqual(trasX);
  });
  await test.step("Recuperar X, deshacer y rehacer ambos pasos", async () => {
    await page.keyboard.press('F8');
    await expect(page.getByTestId('layout-announcement')).toHaveText(`Modo ${inicio} activo.`);
    await expect(espacios).toBeVisible({ visible: foco });
    await mensajes.click();
    await expect(paso('Y')).toBeDisabled();
    await expect(paso('X')).toBeEnabled();
    await paso('X').click();
    expect(await snapshot(page)).toEqual(before);
    await page.keyboard.press('Control+Shift+Z');
    expect(await snapshot(page)).toEqual(trasX);
    await page.keyboard.press('Control+Shift+Z');
    expect(await snapshot(page)).toEqual(trasY);
  });
  await test.step("Sustituir Y por Z en la misma posición del historial", async () => {
    // Tras rehacer, el mismo paso vuelve a estar disponible. Sustituirlo por Z
    // ocupa el mismo lugar en el historial, pero no debe reactivar el aviso de Y.
    await mensajes.click();
    await expect(paso('Y')).toBeEnabled();
    await paso('Y').click();
    expect(await snapshot(page)).toEqual(trasX);
    await page.keyboard.press('s');
    await panel.getByTitle('Espejar Z', { exact: true }).click({ timeout: 5000 });
    const trasZ = await snapshot(page);
    expect(trasZ.history).toBe(trasY.history);
    expect(trasZ.positions).not.toEqual(trasY.positions);
    await vigente('Z');
    await expect(aviso('Y')).toHaveCount(0);
    await mensajes.click();
    await expect(paso('Y')).toBeDisabled();
    await expect(paso('Z')).toBeEnabled();
    await paso('Z').click();
    expect(await snapshot(page)).toEqual(trasX);
  });
});
