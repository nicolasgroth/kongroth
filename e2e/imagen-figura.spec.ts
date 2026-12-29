/**
 * @file e2e/imagen-figura.spec.ts
 * @description Imagen a 3D por el panel, en Silueta y Cortador: un trazo fino con borde suavizado sale del mismo ancho
 * sobre transparente que sobre blanco, una raya de 1 px no desaparece, un marco a sangre con el centro transparente sale
 * con su agujero, dos barras separadas 2 px salen separadas, y el diálogo
 * avisa cuando algo tenue o una parte suelta muy chica queda fuera. Mide la pieza que queda en la escena y comprueba
 * que es la misma que da la operación llamada sin el panel.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { test, expect, type Page } from '@playwright/test';
import { abrirWeb, medidasEscena, pngRgba } from './qa26-helpers';

test.use({ locale: 'es-CL', viewport: { width: 1440, height: 900 } });

const N = 120;
type Modo = 'silhouette' | 'cutter';

/** Una «I» de 100 px de ancho con el trazo vertical de 5 px corrido un quinto de píxel: sus bordes quedan suavizados. */
function cobertura(x: number, y: number): number {
  const remate = x >= 10 && x < 110 && ((y >= 10 && y < 20) || (y >= 100 && y < 110));
  const trazo = y >= 10 && y < 110 ? Math.max(0, Math.min(1, 3 - Math.abs(x + 0.5 - 60.2))) : 0;
  return remate ? 1 : trazo;
}
const letra = (fondo: 'transparente' | 'blanco') =>
  pngRgba(N, N, (x, y) => {
    const a = Math.round(cobertura(x, y) * 255);
    return fondo === 'transparente' ? [0, 0, 0, a] : [255 - a, 255 - a, 255 - a, 255];
  });
const marco = () => pngRgba(N, N, (x, y) => [30, 30, 30, x < 20 || y < 20 || x >= N - 20 || y >= N - 20 ? 255 : 0]);

/** Disco de contorno opaco y relleno al 45 %. */
const discoTenue = () =>
  pngRgba(N, N, (x, y) => {
    const d = Math.hypot(x + 0.5 - 60, y + 0.5 - 60);
    return [30, 30, 30, d > 50 ? 0 : d > 45 ? 255 : 115];
  });
/** Cuadrado de 60 px al 40 % con una mancha opaca de 2 × 2 px, separada. */
const cuadradoConMancha = () =>
  pngRgba(N, N, (x, y) => [30, 30, 30, x >= 105 && x < 107 && y >= 10 && y < 12 ? 255 : x >= 30 && x < 90 && y >= 30 && y < 90 ? 102 : 0]);

/** Dos barras separadas 2 px. */
const barras = () => pngRgba(N, N, (x, y) => [30, 30, 30, y >= 20 && y < 100 && ((x >= 20 && x < 59) || (x >= 61 && x < 100)) ? 255 : 0]);
/** Disco opaco con una rayita suelta de 1 px de ancho a un costado. */
const discoConRayita = (largo: number) =>
  pngRgba(N, N, (x, y) => [30, 30, 30, Math.hypot(x + 0.5 - 50, y + 0.5 - 60) < 40 || (x === 110 && y >= 50 && y < 50 + largo) ? 255 : 0]);
/** Una «L» al 34 % y dos rayitas opacas que suman más del 10 % de la tinta. */
const eleConRayitas = () =>
  pngRgba(N, N, (x, y) => {
    const rayita = (y === 12 || y === 15) && x >= 40 && x < 100;
    return [30, 30, 30, rayita ? 255 : (x >= 20 && x < 24 && y >= 20 && y < 110) || (y >= 106 && y < 110 && x >= 20 && x < 100) ? 87 : 0];
  });

/** Dos placas unidas por una raya de 1 px, dibujadas por el navegador: en coordenada entera la raya queda a media cobertura. */
const placasConRaya = async (page: Page, fondo: 'transparente' | 'blanco') =>
  Buffer.from(await page.evaluate(({ lado, blanco }) => {
    const c = document.createElement('canvas');
    c.width = c.height = lado;
    const ctx = c.getContext('2d')!;
    if (blanco) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, lado, lado); }
    ctx.fillStyle = ctx.strokeStyle = '#000';
    ctx.fillRect(10, 30, 35, 60);
    ctx.fillRect(75, 30, 35, 60);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, 60);
    ctx.lineTo(80, 60);
    ctx.stroke();
    return c.toDataURL('image/png').split(',')[1];
  }, { lado: N, blanco: fondo === 'blanco' }), 'base64');

async function elegirImagen(page: Page, nombre: string, png: Buffer) {
  const dlg = page.getByRole('dialog');
  const chooser = page.waitForEvent('filechooser');
  await dlg.getByRole('button', { name: /Elegir imagen/ }).click();
  await (await chooser).setFiles({ name: `${nombre}.png`, mimeType: 'image/png', buffer: png });
  await expect(dlg.locator('#img-name')).toHaveValue(nombre);
}

/** Carga la imagen por el panel, genera la pieza en ese modo y la mide en la escena. */
async function generar(page: Page, nombre: string, png: Buffer, modo: Modo) {
  await page.evaluate(() => { const s = (window as any).__s.getState(); s.clearScene(); s.setActiveDialog('image'); });
  const dlg = page.getByRole('dialog');
  await elegirImagen(page, nombre, png);
  await dlg.locator('#img-shape-mode').selectOption(modo);
  const mm = async (id: string) => parseFloat((await dlg.locator(id).inputValue()).replace(',', '.'));
  const [baseMm, relieveMm] = [await mm('#img-base'), await mm('#img-relief')];
  await dlg.getByRole('button', { name: /Generar Malla 3D/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__s.getState().objects.length), { timeout: 40_000 }).toBe(1);
  await expect(dlg).toHaveCount(0);
  const [m] = await medidasEscena(page);
  expect(m.cerrada, `${nombre} (${modo}) cerrada`).toBe(true);
  return { ...m, baseMm, relieveMm, caja: m.max.map((v, k) => v - m.min[k]), cruces: await cruces(page) };
}

/** Posiciones X donde la recta que pasa por el centro de la pieza, a 1 mm de la base, cruza su superficie. */
const cruces = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const { positions: P, indices: I } = (window as any).__s.getState().objects[0].mesh as { positions: number[]; indices: number[] };
    let [y0, z0, z1] = [Infinity, Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) { y0 = Math.min(y0, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
    const [y, z] = [y0 + 1, (z0 + z1) / 2 + 0.013];
    const out: number[] = [];
    for (let t = 0; t < I.length; t += 3) {
      const v = [0, 1, 2].map((k) => { const i = I[t + k] * 3; return [P[i], P[i + 1] - y, P[i + 2] - z]; });
      const w = [0, 1, 2].map((k) => { const [a, b] = [v[(k + 1) % 3], v[(k + 2) % 3]]; return a[1] * b[2] - a[2] * b[1]; });
      const s = w[0] + w[1] + w[2];
      if (s !== 0 && w.every((c) => c / s > 0)) out.push((w[0] * v[0][0] + w[1] * v[1][0] + w[2] * v[2][0]) / s);
    }
    return out.sort((a, b) => a - b);
  });

/** La misma imagen y las mismas opciones, por la acción de la aplicación y sin abrir el panel. */
const sinPanel = (page: Page, png: Buffer, modo: Modo, baseMm: number, relieveMm: number) =>
  page.evaluate(async ({ b64, shapeMode, base, relieve }) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = document.createElement('canvas');
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const s = (window as any).__s;
    s.getState().clearScene();
    await s.getState().generateImageRelief({
      name: 'sin panel', rgba: ctx.getImageData(0, 0, c.width, c.height).data, pixelWidth: c.width, pixelHeight: c.height,
      widthMm: 70, depthMm: 70, baseThicknessMm: base, reliefHeightMm: relieve, invert: false, smoothing: 1,
      shapeMode, threshold: 128, cutterWallMm: 1.4,
    });
    return (window as any).__s.getState().objects.length;
  }, { b64: png.toString('base64'), shapeMode: modo, base: baseMm, relieve: relieveMm });

for (const modo of ['silhouette', 'cutter'] as const) {
  test(`${modo}: un trazo fino mide lo dibujado, igual sobre transparente que sobre blanco`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs = await abrirWeb(page);
    const mmPorPx = (70 - (modo === 'cutter' ? 2 * 4.4 : 0)) / 100;
    const anchos: number[] = [];
    for (const fondo of ['transparente', 'blanco'] as const) {
      const { cruces: x, caja } = await generar(page, `letra-${fondo}`, letra(fondo), modo);
      expect(caja[0]).toBeCloseTo(70, 0);
      expect(x).toHaveLength(modo === 'silhouette' ? 2 : 4);
      anchos.push((x[x.length / 2] - x[x.length / 2 - 1]) / mmPorPx);
    }
    console.log('TRAZO 5 px', modo, JSON.stringify(anchos));
    for (const ancho of anchos) expect(Math.abs(ancho - 5)).toBeLessThan(0.25);
    expect(Math.abs(anchos[0] - anchos[1])).toBeLessThan(0.1);
    expect(errs).toEqual([]);
  });

  test(`${modo}: una raya de 1 px que une dos placas no desaparece, ni sobre transparente ni sobre blanco`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs = await abrirWeb(page);
    const volumenes: number[] = [];
    for (const fondo of ['transparente', 'blanco'] as const) {
      const pieza = await generar(page, `placas-${fondo}`, await placasConRaya(page, fondo), modo);
      // La recta del centro corre por dentro de la raya: sin ella cruzaría cada placa por separado, el doble de veces.
      expect(pieza.cruces, fondo).toHaveLength(modo === 'silhouette' ? 2 : 4);
      volumenes.push(pieza.vol);
    }
    expect(volumenes[0]).toBeCloseTo(volumenes[1], 0);
    expect(errs).toEqual([]);
  });

  test(`${modo}: un marco a sangre con el centro transparente sale con su agujero, igual con panel y sin él`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs = await abrirWeb(page);
    const panel = await generar(page, 'marco', marco(), modo);
    await page.screenshot({ path: `G:/proyectos/kura3d/.eval-tmp/lote-9-contorno/marco-${modo}.png` });
    await expect(page.getByText('No se detectó ninguna figura')).toHaveCount(0);
    expect(panel.caja[0]).toBeCloseTo(70, 0);
    // Silueta: dos lados de material. Cortador: cuatro paredes, dos por contorno.
    expect(panel.cruces).toHaveLength(modo === 'silhouette' ? 4 : 8);
    if (modo === 'silhouette') expect(panel.vol / panel.caja[1]).toBeCloseTo(70 ** 2 - (70 * 80 / 120) ** 2, -2);
    expect(await sinPanel(page, marco(), modo, panel.baseMm, panel.relieveMm)).toBe(1);
    const [directo] = await medidasEscena(page);
    expect(directo.tris).toBe(panel.tris);
    expect(directo.vol).toBeCloseTo(panel.vol, 3);
    directo.max.forEach((v, k) => expect(v - directo.min[k]).toBeCloseTo(panel.caja[k], 4));
    expect(errs).toEqual([]);
  });

  test(`${modo}: avisa que el relleno tenue queda fuera, y el aviso es de la imagen que se ve`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs = await abrirWeb(page);
    await page.evaluate(() => (window as any).__s.getState().setActiveDialog('image'));
    const dlg = page.getByRole('dialog');
    const aviso = dlg.getByText(/Las partes tenues de la imagen/);
    await elegirImagen(page, 'disco', discoTenue());
    await expect(aviso).toHaveCount(0);
    await dlg.locator('#img-shape-mode').selectOption(modo);
    await expect(aviso).toBeVisible();
    await page.screenshot({ path: `G:/proyectos/kura3d/.eval-tmp/lote-9-contorno/aviso-${modo}.png` });
    await elegirImagen(page, 'marco', marco());
    await expect(aviso).toHaveCount(0);

    // Un anillo: dos paredes en la silueta y cuatro en el cortador.
    const disco = await generar(page, 'disco', discoTenue(), modo);
    expect(disco.cruces).toHaveLength(modo === 'silhouette' ? 4 : 8);
    // La mancha suelta no decide: sale el cuadrado, tan ancho como alto y lleno.
    const cuadrado = await generar(page, 'cuadrado', cuadradoConMancha(), modo);
    expect(cuadrado.caja[0]).toBeCloseTo(70, 0);
    expect(cuadrado.caja[2]).toBeCloseTo(70, 0);
    if (modo === 'silhouette') expect(cuadrado.vol / cuadrado.caja[1]).toBeCloseTo(70 ** 2, -2);
    expect(errs).toEqual([]);
  });

  test(`${modo}: dos barras separadas 2 px salen separadas`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs = await abrirWeb(page);
    // La recta del centro entra y sale de cada barra; en el cortador, de cada pared.
    expect((await generar(page, 'barras', barras(), modo)).cruces.length).toBeGreaterThanOrEqual(modo === 'silhouette' ? 4 : 6);
    expect(errs).toEqual([]);
  });

  test(`${modo}: avisa la parte suelta que queda fuera, y la figura tenue que tapa algo opaco`, async ({ page }) => {
    test.setTimeout(120_000);
    const errs = await abrirWeb(page);
    await page.evaluate(() => (window as any).__s.getState().setActiveDialog('image'));
    const dlg = page.getByRole('dialog');
    const [tenue, suelta] = [dlg.getByText(/Las partes tenues de la imagen/), dlg.getByText(/Las partes sueltas muy pequeñas/)];
    await dlg.locator('#img-shape-mode').selectOption(modo);
    await elegirImagen(page, 'rayita-4', discoConRayita(4));
    await expect(suelta).toBeVisible();
    await expect(tenue).toHaveCount(0);
    await page.screenshot({ path: `G:/proyectos/kura3d/.eval-tmp/lote-9-contorno/aviso-suelta-${modo}.png` });
    // Desde el 0,2 % del disco la rayita es parte de la pieza: no falta nada.
    await elegirImagen(page, 'rayita-16', discoConRayita(16));
    await expect(suelta).toHaveCount(0);
    await elegirImagen(page, 'ele', eleConRayitas());
    await expect(tenue).toBeVisible();
    await expect(suelta).toHaveCount(0);
    // En Relieve no se saca ninguna figura.
    await dlg.locator('#img-shape-mode').selectOption('flat');
    await expect(tenue).toHaveCount(0);
    expect(errs).toEqual([]);
  });
}
