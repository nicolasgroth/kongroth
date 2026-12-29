/**
 * @file scripts/comparar-figura/comparar.grupo.ts
 * @description Un grupo de la comparación: corre sus imágenes en la versión nueva (las de `main` se guardan entre corridas), las
 * mide contra la figura dibujada y contra `main`, y deja el resultado para `informe.mjs`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SimplePolygon } from 'manifold-3d';
import { expect, it } from 'vitest';
import * as base from '@base/engine/generators';
import { generateReliefFromImage as relieveMain } from '@base/engine/imageRelief';
import * as nueva from '@nueva/engine/generators';
import { generateReliefFromImage as relieveNueva } from '@nueva/engine/imageRelief';
import { initManifoldEngine } from '../../src/engine/manifoldKernel';
import { dibujante, type Caso } from './casos';
import { contraVerdad, correr, mismaMalla, OPCIONES, peorQueMain, type Salida } from './medir';
import { explicar } from './reglas';

const env = process.env;
const [grupo, grupos] = [Number(env.KURA_GRUPO), Number(env.KURA_GRUPOS)];
const SALIDA = env.KURA_SALIDA ?? '.eval-tmp/comparar-figura/salida';
const GUARDADAS = env.KURA_BASE_SALIDAS ?? '.eval-tmp/comparar-figura/main-salidas';
const NAVEGADOR = env.KURA_NAVEGADOR ?? '.eval-tmp/comparar-figura/navegador.json';
const [SEMILLA, AZAR] = [Number(env.KURA_SEMILLA ?? 5000), Number(env.KURA_AZAR ?? 400)];

interface DelNavegador { nombre: string; w: number; h: number; rgba: string; semilla?: number; verdad?: SimplePolygon[] }

it('grupo ' + (grupo + 1), async () => {
  const wasm = await initManifoldEngine();
  const dibujo = dibujante(wasm);
  for (const d of [SALIDA, GUARDADAS]) mkdirSync(d, { recursive: true });
  const archivo = join(SALIDA, 'grupo-' + (grupo + 1) + '.json');
  rmSync(archivo, { force: true });
  const deNavegador: DelNavegador[] = existsSync(NAVEGADOR) ? JSON.parse(readFileSync(NAVEGADOR, 'utf8')) : [];
  const pedidas: Array<() => Caso> = [
    ...dibujo.lista().map((c) => () => c),
    ...deNavegador.map((c) => (): Caso => ({
      nombre: c.nombre, grupo: c.verdad ? 'navegador' : 'real', w: c.w, h: c.h, rgba: new Uint8ClampedArray(Buffer.from(c.rgba, 'base64')),
      verdad: c.verdad && dibujo.poly(c.verdad),
    })),
    ...Array.from({ length: AZAR }, (_, i) => () => dibujo.alAzar(SEMILLA + i)),
  ];
  const resultados = [];
  for (let k = grupo; k < pedidas.length; k += grupos) {
    const caso = pedidas[k]();
    const huella = createHash('sha256').update(caso.w + 'x' + caso.h).update(caso.rgba).digest('hex').slice(0, 24);
    const guardada = join(GUARDADAS, huella + '.json');
    if (!existsSync(guardada)) writeFileSync(guardada, JSON.stringify(await correr(base, caso)));
    const enMain: Salida = JSON.parse(readFileSync(guardada, 'utf8'));
    const enNueva = await correr(nueva, caso);
    const contra = (s: Salida) => (caso.verdad && !s.error ? contraVerdad(wasm, s.contorno, caso.verdad, caso.w, caso.h) : null);
    const [main, version] = [contra(enMain), contra(enNueva)];
    // Los dos contornos exactos, a la milésima de punto: una excepción aceptada vale solo para ellos.
    const redondos = [enMain.contorno, enNueva.contorno].map((c) => c.map((r) => r.map((p) => p.map((v) => Math.round(v * 1000)))));
    const huellaContornos = createHash('sha256').update(JSON.stringify(redondos)).digest('hex').slice(0, 16);
    const { porRegla, sinRegla } = explicar(wasm, caso, enMain.contorno, enNueva.contorno);
    // Relieve y litofanía no usan la figura: tienen que salir idénticos.
    const opciones = { ...OPCIONES, rgba: caso.rgba, pixelWidth: caso.w, pixelHeight: caso.h };
    const otrosModosIguales = caso.grupo === 'azar'
      || (mismaMalla(relieveMain({ ...opciones, shapeMode: 'flat' }), relieveNueva({ ...opciones, shapeMode: 'flat' }))
        && mismaMalla(base.generateCylindricalLithophane({ ...opciones, shapeMode: 'cylindrical' }), nueva.generateCylindricalLithophane({ ...opciones, shapeMode: 'cylindrical' })));
    const { contorno: _m, ...datosMain } = enMain;
    const { contorno: _n, ...datosNueva } = enNueva;
    resultados.push({
      nombre: caso.nombre, huella: huellaContornos, grupo: caso.grupo, clase: caso.clase, main: { ...datosMain, ...main }, nueva: { ...datosNueva, ...version },
      peor: caso.verdad ? peorQueMain(main, version) : enNueva.error && !enMain.error ? ['no sale pieza'] : [], porRegla, sinRegla, otrosModosIguales,
      ...(env.KURA_CONTORNOS || caso.grupo === 'real' ? { contornos: { main: enMain.contorno, nueva: enNueva.contorno }, w: caso.w, h: caso.h } : {}),
    });
  }
  writeFileSync(archivo, JSON.stringify({ pedidas: pedidas.length, resultados }));
  expect(resultados.length).toBeGreaterThan(0);
});
