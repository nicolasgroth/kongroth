/**
 * @file src/brandAssets.ts
 * @description Rutas de los archivos de la marca (ícono y logos en `public/branding/`), resueltas con
 * `import.meta.env.BASE_URL` para que funcionen también si la app se publica bajo una subruta. Separado de
 * `brand.ts` porque ese módulo lo usa también el servidor MCP en Node, donde `import.meta.env` no existe.
 * `index.html` no puede importar esta constante: allí la ruta del favicon queda escrita con un comentario.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

const base = import.meta.env.BASE_URL ?? '/';
const asset = (name: string) => `${base.endsWith('/') ? base : `${base}/`}branding/${name}`;

/** Variante para fondo claro (`light`) y para fondo oscuro (`dark`), con su tamaño de dibujo. */
export interface ThemedAsset {
  light: string;
  dark: string;
  width: number;
  height: number;
}

const themed = (name: string, width: number, height: number): ThemedAsset => ({
  light: asset(`${name}-claro.svg`),
  dark: asset(`${name}-oscuro.svg`),
  width,
  height,
});

/** Emblema redondo (Ajustes). */
export const BRAND_ICON = asset('icono.svg');
/** Emblema simplificado, para 32 px o menos (barra superior y pestaña del navegador). */
export const BRAND_ICON_SMALL = asset('icono-chico.svg');

export const BRAND_LOGOS = {
  /** Gorila, nombre, bajada y firma (Acerca de, README). */
  full: themed('logo', 914, 880),
  /** Nombre con el emblema en la primera O (Ajustes). */
  short: themed('logo-corto', 866, 110),
  /** Solo las letras, para ir junto al emblema (barra superior). */
  letters: themed('letras', 854, 101),
} as const;

export type BrandLogoVariant = keyof typeof BRAND_LOGOS;

/** Capas de la ventana de inicio. El fondo comparte coordenadas con el gorila: sus aristas nacen del contorno. */
export const SPLASH_GORILLA = asset('inicio-gorila.svg');
export const SPLASH_WIREFRAME = asset('inicio-malla.svg');
export const SPLASH_BACKDROP = themed('inicio-fondo', 3600, 2000);
export const SPLASH_LETTERING = themed('inicio-rotulo', 854, 272);
