/**
 * @file e2e/simplificar-hilo-fino.spec.ts
 * @description El panel Simplificar muestra la desviación real de un hilo finísimo eliminado: dos cubos unidos por un
 * hilo de 0,001 mm de ancho y 0,6 mm de largo. «Por cantidad» lo quita e informa 0,3 mm (la mitad de su largo), y «Por
 * tolerancia» a 0,21 mm entrega algo que no se pasa de lo pedido.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { itemAccion } from './acciones-helpers';
import { abrir, cmd, libre, seleccionar } from './qa25a-helpers';

const seccion = (page: Page) => page.locator('.kura-simplify-section');
const triangulos = (page: Page) => page.evaluate(() => (window as any).__s.getState().objects[0].mesh.indices.length / 3);

/** Deja en la escena la pieza del hilo (la malla de las pruebas del motor) y abre el panel. */
async function abrirConHilo(page: Page): Promise<string[]> {
  const errs = await abrir(page);
  const pieza = await cmd(page, 'create_primitive', { type: 'box', width: 10, depth: 10, height: 10, name: 'Hilo' });
  await page.evaluate(async (id) => {
    const { threadedCubes } = await import('/src/engine/__tests__/simplifyThinMeshes.ts' as string);
    const { computeMeshStats } = await import('/src/engine/index.ts' as string);
    const mesh = await threadedCubes(0.6, 0.001);
    const s = (window as any).__s;
    s.setState({ objects: s.getState().objects.map((o: any) => (o.id === id ? { ...o, mesh, stats: computeMeshStats(mesh) } : o)) });
  }, pieza.id);
  await seleccionar(page, [pieza.id]);
  await (await itemAccion(page, 'Simplificar…')).click();
  await expect(seccion(page)).toBeVisible();
  return errs;
}

test('por cantidad: quitar el hilo se informa con la mitad de su largo', async ({ page }) => {
  const errs = await abrirConHilo(page);
  expect(await triangulos(page)).toBe(44);
  await seccion(page).locator('select').first().selectOption('target');
  await page.getByRole('spinbutton', { name: 'Conservar (%)' }).fill('55');
  await page.getByTestId('simplify-run').click();
  await libre(page);
  await expect(page.getByTestId('simplify-report')).toContainText('Desviación medida: 0,30 mm');
  expect(await triangulos(page)).toBeLessThan(30);
  expect(errs, errs.join('\n')).toEqual([]);
});

test('por tolerancia a 0,21 mm: lo entregado no se pasa de lo pedido', async ({ page }) => {
  const errs = await abrirConHilo(page);
  await seccion(page).locator('select').first().selectOption('tolerance');
  await page.getByRole('spinbutton', { name: /Tolerancia/ }).fill('0.21');
  await page.getByTestId('simplify-run').click();
  await libre(page);
  const informe = page.getByTestId('simplify-report');
  await expect(informe).toBeVisible();
  await expect(informe).toContainText(/Desviación medida: (menos de 0,01|0,00\d*) mm/);
  expect(errs, errs.join('\n')).toEqual([]);
});
