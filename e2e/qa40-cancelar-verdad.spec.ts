/**
 * @file e2e/qa40-cancelar-verdad.spec.ts
 * @description El cuadro de avance dice la verdad y Cancelar cancela o está apagado con su motivo: Corte por plano cancela a
 * la mitad y apaga Cancelar antes de colocar las mitades; una exportación por comando no toca la de la interfaz; empezar un
 * análisis cancela el anterior; al armar la escena de un proyecto, Esc no queda guardado para la operación siguiente. Los
 * modelos pesados están en la carpeta local de evaluación, que no se versiona: si faltan, se omite. Espera estados del
 * cuadro, nunca un tiempo fijo.
 * Ejecuta con `KURA_URL=http://127.0.0.1:5189/ npx playwright test qa40-cancelar-verdad --workers=1 --headed --trace=off`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { abrir } from './qa25a-helpers';

const FENIX = 'G:/proyectos/kura3d/.eval-tmp/modelos/Spiral+Phoenix+12cm+STL.stl';
/** 1,2 millones de triángulos: exportar y orientar duran lo suficiente para contestar la pregunta. */
const PESADO = 'G:/proyectos/kura3d/.eval-tmp/modelos/obj_1_Saitama_75mm_base.stl';
const CUADRO = '.kura-op-progress';
const CORTE = { axis: 'y', offset: 0, connectorType: 'none', keepMode: 'both', keptHalfPlacement: 'inPlace' };

test.skip(!existsSync(FENIX) || !existsSync(PESADO), 'faltan los modelos de evaluación');
test.setTimeout(240_000);

/** Lee algo del store de la página; `leer` corre allá, así que solo puede usar su argumento. */
const estado = <T>(page: Page, leer: (s: any) => T): Promise<T> => page.evaluate(`(${leer.toString()})(window.__s.getState())`) as Promise<T>;
const libre = (page: Page) => expect.poll(() => estado(page, (s) => !s.busyOperation && !s.busyProgress && !s.projectBusy), { timeout: 120_000 }).toBe(true);
const avisos = (page: Page) => page.evaluate(() => (window as any).__dicho as string[]);
const escena = (page: Page) => estado(page, (s) => ({
  piezas: s.objects.map((o: any) => [o.id, o.mesh.indices.length, o.position, o.rotation, o.scale]), seleccion: s.selectedIds, pasado: s.past.length, futuro: s.future.length,
}));

async function cargar(page: Page, modelo: string): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 });
  // Sin selector de archivos del sistema: exportar cae a la descarga del navegador.
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  const errs = await abrir(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importar', exact: true }).first().click();
  await (await chooser).setFiles(modelo);
  await expect.poll(() => estado(page, (s) => s.objects.length), { timeout: 120_000 }).toBeGreaterThan(0);
  await libre(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__s.setState({ selectedIds: [w.__s.getState().objects[0].id], past: [], future: [], toasts: [] });
    // Los avisos se anotan al salir: uno posterior puede retirar de pantalla al anterior.
    const vistos = new Set<string>();
    w.__dicho = [];
    w.__s.subscribe((s: any) => s.toasts.forEach((x: any) => { if (!vistos.has(x.id)) { vistos.add(x.id); w.__dicho.push(x.text); } }));
  });
  return errs;
}

async function confirmarCancelar(page: Page) {
  await page.locator(CUADRO).getByRole('button', { name: 'Cancelar' }).click();
  await page.locator('dialog.kura-dialog-confirm[open]').getByRole('button', { name: 'Sí, cancelar' }).click();
}

test('Corte por plano: cancelar a la mitad deja la escena igual; al colocar las mitades Cancelar ya está apagado con su motivo', async ({ page }) => {
  const errs = await cargar(page, PESADO);
  const antes = await escena(page);
  const cortar = () => page.evaluate((opciones) => {
    const w = window as any;
    const s = w.__s.getState();
    w.__corte = s.planeCutObject(s.objects[0].id, opciones).then((p: unknown[]) => p.length);
  }, CORTE);

  await cortar();
  await expect(page.locator(CUADRO)).toBeVisible();
  await confirmarCancelar(page);
  expect(await page.evaluate(() => (window as any).__corte)).toBe(0);
  await expect(page.locator(CUADRO)).toHaveCount(0);
  expect(await escena(page)).toEqual(antes);
  expect((await avisos(page)).filter((x) => x === 'Operación cancelada.')).toHaveLength(1);

  // Con la pregunta abierta hasta el final: se cierra sola antes de que cambie la escena.
  await page.evaluate(() => {
    const w = window as any;
    const stop = w.__s.subscribe((s: any, prev: any) => {
      if (s.objects === prev.objects) return;
      stop();
      w.__alColocar = {
        pregunta: Boolean(document.querySelector('dialog.kura-dialog-confirm[open]')),
        apagado: document.querySelector('.kura-op-progress-cancel')?.getAttribute('aria-disabled') ?? null,
        motivo: document.querySelector('[data-testid="op-progress-blocked"]')?.textContent ?? null,
      };
    });
  });
  await cortar();
  await expect(page.locator(CUADRO)).toBeVisible();
  await page.locator(CUADRO).getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('dialog.kura-dialog-confirm[open]')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__corte)).toBe(2);
  expect(await page.evaluate(() => (window as any).__alColocar)).toEqual({
    pregunta: false, apagado: 'true', motivo: 'No se puede cancelar mientras el resultado se coloca en la escena: quedaría a medias.',
  });
  await expect(page.locator('dialog.kura-dialog-confirm[open]')).toHaveCount(0);
  expect(await avisos(page)).not.toContain('La operación terminó antes de poder cancelarse.');

  const cortada = await escena(page);
  await page.evaluate(() => (window as any).__s.getState().undo());
  expect((await escena(page)).piezas).toEqual(antes.piezas);
  await page.evaluate(() => (window as any).__s.getState().redo());
  expect((await escena(page)).piezas).toEqual(cortada.piezas);
  expect(errs).toEqual([]);
});

test('exportar: la de un comando no cambia el cuadro de la interfaz y sobrevive a que esa se cancele', async ({ page }) => {
  const errs = await cargar(page, PESADO);
  const bajadas: string[] = [];
  page.on('download', (d) => bajadas.push(d.suggestedFilename()));
  await page.evaluate(() => {
    const w = window as any;
    const s = w.__s.getState();
    w.__interfaz = s.exportModel({ format: '3mf', scope: 'scene' });
    w.__comando = s.executeCommand({ id: 'c', command: 'export_stl', params: {} });
  });
  const cuadro = page.locator(CUADRO);
  await expect(cuadro).toBeVisible();
  await expect(cuadro.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
  await confirmarCancelar(page);
  expect(await page.evaluate(() => (window as any).__interfaz)).toBe(false);
  await expect(cuadro).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__comando)).toMatchObject({ ok: true });
  await expect.poll(() => bajadas.length).toBe(1);
  expect(bajadas[0]).toMatch(/\.stl$/);
  expect(errs).toEqual([]);
});

test('empezar un análisis cancela el anterior y el cuadro es el del que corre', async ({ page }) => {
  const errs = await cargar(page, PESADO);
  await page.evaluate(() => {
    const w = window as any;
    const s = w.__s.getState();
    w.__primero = s.analyzeOrient(s.objects[0].id);
  });
  const cuadro = page.locator(CUADRO);
  await expect(cuadro).toContainText('Buscar orientaciones');
  await page.evaluate(() => {
    const w = window as any;
    const s = w.__s.getState();
    w.__segundo = s.analyzeFitToBed([s.objects[0].id]).then((r: unknown) => r !== null);
  });
  expect(await page.evaluate(() => (window as any).__primero), 'el primero queda sin resultado').toBeNull();
  expect(await page.evaluate(() => (window as any).__segundo)).toBe(true);
  await expect(cuadro).toHaveCount(0);
  expect(await estado(page, (s) => [s.orient, s.orientRunning])).toEqual([null, false]);
  expect((await avisos(page)).filter((x) => x === 'Operación cancelada.')).toHaveLength(1);
  expect(errs).toEqual([]);
});

test('abrir: al armar la escena Cancelar está apagado con su motivo y Esc no queda guardado para la operación siguiente', async ({ page }) => {
  const errs = await cargar(page, FENIX);
  await page.evaluate(async () => {
    const w = window as any;
    const { captureProject } = await import('/src/store/projectDocument.ts' as string);
    const { encodeProject } = await import('/src/project/projectCodec.ts' as string);
    w.__bytes = encodeProject(captureProject(w.__s.getState()));
    const stop = w.__s.subscribe((s: any, prev: any) => {
      if (s.busyProgress === prev.busyProgress || s.busyProgress?.phase !== 'open:scene') return;
      stop();
      w.__armando = { apagado: !s.busyProgress.cancellable, motivo: s.busyProgress.cancelBlocked, aceptado: null };
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      w.__armando.aceptado = s.requestCancelBusyOperation();
    });
  });
  const abierto = await page.evaluate(() => (window as any).__s.getState().openProject(async () => ({ name: 'fenix.kongroth', bytes: (window as any).__bytes })));
  expect(abierto).toBe(true);
  expect(await page.evaluate(() => (window as any).__armando)).toEqual({ apagado: true, motivo: 'progress.blocked.scene', aceptado: false });
  const reparada = await page.evaluate(async () => {
    const s = (window as any).__s.getState();
    return Boolean(await s.repairObjectMesh(s.objects[0].id));
  });
  expect(reparada, 'Reparar corre completa').toBe(true);
  const dicho = await avisos(page);
  expect(dicho).not.toContain('Operación cancelada.');
  expect(dicho).not.toContain('La operación terminó antes de poder cancelarse.');
  expect(errs).toEqual([]);
});
