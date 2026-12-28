/**
 * @file e2e/menores-interfaz.spec.ts
 * @description Fallas menores de interfaz, a 1280 y a 1024 px: un submenú cerrado con Escape no se reabre con el puntero
 * quieto encima; duplicar una copia hecha en otro idioma deja una sola marca; «Enderezar» se apaga con su motivo en la
 * vista Armada; las piezas creadas por comando no quedan encimadas; X apaga la Vista de corte desde su panel; F8 cambia la
 * disposición desde los campos de número y conserva lo escrito; y «Ajustar a la impresora» dice que el cálculo se canceló y
 * vuelve a calcular. El último usa un modelo pesado de `.eval-tmp/modelos` (o `KURA_MODELS_DIR`); sin él, se omite.
 * Ejecuta con `KURA_URL=… npx playwright test e2e/menores-interfaz.spec.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { abrir, cmd, pasos } from './qa25a-helpers';

const S = <T,>(page: Page, fn: (s: any) => T): Promise<T> =>
  page.evaluate((src) => (0, eval)(`(${src})`)((window as any).__s.getState()), fn.toString());
const caja = (page: Page, name: string, extra: Record<string, unknown> = {}) =>
  cmd(page, 'create_primitive', { type: 'box', width: 20, height: 20, depth: 20, name, ...extra });
const elegir = (page: Page, nombres: string[]) => page.evaluate((names) => {
  const s = (window as any).__s.getState();
  s.setUserSelection(s.objects.filter((o: any) => names.includes(o.name)).map((o: any) => o.id));
}, nombres);
async function importar(page: Page, archivo: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  const selector = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importar', exact: true }).first().click();
  await (await selector).setFiles(archivo as never);
}
/** Columna de 10 × 10 × 30 mm con Z arriba y sin decirlo: llega acostada. */
const COLUMNA = ['o columna', ...[0, 30].flatMap((z) => [`v 0 0 ${z}`, `v 10 0 ${z}`, `v 10 10 ${z}`, `v 0 10 ${z}`]),
  'f 1 4 3 2', 'f 5 6 7 8', 'f 1 2 6 5', 'f 2 3 7 6', 'f 3 4 8 7', 'f 4 1 5 8', ''].join('\n');
const MODELO = join(process.env.KURA_MODELS_DIR ?? 'G:/proyectos/kura3d/.eval-tmp/modelos', 'obj_1_Saitama_75mm_base.stl');

for (const [width, height] of [[1280, 800], [1024, 768]] as const) {
  test.describe(`${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });
    let errs: string[];
    test.beforeEach(async ({ page }) => { errs = await abrir(page); });
    test.afterEach(() => expect(errs).toEqual([]));

    test('un submenú cerrado con Escape sigue cerrado con el puntero quieto encima', async ({ page }) => {
      await caja(page, 'Caja');
      await page.locator('.kura-topbar .kura-actions-trigger').click();
      const grupo = page.locator('.kura-actions-layer > [role="menu"] > .kura-context-subwrap > [aria-haspopup="menu"]').first();
      const adentro = async () => {
        await page.clock.runFor(50);
        await expect(page.locator('.kura-actions-layer [role="menu"] [role="menu"] [role="menuitem"]').first()).toBeFocused();
      };
      // Reloj de la prueba: el retardo del puntero corre solo cuando se le pide.
      await page.clock.install();
      await grupo.hover();
      await page.clock.runFor(1_000);
      await expect(grupo).toHaveAttribute('aria-expanded', 'true');
      // Entrar con el teclado y cerrar con Escape: el puntero no se movió de la entrada.
      await grupo.press('ArrowRight');
      await adentro();
      await page.keyboard.press('Escape');
      await page.clock.runFor(1_000);
      await expect(grupo).toHaveAttribute('aria-expanded', 'false');
      await expect(grupo).toBeFocused();

      // Y también si se cierra antes de que el puntero alcance a abrirlo.
      await page.mouse.move(2, height - 2);
      await page.clock.runFor(1_000);
      await grupo.hover();
      await page.clock.runFor(50);
      await grupo.press('ArrowRight');
      await adentro();
      await page.keyboard.press('Escape');
      await page.clock.runFor(1_000);
      await expect(grupo).toHaveAttribute('aria-expanded', 'false');
    });

    test('duplicar en inglés una copia hecha en español deja una sola marca, la de ahora', async ({ page }) => {
      await caja(page, 'Base');
      const duplicar = async () => {
        await page.locator('canvas[role="application"]').focus();
        await page.keyboard.press('Control+d');
      };
      await elegir(page, ['Base']);
      await duplicar();
      await expect.poll(() => S(page, (s) => s.objects.map((o: any) => o.name))).toEqual(['Base', 'Base (copia)']);
      await page.evaluate(() => (window as any).__s.getState().setLanguage('en'));
      await elegir(page, ['Base (copia)']);
      await duplicar();
      // Las que ya existían no cambian de nombre.
      await expect.poll(() => S(page, (s) => s.objects.map((o: any) => o.name))).toEqual(['Base', 'Base (copia)', 'Base (copy)']);
    });

    test('«Enderezar» se apaga con su motivo en la vista Armada y vuelve en Imprimir', async ({ page }) => {
      await importar(page, { name: 'columna.obj', mimeType: 'model/obj', buffer: Buffer.from(COLUMNA) });
      const boton = page.locator('.kura-toast').getByRole('button', { name: 'Enderezar', exact: true });
      await expect(boton).toBeVisible({ timeout: 30_000 });
      await expect(boton).toBeEnabled();
      const vista = (layout: string) => page.evaluate((l) => (window as any).__s.getState().setLayout(l), layout);
      const giro = () => S(page, (s) => s.objects[0].rotation[0] as number);
      const antes = await giro();
      const base = await pasos(page);
      await vista('assembly');
      await expect(boton).toHaveAttribute('aria-disabled', 'true');
      await expect(boton).toHaveAccessibleDescription(/Imprimir/);
      await boton.click({ force: true });
      expect(await giro()).toBe(antes);
      expect(await pasos(page)).toBe(base);
      await vista('print');
      await boton.click();
      await expect.poll(giro).not.toBe(antes);
      expect(await pasos(page)).toBe(base + 1);
    });

    test('las piezas creadas por comando sin posición no quedan encimadas, y la que no cabe avisa', async ({ page }) => {
      for (const nombre of ['A', 'B', 'C']) await caja(page, nombre);
      await caja(page, 'Larga', { width: 400 });
      const cajas = await S(page, (s) => s.objects.map((o: any) => {
        const [w, , d] = o.stats.dimensionsMm;
        const [x, , z] = o.position;
        return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
      })) as Array<{ x0: number; x1: number; z0: number; z1: number }>;
      for (let i = 0; i < cajas.length; i++) {
        for (let j = 0; j < i; j++) {
          const [a, b] = [cajas[i], cajas[j]];
          expect(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1, `piezas ${j} y ${i} encimadas`).toBe(false);
        }
      }
      await expect(page.locator('.kura-toast').filter({ hasText: 'quedó junto a ella' })).toBeVisible();
    });

    test('X apaga la Vista de corte con el foco en su panel; las flechas y los campos siguen igual', async ({ page }) => {
      await caja(page, 'Caja', { position: [0, 0, 0] });
      const boton = page.getByRole('toolbar', { name: 'Vista' }).getByRole('button', { name: 'Vista de corte', exact: true });
      const panel = page.getByTestId('section-view-panel');
      const encendida = () => S(page, (s) => s.sectionPlane.enabled as boolean);
      const probar = async (campo: Locator) => {
        await campo.focus();
        await page.keyboard.press('x');
        await expect.poll(encendida).toBe(false);
        await expect(boton).toBeFocused();
        await page.keyboard.press('x');
        await expect(panel).toBeVisible();
      };
      await boton.click();
      await expect(panel).toBeVisible();
      await probar(panel.getByRole('radio').first());
      const deslizador = panel.getByTestId('section-position-slider');
      const alto = () => S(page, (s) => s.sectionPlane.heightMm as number);
      const antes = await alto();
      await deslizador.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(alto).toBeGreaterThan(antes);
      await probar(deslizador);
      // En el campo de la posición, «x» no hace nada.
      await panel.locator('[role="spinbutton"], input[inputmode="decimal"]').first().focus();
      await page.keyboard.press('x');
      expect(await encendida()).toBe(true);
    });

    test('F8 cambia la disposición una vez desde un campo de número y conserva lo escrito', async ({ page }) => {
      await caja(page, 'A', { position: [-30, 0, 0] });
      await caja(page, 'B', { position: [30, 0, 0] });
      await elegir(page, ['A', 'B']);
      const foco = page.locator('.foco-spaces');
      const escena = () => S(page, (s) => JSON.stringify([s.past.length, s.selectedIds, s.objects.map((o: any) => [o.position, o.rotation, o.scale])]));
      const probar = async (campo: Locator, texto: string, tambienEnFoco = true) => {
        await campo.fill(texto);
        const antes = await escena();
        await campo.press('F8');
        await expect(foco).toBeVisible();
        if (tambienEnFoco) await expect(campo).toHaveValue(texto);
        await page.keyboard.press('F8');
        await expect(foco).toHaveCount(0);
        await expect(campo).toHaveValue(texto);
        expect(await escena()).toBe(antes);
      };
      // Foco edita el grupo con sus propios campos: lo escrito en Clásico espera a la vuelta.
      for (const nombre of ['Mover (mm) X', /^(Girar|Rotar)/, /^Escala/]) await probar(page.getByRole('textbox', { name: nombre }), '12,5', false);
      await page.evaluate(() => (window as any).__s.getState().setActiveAction('fitCheck'));
      await probar(page.getByRole('textbox', { name: /holgura/i }), '0,35');
      await elegir(page, ['A']);
      await page.evaluate(() => (window as any).__s.getState().setActiveAction('orient'));
      await probar(page.getByTestId('orient-angle'), '52');
    });

    test('«Ajustar a la impresora» dice que un comando cortó su cálculo y vuelve a las mismas medidas', async ({ page }) => {
      test.skip(!existsSync(MODELO), 'Requiere la muestra local obj_1_Saitama_75mm_base.stl');
      test.setTimeout(240_000);
      await importar(page, MODELO);
      await expect.poll(() => S(page, (s) => s.objects.length), { timeout: 120_000 }).toBe(1);
      await expect.poll(() => S(page, (s) => s.busyOperation), { timeout: 120_000 }).toBeNull();
      await caja(page, 'Caja');
      const dialogo = page.locator('.kura-fit-dialog');
      const estado = dialogo.locator('.kura-fit-status');
      const abrirDialogo = () => page.evaluate(() => {
        const s = (window as any).__s.getState();
        s.openFitToBed([s.objects[0].id]);
      });
      await abrirDialogo();
      await expect(estado).toHaveText('Calculando alternativas…');
      // Un comando pide otro análisis mientras calcula, y no se espera su respuesta.
      await page.evaluate(() => {
        const s = (window as any).__s.getState();
        void s.executeCommand({ id: 'otro', command: 'check_fit', params: { ids: s.objects.map((o: any) => o.id) } });
      });
      await expect(estado).toHaveText('Cálculo cancelado.');
      const aplicar = page.getByTestId('fit-apply');
      await expect(aplicar).toBeDisabled();
      await expect(aplicar).toHaveAttribute('title', /Cálculo cancelado/);
      await page.getByTestId('fit-recalc').click();
      const medidas = dialogo.locator('.kura-fit-meta');
      await expect(medidas).toBeVisible({ timeout: 90_000 });
      await expect(page.getByTestId('fit-recalc')).toHaveCount(0);
      const recalculado = await medidas.textContent();
      await page.keyboard.press('Escape');
      await expect(dialogo).toBeHidden();
      await abrirDialogo();
      await expect(medidas).toBeVisible({ timeout: 90_000 });
      expect(await medidas.textContent()).toBe(recalculado);
    });
  });
}
