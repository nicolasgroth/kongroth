/**
 * @file e2e/volumen-real.spec.ts
 * @description Recorrido del volumen real (`docs/diseno/VOLUMEN_REAL_INSPECTOR.md`, criterios 1, 7 y 9): dos cubos de
 * 10 mm, el segundo desplazado 5, 1 y 2 mm, combinados en un objeto sin unión booleana. El inspector y Medir muestran
 * 1 640 mm³ (no 2 000) con la línea «sumadas por separado darían 2 000 mm³»; Separar cuerpos entrega las dos piezas
 * de 1 000 mm³ y avisa que se cruzan con 360 mm³ de más. Los cubos se crean y combinan por el store (`__s`); lo demás
 * se lee en la interfaz. Con STL importados por el botón: una malla abierta dice que su volumen es aproximado y por qué, y
 * deja de decirlo al repararla; dos cubos encimados con las normales al revés dan el volumen de su unión; y el informe de
 * imprimibilidad da el peso de ese volumen, con la misma línea que el inspector. Un modelo en metros agrandado con
 * «Escalar ×1000» da el volumen de la unión, y dos cubos que solo comparten una arista se pueden separar (un cubo solo, no).
 * Ejecuta con `KURA_URL=http://127.0.0.1:5189 npx playwright test e2e/volumen-real.spec.ts --workers=1`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { boxTriangles, cubesAt, insideOut, shuffled, stlOf } from '../src/engine/measure/__tests__/sharedCubesFixtures';
import type { Vec3 } from '../src/types/kura';
import { itemAccion } from './acciones-helpers';
import { abrir, crear } from './ux4-helpers';

/** Dos cubos de 20 mm encimados 10: juntos ocupan 12 000 mm³ y sumados dan 16 000. */
const ENCIMADOS = boxTriangles(cubesAt([[0, 0, 0], [10, 0, 0]], 20));

/** Abre la app, importa los triángulos como STL con el botón y deja la pieza elegida. Devuelve los errores de consola. */
async function importarStl(page: Page, triangulos: Vec3[][]): Promise<string[]> {
  const errs = await abrir(page, 1024, 768);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importar', exact: true }).first().click();
  await (await chooser).setFiles({ name: 'cubos.stl', mimeType: 'model/stl', buffer: Buffer.from(stlOf(triangulos)) });
  await expect.poll(() => page.evaluate(() => { const s = (window as any).__s.getState(); return s.objects.length === 1 && !s.busyOperation; }), { timeout: 60_000 }).toBe(true);
  // El foco queda en «Importar», y desde ahí Escape no es de ningún panel: se suelta, como al hacer clic en el visor.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    const s = (window as any).__s.getState();
    s.selectObject(s.objects[0].id, false);
  });
  return errs;
}

test('malla abierta: el inspector y Medir dan la misma cifra, aproximada y con su motivo; reparada, sin aviso', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await importarStl(page, boxTriangles(cubesAt([[0, 0, 0], [60, 0, 0], [120, 0, 0]])).slice(1));
  const motivo = 'Volumen aproximado: la malla no está cerrada o tiene caras al revés. Repárala para obtener el volumen exacto';
  const panel = page.locator('#kura-inspector-panel');
  const volumen = panel.getByTestId('inspector-volume');
  await expect(volumen).toContainText('192.000 mm³', { timeout: 30_000 });
  await expect(volumen.getByTestId('real-volume-note')).toHaveText(motivo);
  await expect(volumen.getByTestId('real-volume-approx')).toBeVisible();

  await page.keyboard.press('d');
  const totales = page.getByTestId('measure-section-object');
  await expect(totales.getByTestId('measure-object-totals')).toContainText('192.000 mm³', { timeout: 15_000 });
  await expect(totales.getByTestId('real-volume-note')).toHaveText(motivo);
  await page.keyboard.press('Escape');
  await expect(totales).toHaveCount(0);

  await panel.getByTestId('mesh-status').getByRole('button', { name: 'Reparar malla' }).click();
  await expect(volumen.getByTestId('real-volume-note')).toHaveCount(0, { timeout: 30_000 });
  await expect(volumen).toContainText('192.000 mm³');
  expect(errs, errs.join('\n')).toEqual([]);
});

test('dos cubos encimados con las normales al revés: el volumen de la unión, como con las normales bien', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await importarStl(page, insideOut(ENCIMADOS));
  const volumen = page.locator('#kura-inspector-panel').getByTestId('inspector-volume');
  await expect(volumen).toContainText('12.000 mm³', { timeout: 30_000 });
  await expect(volumen.getByTestId('real-volume-note')).toHaveText('Las partes de este modelo se cruzan; sumadas por separado darían 16.000 mm³');
  await expect(volumen.getByTestId('real-volume-approx')).toHaveCount(0);
  expect(errs, errs.join('\n')).toEqual([]);
});

test('informe de imprimibilidad: el peso sale del volumen de la unión y lo explica la misma línea del inspector', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await importarStl(page, ENCIMADOS);
  await (await itemAccion(page, 'Revisar si se puede imprimir')).click();
  const panel = page.locator('#kura-inspector-panel');
  await panel.getByRole('button', { name: 'Revisar si se puede imprimir', exact: true }).and(page.locator(':not(.kura-op-icon)')).click();
  const material = page.locator('#kura-print-report').getByTestId('print-material-estimate');
  // 12 cm³; con la suma, 16 cm³, serían 7,5 g.
  await expect(material).toContainText('5,6 g', { timeout: 30_000 });
  await expect(material.getByTestId('print-volume-note')).toHaveText('Las partes de este modelo se cruzan; sumadas por separado darían 16.000 mm³');
  expect(errs, errs.join('\n')).toEqual([]);
});

test('modelo en metros agrandado con «Escalar ×1000»: el volumen de la unión, no el de la suma', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await importarStl(page, boxTriangles(cubesAt([[0, 0, 0], [0.05, 0, 0]], 0.1)));
  await page.getByRole('button', { name: 'Escalar ×1000' }).first().click();
  const volumen = page.locator('#kura-inspector-panel').getByTestId('inspector-volume');
  // La décima viene del archivo: 0,05 y 0,1 no son exactos en 32 bits.
  await expect(volumen).toContainText(/1\.500\.000(,1)? mm³/, { timeout: 30_000 });
  await expect(volumen.getByTestId('real-volume-note')).toHaveText(/^Las partes de este modelo se cruzan; sumadas por separado darían 2\.000\.000(,1)? mm³$/);
  await expect(volumen.getByTestId('real-volume-approx')).toHaveCount(0);
  await page.keyboard.press('d');
  await expect(page.getByTestId('measure-object-totals')).toContainText(/1\.500\.000(,1)? mm³/, { timeout: 15_000 });
  expect(errs, errs.join('\n')).toEqual([]);
});

test('dos cubos que comparten una arista: «Separar piezas sueltas» está habilitada y entrega los dos; un cubo solo, no', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await importarStl(page, shuffled(boxTriangles(cubesAt([[0, 0, 0], [40, 40, 0]])), 3));
  await (await itemAccion(page, 'Separar piezas sueltas')).click();
  const piezas = () => page.evaluate(() => (window as any).__s.getState().objects.map((o: any) => [Math.round(o.stats.volumeMm3), o.stats.isManifold]));
  await expect.poll(piezas, { timeout: 30_000 }).toEqual([[64_000, true], [64_000, true]]);
  await page.evaluate(() => { const s = (window as any).__s.getState(); s.selectObject(s.objects[0].id, false); });
  const deshabilitada = await itemAccion(page, 'Separar piezas sueltas');
  await expect(deshabilitada).toBeDisabled();
  await expect(deshabilitada).toHaveAttribute('title', /una sola pieza/);
  expect(errs, errs.join('\n')).toEqual([]);
});

test('dos cubos cruzados en un objeto: 1 640 mm³ en el inspector y en Medir; separar avisa el cruce', async ({ page }) => {
  test.setTimeout(120_000);
  const errs = await abrir(page, 1024, 768);
  const a = await crear(page, 'box', { width: 10, height: 10, depth: 10 }, [0, 0, 0]);
  const b = await crear(page, 'box', { width: 10, height: 10, depth: 10 }, [5, 1, 2]);
  await page.evaluate(({ a, b }) => {
    const s = (window as any).__s.getState();
    const combined = s.combineObjects([a, b], 'Cubos');
    s.selectObject(combined.id, false);
  }, { a, b });

  // Inspector: el volumen de la unión y la línea con la suma
  const panel = page.locator('#kura-inspector-panel');
  const volumen = panel.getByTestId('inspector-volume');
  await expect(volumen).toContainText('1.640 mm³', { timeout: 30_000 });
  await expect(volumen.getByTestId('real-volume-note')).toHaveText('Las partes de este modelo se cruzan; sumadas por separado darían 2.000 mm³');
  await expect(volumen.getByTestId('real-volume-approx')).toHaveCount(0);

  // Medir: el total del objeto con el mismo volumen y la misma línea
  await page.keyboard.press('d');
  const totales = page.getByTestId('measure-section-object');
  await expect(totales.getByTestId('measure-object-totals')).toContainText('1.640 mm³', { timeout: 15_000 });
  await expect(totales.getByTestId('real-volume-note')).toContainText('2.000 mm³');
  await page.keyboard.press('Escape');
  await expect(totales).toHaveCount(0);

  // Separar cuerpos (menú «Separar piezas sueltas»): las mismas dos piezas de siempre y el aviso del cruce
  await (await itemAccion(page, 'Separar piezas sueltas')).click();
  await expect.poll(() => page.evaluate(() => (window as any).__s.getState().objects.length), { timeout: 30_000 }).toBe(2);
  const volumenes = await page.evaluate(() => (window as any).__s.getState().objects.map((o: any) => Math.round(o.stats.volumeMm3)));
  expect(volumenes).toEqual([1000, 1000]);
  const aviso = /2 partes se cruzan: juntas suman 360 mm³ más que el modelo/;
  const toast = page.getByText(aviso).first();
  if (!(await toast.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: /mensajes? informativos?$/ }).click();
    await expect(page.getByRole('dialog', { name: 'Información' }).getByText(aviso).first()).toBeVisible();
    await page.keyboard.press('Escape');
  }
  // Cada pieza sola: un cuerpo, su volumen de siempre y sin línea
  await page.evaluate(() => { const s = (window as any).__s.getState(); s.selectObject(s.objects[0].id, false); });
  await expect(panel.getByTestId('inspector-volume')).toContainText('1.000 mm³');
  await expect(panel.getByTestId('real-volume-note')).toHaveCount(0);
  expect(errs, errs.join('\n')).toEqual([]);
});
