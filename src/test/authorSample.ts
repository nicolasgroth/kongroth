/**
 * @file src/test/authorSample.ts
 * @description Muestras 3MF que se entregan para abrir en un laminador: una con dos o más placas tiene que llevar el
 * perfil de la impresora, porque sin él el laminador la abre en una sola placa. `writeAuthorSample` es la única forma de
 * escribirlas y falla si falta.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { strFromU8, unzipSync } from 'fflate';
import { extractSlicerProjectSample } from '../engine/io/slicerProjectSample';

interface NodeFs {
  mkdirSync(path: string, options: { recursive: true }): void;
  writeFileSync(path: string, data: Uint8Array): void;
}
const nodeFs = () => (globalThis as unknown as { process: { getBuiltinModule: (id: string) => NodeFs } }).process.getBuiltinModule('node:fs');

/** Por qué la muestra no sirve para verla en un laminador, o null si sirve. */
export function authorSampleProblem(bytes: Uint8Array): string | null {
  const settings = unzipSync(bytes, { filter: (f) => f.name === 'Metadata/model_settings.config' })['Metadata/model_settings.config'];
  const plates = (settings ? strFromU8(settings) : '').match(/<plate>/g)?.length ?? 0;
  if (plates < 2 || extractSlicerProjectSample(bytes).ok) return null;
  return `lleva ${plates} placas y no el perfil de la impresora: el laminador la abriría en una sola`;
}

/** Escribe la muestra en `dir`, o falla sin escribir nada si no sirve. */
export function writeAuthorSample(dir: string, name: string, bytes: Uint8Array): void {
  const problem = authorSampleProblem(bytes);
  if (problem) throw new Error(`La muestra «${name}» ${problem}.`);
  nodeFs().mkdirSync(dir, { recursive: true });
  nodeFs().writeFileSync(`${dir}/${name}`, bytes);
}
