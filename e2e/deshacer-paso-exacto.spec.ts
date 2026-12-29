/**
 * @file e2e/deshacer-paso-exacto.spec.ts
 * @description «Deshacer» deshace lo que dice: el del aviso de una operación de motor sigue sirviendo minutos después y no
 * deshace la operación que entró entre medio; Recalcular varias piezas es un paso; los mensajes de una malla vuelven al
 * deshacer su reparación; y el informe de Simplificar sigue a su paso aunque se haga y deshaga otra cosa encima.
 * Ejecuta con `KURA_URL=… npx playwright test e2e/deshacer-paso-exacto.spec.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { itemAccion } from './acciones-helpers';
import { abrir, importarStl, stlCubes } from './ux-escena-helpers';

test.use({ viewport: { width: 1440, height: 900 } });

const aviso = (page: Page, texto: string | RegExp) => page.locator('.kura-toast').filter({ hasText: texto });
const deshacerDe = (page: Page, texto: string | RegExp) => aviso(page, texto).getByRole('button', { name: 'Deshacer', exact: true });
const pasos = (page: Page) => page.evaluate(() => (window as any).__s.getState().past.length as number);
const libre = (page: Page) => page.waitForFunction(() => !(window as any).__s.getState().busyOperation);
/** Lo que se ve de cada pieza: nombre, lugar y medida mayor de la malla. */
const escena = (page: Page) => page.evaluate(() => (window as any).__s.getState().objects.map((o: any) => ({
  id: o.id, name: o.name, position: [...o.position], triangulos: o.mesh.indices.length / 3, alto: Math.max(...o.mesh.positions),
})));

/** Cajas creadas por comando, ya con espacio entre ellas y elegidas todas. */
async function cajas(page: Page, cuantas: number): Promise<string[]> {
  const ids = await page.evaluate(async (n) => {
    const s = (window as any).__s;
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const o = await s.getState().createPrimitive('box', { width: 20, height: 20, depth: 20 }, { name: `Caja ${i + 1}`, position: [i * 40 - 60, 0, 0] });
      out.push(o.id);
    }
    s.getState().setUserSelection(out);
    s.getState().dismissAllToasts();
    return out;
  }, cuantas);
  expect(ids).toHaveLength(cuantas);
  return ids;
}

test('el aviso de Ahuecar deshace Ahuecar, y no el comando que entró después', async ({ page }) => {
  await abrir(page);
  const [id] = await cajas(page, 1);
  const antes = await escena(page);
  const ahuecar = () => page.evaluate((x) => (window as any).__s.getState().hollowObject(x, { enabled: true, wallThickness: 2 }), id);
  await ahuecar();
  const hecho = await escena(page);
  expect(hecho).not.toEqual(antes);
  const texto = await page.evaluate(() => (window as any).__s.getState().toasts.at(-1).text as string);
  await deshacerDe(page, texto).click();
  await expect.poll(() => escena(page)).toEqual(antes);

  // Rehacer lo devuelve; con un comando entre medio, el aviso viejo no lo ofrece y nada de lo nuevo se pierde.
  await page.keyboard.press('Control+Shift+Z');
  await expect.poll(() => escena(page)).toEqual(hecho);
  await page.evaluate(() => (window as any).__s.getState().dismissAllToasts());
  await page.keyboard.press('Control+Z');
  await ahuecar();
  await page.evaluate((x) => (window as any).__s.getState().updateObjectMeta(x, { name: 'Por comando' }), id);
  const viejo = aviso(page, texto).getByRole('button', { name: 'Deshacer', exact: true });
  if (await viejo.count()) await expect(viejo).toBeDisabled();
  expect((await escena(page))[0].name).toBe('Por comando');
});

test('Repetir Ahuecar con F4 deja a la vista su «Deshacer», y deshace solo esa repetición', async ({ page }) => {
  await abrir(page);
  const [primera, segunda] = await cajas(page, 2);
  await page.evaluate(async ([a, b]) => {
    const s = (window as any).__s.getState();
    await s.hollowObject(a, { enabled: true, wallThickness: 2 });
    s.setUserSelection([b]);
    s.dismissAllToasts();
  }, [primera, segunda]);
  const antes = await escena(page);
  await page.keyboard.press('F4');
  await expect.poll(async () => (await escena(page))[1].triangulos).toBeGreaterThan(antes[1].triangulos);
  await libre(page);
  await expect(aviso(page, 'Repetido')).toHaveCount(0);
  await page.locator('.kura-toast').getByRole('button', { name: 'Deshacer', exact: true }).last().click();
  await expect.poll(() => escena(page)).toEqual(antes);
});

test('Recalcular tres piezas es un paso: el aviso, Ctrl+Mayús+Z y el menú lo tratan entero', async ({ page }) => {
  await abrir(page);
  const ids = await cajas(page, 3);
  // Parámetros pedidos que la malla aún no refleja: lo que Recalcular regenera.
  await page.evaluate(() => {
    const s = (window as any).__s;
    s.setState({ objects: s.getState().objects.map((o: any) => ({ ...o, primitiveParams: { ...o.primitiveParams, height: 35 } })) });
  });
  const antes = await escena(page);
  const previos = await pasos(page);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('Recalcular objeto');
  await page.keyboard.press('Enter');
  await expect(aviso(page, /3/)).toBeVisible();
  const despues = await escena(page);
  expect(despues.map((o: any) => o.alto)).toEqual([35, 35, 35]);
  expect(await pasos(page)).toBe(previos + 1);
  expect(await page.evaluate(() => (window as any).__s.getState().selectedIds)).toEqual(ids);

  await deshacerDe(page, /3/).click();
  await expect.poll(() => escena(page)).toEqual(antes);
  await page.keyboard.press('Control+Shift+Z');
  await expect.poll(() => escena(page)).toEqual(despues);
  await page.getByRole('button', { name: 'Historial de acciones' }).click();
  const opciones = page.getByRole('listbox', { name: 'Historial de acciones' }).getByRole('option');
  await expect(opciones.filter({ hasText: 'Recalcular' })).toHaveCount(1);
  await opciones.nth(previos).click();
  await expect.poll(() => escena(page)).toEqual(antes);
  expect(await page.evaluate(() => (window as any).__s.getState().selectedIds)).toEqual(ids);
});

test('reparar quita los mensajes de la malla abierta y deshacer los devuelve a Mensajes', async ({ page }) => {
  await abrir(page);
  // Un cubo sin una cara: entra con su aviso de malla abierta.
  const abierto = stlCubes([[0, 0, 0]], 20).replace(/facet normal[\s\S]*?endfacet\n/, '').replace(/facet normal[\s\S]*?endfacet\n/, '');
  await importarStl(page, 'tapa.stl', abierto);
  await expect.poll(() => page.evaluate(() => (window as any).__s.getState().objects.length)).toBe(1);
  await libre(page);
  const mensajes = () => page.evaluate(() => (window as any).__s.getState().toastHistory
    .filter((x: any) => x.actions?.some((a: any) => a.watch === 'mesh')).map((x: any) => `${x.kind}: ${x.text}`).sort());
  const antes = await mensajes();
  expect(antes.length).toBeGreaterThan(0);
  const centro = page.getByTestId('toast-center').getByRole('button', { name: /advertencia/ });
  await expect(centro).toBeVisible();

  await page.evaluate(() => { const s = (window as any).__s.getState(); return s.repairObjectMesh(s.objects[0].id); });
  await libre(page);
  expect(await mensajes()).toEqual([]);
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    await page.keyboard.press('Control+Z');
    await expect.poll(mensajes).toEqual(antes);
    await expect(centro).toBeVisible();
    await page.keyboard.press('Control+Shift+Z');
    await expect.poll(mensajes).toEqual([]);
  }
});

test('Simplificar: otra operación hecha y deshecha encima no borra su informe ni su «Deshacer»', async ({ page }) => {
  await abrir(page);
  await page.evaluate(async () => {
    const s = (window as any).__s.getState();
    const o = await s.createPrimitive('sphere', { radius: 20 }, { name: 'Bola' });
    s.setUserSelection([o.id]);
  });
  await (await itemAccion(page, 'Simplificar…')).click();
  const panel = page.locator('.kura-simplify-section');
  await panel.locator('select').first().selectOption('target');
  const pct = panel.getByRole('spinbutton', { name: 'Conservar (%)' });
  await pct.fill('90');
  await pct.blur();
  const original = await escena(page);
  await page.getByTestId('simplify-run').click();
  const deshacer = page.getByTestId('simplify-report-undo');
  await expect(deshacer).toBeVisible({ timeout: 30_000 });
  const simplificada = await escena(page);

  await page.evaluate(() => { const s = (window as any).__s.getState(); s.updateObjectMeta(s.objects[0].id, { name: 'Por comando' }); });
  await expect(page.getByTestId('simplify-report')).toBeVisible();
  await expect(deshacer).toHaveCount(0);
  await page.keyboard.press('Control+Z');
  await expect(deshacer).toBeVisible();
  expect(await escena(page)).toEqual(simplificada);
  await deshacer.click();
  await expect.poll(() => escena(page)).toEqual(original);
  await expect(page.getByTestId('simplify-undone')).toBeVisible();
  // Otra operación en su lugar (la misma cantidad de pasos) no lo vuelve a dar por aplicado.
  await page.evaluate(() => { const s = (window as any).__s.getState(); s.updateObjectMeta(s.objects[0].id, { name: 'Otra' }); });
  await expect(page.getByTestId('simplify-report')).toHaveCount(0);
});
