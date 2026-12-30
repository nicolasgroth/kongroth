/**
 * @file e2e/placas-perfil-laminador.spec.ts
 * @description Recorrido del 3MF con varias placas para laminadores derivados de Orca: sin el perfil de la impresora se
 * avisa antes de exportar y al terminar; el proyecto `llaveros.3mf` importado ofrece el suyo, y al aceptarlo el archivo
 * sale con el perfil y cada pieza en la celda de su placa. A 1024 × 768 el aviso, sus salidas y Exportar se alcanzan. Con
 * `KURA_SAMPLES_DIR` deja ahí la muestra para abrirla en el laminador.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { extractSlicerProjectSample } from '../src/engine/io/slicerProjectSample';
import { writeAuthorSample } from '../src/test/authorSample';
import { seenBySlicer } from '../src/test/slicerView';
import { abrirWeb, crearPrimitiva, importarArchivos, nObjetos, recargar } from './qa26-helpers';

const LLAVEROS = `${process.env.KURA_MODELS_DIR ?? '.eval-tmp/modelos'}/llaveros.3mf`;
const IMPRESORA = 'Elegoo Centauri Carbon 2 0.4 nozzle';
const AVISO = 'El laminador abrirá todo en una sola placa';
const S = <T,>(page: Page, fn: (s: any) => T): Promise<T> => page.evaluate((src) => (0, eval)(`(${src})`)((window as any).__s.getState()), fn.toString());

async function abrirExportar3mf(page: Page) {
  await page.getByRole('button', { name: 'Exportar', exact: true }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('radio', { name: /^3MF/ }).check();
  return dlg;
}
async function exportar(page: Page, dlg: ReturnType<Page['getByRole']>): Promise<{ bytes: Buffer; nombre: string }> {
  const descarga = page.waitForEvent('download', { timeout: 90_000 });
  await dlg.getByRole('button', { name: /^Exportar \S+\.(3mf|zip)$/i }).click();
  const d = await descarga;
  return { bytes: readFileSync((await d.path())!), nombre: d.suggestedFilename() };
}
const avisoFinal = (page: Page) => page.getByRole('status').or(page.getByRole('alert')).filter({ hasText: `${AVISO}: el 3MF lleva` });

test('dos placas sin perfil: avisa antes y al terminar; un archivo por placa lo quita y sale en un ZIP (1024 × 768)', async ({ page }) => {
  const errs = await abrirWeb(page, { ancho: 1024, alto: 768 });
  await crearPrimitiva(page, 'box', 'Una', [0, 5, 0], { width: 20, depth: 20, height: 10 });
  const dos = await crearPrimitiva(page, 'box', 'Dos', [0, 5, 0], { width: 20, depth: 20, height: 10 });
  await S(page, (s) => { s.createPlate(); });
  await page.evaluate((id) => { const s = (window as any).__s.getState(); s.moveToPlate(s.plates[1].id, [id]); s.setSelection([]); }, dos);

  let dlg = await abrirExportar3mf(page);
  await expect(dlg.getByTestId('export-one-plate')).toContainText(AVISO);
  for (const boton of [/Cargar proyecto del laminador/, /Cambiar a un archivo por placa/, /^Exportar \S+\.3mf$/]) {
    const b = dlg.getByRole('button', { name: boton });
    await b.scrollIntoViewIfNeeded();
    await expect(b).toBeInViewport();
  }
  await expect(dlg.getByTestId('export-one-plate-foot')).toBeInViewport();
  await exportar(page, dlg);
  await expect(avisoFinal(page).first()).toBeVisible();

  dlg = await abrirExportar3mf(page);
  await dlg.getByRole('button', { name: /Cambiar a un archivo por placa/ }).click();
  await expect(dlg.getByTestId('export-one-plate')).toHaveCount(0);
  await expect(dlg.getByRole('radio', { name: /Un archivo por placa/ })).toBeFocused();
  expect((await exportar(page, dlg)).nombre).toMatch(/\.zip$/);
  await expect(avisoFinal(page)).toHaveCount(0);
  expect(errs.filter((e) => !/Failed to load resource/.test(e)), errs.join('\n')).toEqual([]);
});

test('llaveros.3mf ofrece su perfil; aceptado, el archivo lleva el perfil y cada pieza en su placa', async ({ page }) => {
  test.skip(!existsSync(LLAVEROS), 'falta llaveros.3mf');
  test.setTimeout(300_000);
  const errs = await abrirWeb(page);
  await importarArchivos(page, [{ name: 'llaveros.3mf', buffer: readFileSync(LLAVEROS) }]);
  await expect.poll(() => nObjetos(page), { timeout: 120_000 }).toBeGreaterThan(50);
  await page.getByRole('status').getByRole('button', { name: /Convertir en placas/ }).first().click();
  await expect.poll(() => S(page, (s) => s.plates.length), { timeout: 30_000 }).toBe(2);
  await S(page, (s) => s.setSelection([]));
  const resumen = () => S(page, (s) => {
    const nombre = new Map(s.plates.map((p: any) => [p.id, p.name]));
    const origen = new Map(s.plates.map((p: any) => [p.id, p.origin]));
    return s.objects.map((o: any) => {
      const [x, z] = (origen.get(o.plateRef) as number[]) ?? [0, 0];
      return [o.name, (o.color ?? '').toLowerCase(), nombre.get(o.plateRef), (o.position[0] - x).toFixed(1), o.position[1].toFixed(1), (o.position[2] - z).toFixed(1)].join('|').replace(/-0\.0/g, '0.0');
    }).sort() as string[];
  });
  const antes = await resumen();

  const dlg = await abrirExportar3mf(page);
  await expect(dlg.getByTestId('export-one-plate')).toBeVisible();
  await expect(dlg.getByText(new RegExp(`llaveros\\.3mf.*perfil de ${IMPRESORA}`))).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(IMPRESORA);
  await dlg.getByRole('button', { name: `Usar el perfil de ${IMPRESORA}` }).click();
  await expect(dlg.getByTestId('export-one-plate')).toHaveCount(0);
  await expect(dlg.getByText(/cama del perfil: 256 × 256 mm/)).toBeVisible();
  const { bytes } = await exportar(page, dlg);
  await expect(avisoFinal(page)).toHaveCount(0);

  const datos = new Uint8Array(bytes);
  expect(extractSlicerProjectSample(datos)).toMatchObject({ ok: true, sample: { printerSettingsId: IMPRESORA } });
  const visto = seenBySlicer(datos, { widthMm: 256, depthMm: 256 });
  expect(visto.plates).toBe(2);
  const enPlacas = await S(page, (s) => s.objects.map((o: any) => `${s.plates.findIndex((p: any) => p.id === o.plateRef)}|${o.name}`).sort() as string[]);
  expect(visto.pieces.map((p) => `${p.cell}|${p.name}`).sort(), 'cada pieza en la celda de su placa').toEqual(enPlacas);
  if (process.env.KURA_SAMPLES_DIR) writeAuthorSample(process.env.KURA_SAMPLES_DIR, 'llaveros-dos-placas.3mf', datos);

  // Kurra Studio lo reabre con las mismas placas, nombres, colores y posiciones dentro de cada placa.
  await recargar(page, true);
  await importarArchivos(page, [{ name: 'vuelta.3mf', buffer: bytes }]);
  await expect.poll(() => nObjetos(page), { timeout: 120_000 }).toBe(antes.length);
  await page.waitForTimeout(1500);
  expect(await resumen()).toEqual(antes);
  expect(errs.filter((e) => !/Failed to load resource/.test(e)), errs.join('\n')).toEqual([]);
});
