/**
 * @file e2e/dividir-union-contacto.spec.ts
 * @description Dividir: la unión se calcula sobre el contacto real y su firmeza se dice una vez.
 * 1. Un cuerpo con dos tiras de 2 mm que quedan absorbidas toca a la pieza de arriba en forma de L: el conector no se
 *    acerca a la esquina que ninguna de las dos piezas ocupa.
 * 2. Un marco de paredes de 4 mm cortado al medio (dos partes del mismo ancho): el detalle de la unión dice cada frase
 *    una vez, en los 6 idiomas, en el resumen previo y en las piezas ya divididas.
 * 3. Una tapa de 5 mm sin fondo para el conector: el detalle de la unión dice que falta fondo, una sola vez.
 * 4. Un cuerpo importado con dos tiras, girado: la pieza que se toca a sí misma en una arista sale completa (perdía un
 *    tercio del material sin aviso) y su unión conserva la espiga.
 * Evidencia en `.eval-tmp/dividir-union/`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test, type Page } from '@playwright/test';
import { stlOf } from '../src/engine/measure/__tests__/sharedCubesFixtures';
import { itemAccion } from './acciones-helpers';
import { abrir, cmd, libre, seleccionar } from './qa25a-helpers';
import type { Vec3 } from '../src/types/kura';

const EV = 'G:/proyectos/kura3d/.eval-tmp/dividir-union';
const LANGS = ['es', 'en', 'de', 'fr', 'hi', 'zh'] as const;

/** Prisma de 56,3 mm de alto: un cuerpo de 33,7 × 18 mm con una tira de 0,7 mm a la derecha y otra de 1,9 mm adelante. */
const CON_TIRAS: Vec3[][] = (() => {
  const contorno = [[-33.7, -1.9], [0, -1.9], [0, 0], [0.7, 0], [0.7, 18], [-33.7, 18]];
  const punto = (i: number, z: number): Vec3 => [contorno[i][0], contorno[i][1], z];
  const tapa = [[0, 1, 2], [0, 2, 5], [2, 3, 4], [2, 4, 5]];
  return [
    ...tapa.map(([a, b, c]) => [punto(c, 0), punto(b, 0), punto(a, 0)]),
    ...tapa.map(([a, b, c]) => [punto(a, 56.3), punto(b, 56.3), punto(c, 56.3)]),
    ...contorno.flatMap((_, i) => {
      const j = (i + 1) % contorno.length;
      return [[punto(i, 0), punto(j, 0), punto(j, 56.3)], [punto(i, 0), punto(j, 56.3), punto(i, 56.3)]];
    }),
  ];
})();

/** Caja en ejes de usuario (X derecha, Y fondo, Z alto), apoyada en `position`. */
const caja = (page: Page, name: string, [width, height, depth]: number[], position: number[]): Promise<{ id: string }> =>
  cmd(page, 'create_primitive', { type: 'box', width, height, depth, name, position });
const uniones = (page: Page) => page.evaluate(() => (window as any).__s.getState().objects
  .filter((o: any) => o.metadata?.split).map((o: any) => ({ code: o.metadata.split.code, joints: o.metadata.split.joints })));
const idioma = (page: Page, language: string) => page.evaluate((l) => (window as any).__s.setState({ language: l }), language);

/** Las frases de la lista de motivos: ninguna repetida y la del ancho útil presente. */
async function sinRepetir(page: Page, lista: () => Promise<string[]>): Promise<void> {
  for (const l of LANGS) {
    await idioma(page, l);
    const frases = await lista();
    expect(frases.length, l).toBeGreaterThan(0);
    expect(new Set(frases).size, `${l}: ${frases.join(' | ')}`).toBe(frases.length);
    expect(frases.filter((f) => /\b4\b/.test(f)), l).toHaveLength(1);
  }
  await idioma(page, 'es');
}

test('contacto en L: el conector queda sobre el contacto y lejos de la esquina vacía', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errs = await abrir(page);
  const cuerpo = await caja(page, 'Cuerpo', [24, 60, 24], [-12, 12, 0]);
  const tiras = [await caja(page, 'Tira 1', [2, 60, 24], [1, 12, 0]), await caja(page, 'Tira 2', [24, 60, 2], [-12, -1, 0])];
  const pieza = await cmd(page, 'boolean_operation', { op: 'union', targetId: cuerpo.id, toolIds: tiras.map((t) => t.id) });
  await libre(page);
  await cmd(page, 'split_for_bed', {
    id: pieza.id ?? cuerpo.id, connectorType: 'dowel', connectorSize: 'auto', connectorCount: 2,
    cuts: [{ axis: 'x', positionMm: 0 }, { axis: 'y', positionMm: 0 }, { axis: 'z', positionMm: 30 }],
  });
  await libre(page);
  const piezas = await uniones(page);
  expect(piezas).toHaveLength(2);
  const [union] = piezas[0].joints;
  expect(union.kind).toBe('connector');
  expect(union.connectorCenters.length).toBeGreaterThan(0);
  // La esquina x > 0, z > 0 (ejes internos) no es de ninguna de las dos piezas
  for (const c of union.connectorCenters) expect(Math.hypot(Math.min(0, c[0]), Math.min(0, c[2]))).toBeGreaterThan(union.connector.size + 7);
  await page.screenshot({ path: `${EV}/contacto-en-l.png` });
  expect(errs, errs.join('\n')).toEqual([]);
});

test('una pieza que se toca a sí misma en una arista: sale completa y con su espiga', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errs = await abrir(page);
  await page.getByRole('button', { name: 'Importar', exact: true }).first().waitFor();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importar', exact: true }).first().click();
  await (await chooser).setFiles({ name: 'cuerpo.stl', mimeType: 'model/stl', buffer: Buffer.from(stlOf(CON_TIRAS)) });
  await expect.poll(() => page.evaluate(() => (window as any).__s.getState().objects.length), { timeout: 60_000 }).toBe(1);
  await libre(page);
  const id = await page.evaluate(() => (window as any).__s.getState().objects[0].id as string);
  await cmd(page, 'split_for_bed', {
    id, connectorType: 'dowel', connectorSize: 3, connectorDepth: 6, connectorCount: 1, tolerance: 0.25, labels: 'none',
    cuts: [{ axis: 'x', positionMm: 16.5 }, { axis: 'y', positionMm: -8.05 }, { axis: 'z', positionMm: 23.1 }],
  });
  await libre(page);
  const piezas = await page.evaluate(() => (window as any).__s.getState().objects.filter((o: any) => o.metadata?.split)
    .map((o: any) => ({ id: o.id, volumen: o.stats.volumeMm3, cerrada: o.stats.isManifold, unida: o.metadata.split.joints[0].kind })));
  expect(piezas).toHaveLength(3);
  expect(piezas.every((p) => p.cerrada)).toBe(true);
  expect(piezas[0].unida).toBe('connector');
  expect(piezas[0].volumen).toBeCloseTo(15_950, -1);
  await seleccionar(page, [piezas[0].id]);
  await expect(page.locator('#kura-inspector-panel').getByTestId('inspector-volume')).toContainText(/15\.9\d\d(,\d)? mm³/, { timeout: 30_000 });
  await page.screenshot({ path: `${EV}/pieza-completa.png` });
  expect(errs, errs.join('\n')).toEqual([]);
});

test('tapa sin fondo: el detalle de la unión dice el motivo real', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errs = await abrir(page);
  const pieza = await caja(page, 'Caja', [60, 45, 40], [0, 0, 0]);
  await cmd(page, 'split_for_bed', { id: pieza.id, connectorType: 'dowel', connectorSize: 'auto', connectorCount: 2, cuts: [{ axis: 'z', positionMm: 40 }] });
  await libre(page);
  const piezas = await uniones(page);
  expect(piezas).toHaveLength(2);
  expect(piezas[0].joints[0].kind).toBe('glue');
  await seleccionar(page, [await page.evaluate(() => (window as any).__s.getState().objects.find((o: any) => o.metadata?.split).id as string)]);
  const seccion = page.locator('#kura-split-joints');
  await expect(seccion).toBeAttached({ timeout: 30_000 });
  const motivos = { es: 'no tiene fondo suficiente', en: 'is not deep enough' };
  for (const [l, motivo] of Object.entries(motivos)) {
    await idioma(page, l);
    await expect.poll(async () => ((await seccion.textContent()) ?? '').split(motivo).length - 1).toBe(1);
  }
  await idioma(page, 'es');
  await page.screenshot({ path: `${EV}/sin-fondo.png` });
  expect(errs, errs.join('\n')).toEqual([]);
});

test('dos partes del mismo ancho: cada frase una vez, en los 6 idiomas', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errs = await abrir(page);
  const marco = await caja(page, 'Marco', [420, 40, 60], [0, 0, 0]);
  const hueco = await caja(page, 'Hueco', [400, 200, 52], [0, 0, -10]);
  await cmd(page, 'boolean_operation', { op: 'subtract', targetId: marco.id, toolIds: [hueco.id] });
  await libre(page);
  const id = await page.evaluate(() => (window as any).__s.getState().objects.at(-1).id as string);
  await seleccionar(page, [id]);
  await (await itemAccion(page, 'Dividir para imprimir…')).click();
  const dividir = page.getByRole('button', { name: 'Dividir', exact: true });
  await expect(dividir).toBeEnabled({ timeout: 60_000 });

  // Resumen previo
  const resumen = page.getByTestId('split-firmness');
  await expect(resumen).toBeVisible({ timeout: 60_000 });
  await resumen.locator('details').evaluateAll((all) => all.forEach((d) => { (d as HTMLDetailsElement).open = true; }));
  await sinRepetir(page, () => resumen.locator('.kura-firmness-row').first().locator('.kura-firmness-facts li').allInnerTexts());
  await page.screenshot({ path: `${EV}/resumen-previo.png` });

  // Piezas ya divididas
  await page.getByRole('button', { name: 'Dividir', exact: true }).click();
  await expect.poll(async () => (await uniones(page)).length, { timeout: 180_000 }).toBeGreaterThan(1);
  await libre(page);
  const [union] = (await uniones(page))[0].joints;
  const nota = page.getByTestId(`split-joint-strength-${union.label}`).first();
  await expect(nota).toBeAttached({ timeout: 30_000 });
  await nota.evaluate((el) => { for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true; });
  await sinRepetir(page, () => nota.locator('li').allInnerTexts());
  await page.screenshot({ path: `${EV}/piezas-divididas.png` });
  expect(errs, errs.join('\n')).toEqual([]);
});
