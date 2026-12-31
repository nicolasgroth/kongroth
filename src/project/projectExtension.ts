/**
 * @file src/project/projectExtension.ts
 * @description Extensión de los archivos de proyecto. Los nuevos se guardan como `.kongroth`; los `.kura` de versiones
 * anteriores se abren igual y «Guardar» los sigue escribiendo con su nombre. El contenido es el mismo en ambos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

export const PROJECT_EXTENSION = '.kongroth';
/** La de las versiones anteriores al cambio de nombre: se abre y se conserva al guardar encima, no se propone. */
const LEGACY_PROJECT_EXTENSION = '.kura';
const ANY_PROJECT_EXTENSION = /\.(kongroth|kura)$/i;

export const isProjectFileName = (name: string): boolean => ANY_PROJECT_EXTENSION.test(name);

export const stripProjectExtension = (name: string): string => name.replace(ANY_PROJECT_EXTENSION, '');

/** Extensiones que se aceptan, primero la que ya trae el nombre: los selectores completan con la primera. */
export function acceptedProjectExtensions(name = ''): string[] {
  const all = [PROJECT_EXTENSION, LEGACY_PROJECT_EXTENSION];
  return name.toLowerCase().endsWith(LEGACY_PROJECT_EXTENSION) ? all.reverse() : all;
}

/** Nombre para un archivo que todavía no existe («Guardar como», renombrar): siempre con la extensión vigente. */
export const newProjectFileName = (name: string): string => `${stripProjectExtension(name)}${PROJECT_EXTENSION}`;
