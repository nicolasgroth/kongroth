/**
 * @file e2e/extension-proyecto.spec.ts
 * @description Extensión de los proyectos: uno nuevo se guarda como `.kongroth` y un `.kura` de una versión anterior se
 * abre (con el botón y arrastrado), «Guardar» lo escribe con su mismo nombre y «Guardar como» propone `.kongroth`. El
 * contenido no cambia con la extensión.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { expect, test } from '@playwright/test';
import { abrirKuraPorBoton, abrirWeb, crearPrimitiva, guardarDescarga, recargar, resumenEscena, soltarArchivo, tituloProyecto, yaLoGuarde } from './qa26-helpers';

test('un `.kura` anterior se abre y se guarda con su nombre; lo nuevo y «Guardar como» van en `.kongroth`', async ({ page }) => {
  test.setTimeout(120_000);
  const errores = await abrirWeb(page, { ancho: 1024, alto: 768 });
  await crearPrimitiva(page, 'box', 'Caja', [0, 0, 0]);
  const nuevo = await guardarDescarga(page);
  expect(nuevo.nombre).toMatch(/\.kongroth$/);
  await yaLoGuarde(page);
  const escena = (await resumenEscena(page)).objetos;

  // El mismo contenido con la extensión antigua, por el botón «Abrir».
  await recargar(page, true);
  await abrirKuraPorBoton(page, { name: 'antiguo.kura', mimeType: 'application/octet-stream', buffer: nuevo.bytes });
  await expect.poll(() => tituloProyecto(page)).toContain('antiguo.kura');
  expect((await resumenEscena(page)).objetos).toEqual(escena);
  expect((await guardarDescarga(page)).nombre).toBe('antiguo.kura');
  expect((await guardarDescarga(page, 'Guardar proyecto como…')).nombre).toBe('antiguo.kongroth');

  // Y arrastrado a la ventana, con las dos extensiones.
  for (const nombre of ['soltado.kura', 'soltado.kongroth']) {
    await recargar(page, true);
    await soltarArchivo(page, nombre, nuevo.bytes);
    await expect.poll(() => tituloProyecto(page)).toContain(nombre);
    expect((await resumenEscena(page)).objetos).toEqual(escena);
  }
  expect(errores).toEqual([]);
});
