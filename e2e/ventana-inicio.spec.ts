/**
 * @file e2e/ventana-inicio.spec.ts
 * @description Ventana de inicio: en los dos temas y a 1024 y 1440 px carga todos sus dibujos en la variante correcta, nada se
 * corta ni se encima, sigue el cambio de tema, no se anima con movimiento reducido y se cierra sola o con Escape.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { BRAND } from '../src/brand';

const URL = process.env.KURA_URL!;
/** Espera de cierre de `SplashScreen` (ms): se alarga para poder mirar la ventana sin que se vaya. */
const CIERRE_MS = 900;

async function abrirDetenida(page: Page): Promise<string[]> {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript((cierre) => {
    const original = window.setTimeout;
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => original(fn, ms === cierre ? 1e8 : ms, ...args)) as typeof window.setTimeout;
  }, CIERRE_MS);
  await page.goto(URL);
  await expect(page.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '100', { timeout: 60_000 });
  return errs;
}

for (const esquema of ['light', 'dark'] as const) {
  for (const [width, height] of [[1024, 768], [1440, 900]]) {
    test(`se ve entera en tema ${esquema} a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: esquema });
      const errs = await abrirDetenida(page);
      const inicio = page.locator('.kura-splash-overlay');
      const variante = esquema === 'light' ? 'claro' : 'oscuro';
      const rotulo = inicio.getByAltText(`${BRAND.name}. ${BRAND.descriptor}. ${BRAND.motto}`);
      await expect(rotulo).toHaveAttribute('src', new RegExp(`rotulo-${variante}`));
      await expect(inicio.locator('.kura-splash-backdrop')).toHaveAttribute('src', new RegExp(`fondo-${variante}`));
      await expect.poll(() => inicio.locator('img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
      const cajas = await Promise.all(['.kura-splash-gorilla', '.kura-splash-lettering', '.kura-splash-foot'].map((s) => inicio.locator(s).boundingBox()));
      for (const c of cajas) {
        expect(c!.x).toBeGreaterThanOrEqual(0);
        expect(c!.x + c!.width).toBeLessThanOrEqual(width);
        expect(c!.y).toBeGreaterThanOrEqual(0);
        expect(c!.y + c!.height).toBeLessThanOrEqual(height);
      }
      expect(cajas[0]!.y + cajas[0]!.height, 'gorila sobre el rótulo').toBeLessThanOrEqual(cajas[1]!.y);
      expect(cajas[1]!.y + cajas[1]!.height, 'rótulo sobre el pie').toBeLessThanOrEqual(cajas[2]!.y);
      expect(errs.filter((e) => !/favicon|WebGL|GPU/i.test(e)), errs.join('\n')).toEqual([]);
    });
  }
}

test('cambia de variante si el tema cambia con la ventana abierta', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await abrirDetenida(page);
  await expect(page.locator('.kura-splash-lettering')).toHaveAttribute('src', /oscuro/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('.kura-splash-lettering')).toHaveAttribute('src', /claro/);
});

test('con movimiento reducido no hay animación y Escape la cierra', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await abrirDetenida(page);
  const inicio = page.locator('.kura-splash-overlay');
  expect(await inicio.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(inicio).toHaveCount(0, { timeout: 2_000 });
});

test('se cierra sola cuando el motor queda listo', async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('.kura-splash-overlay')).toBeVisible();
  await expect(page.locator('.kura-splash-overlay')).toHaveCount(0, { timeout: 60_000 });
});
