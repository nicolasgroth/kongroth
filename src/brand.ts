/**
 * @file src/brand.ts
 * @description Fuente única de verdad de la marca, autoría y licencia del producto,
 * usada por la interfaz y los exportadores de archivos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

export const BRAND = {
  name: 'Kongroth',
  /** Forma corta para lugares angostos (insignias, prefijos de consola). */
  shortName: 'Kongroth',
  /** Bajada y firma del logo: iguales en los 6 idiomas, solo en la ventana de inicio, Acerca de y el README. */
  descriptor: '3D Model Editor',
  motto: 'Make it yours.',
  author: 'Nicolás Groth',
  organization: 'ISGROTH — Innovación y Soluciones GROTH',
  license: 'AGPL-3.0-or-later',
  /** Versión de la app; debe coincidir con package.json (lo verifica una prueba). */
  version: '0.6.10',
} as const;

/** El nombre en minúsculas: archivos sin otro nombre, ids sin interfaz y la clave del servidor MCP. */
export const BRAND_SLUG = BRAND.shortName.toLowerCase();

/** Prefijo de los mensajes de consola de la app. */
export const LOG_TAG = `[${BRAND.shortName}]`;

/** Prefijo de los mensajes de consola del servidor MCP. */
export const MCP_LOG_TAG = `[${BRAND.shortName}-MCP]`;
