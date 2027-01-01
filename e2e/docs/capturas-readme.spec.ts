/**
 * @file e2e/docs/capturas-readme.spec.ts
 * @description Imágenes de `docs/screenshots`: Ajustes en inglés con un tema claro (la usa el README) y la barra a 1280 px.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test } from '@playwright/test';
import { abrir, cmd, encuadrar } from './helpers';

test('temas e idiomas', async ({ page }) => {
  await abrir(page);
  await cmd(page, 'create_primitive', { type: 'box', width: 30, depth: 30, height: 30, name: 'Base' });
  await encuadrar(page);
  await page.evaluate(() => {
    const s = (window as any).__s.getState();
    s.setLanguage('en');
    s.setThemePreset('kura_prism');
    s.openSettings('appearance');
  });
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Violet Prism')).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'docs/screenshots/04-temas-e-idiomas.png' });
});

test('barra a 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await abrir(page);
  await page.getByRole('button', { name: 'Crear cubo de ejemplo' }).click();
  await expect(page.locator('footer')).toContainText('1 objs');
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'docs/screenshots/barra-vista-1280.png' });
});
