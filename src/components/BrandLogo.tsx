/**
 * @file src/components/BrandLogo.tsx
 * @description Logo de la marca (completo, corto o solo letras). Elige la versión clara u oscura según el esquema
 * de color activo (el texto del logo claro no se lee sobre fondo oscuro) y toma el texto alternativo de `BRAND`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import React from 'react';
import { BRAND } from '../brand';
import { BRAND_LOGOS, type BrandLogoVariant } from '../brandAssets';
import { t } from '../i18n';
import { useKuraStore } from '../store/useKuraStore';
import { useResolvedDarkScheme } from './dialogs/useResolvedDarkScheme';
import '../styles/brandLogo.css';

/** Ruta del logo según el esquema resuelto. */
export function brandLogoSrc(variant: BrandLogoVariant, dark: boolean): string {
  return dark ? BRAND_LOGOS[variant].dark : BRAND_LOGOS[variant].light;
}

export interface BrandLogoProps {
  variant?: BrandLogoVariant;
  /** Ancho en px (el alto sale de la proporción). */
  width?: number;
  className?: string;
  /** Sin texto alternativo: el nombre ya lo dice otro elemento al lado. */
  decorative?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ variant = 'full', width = 240, className, decorative = false }) => {
  const language = useKuraStore((s) => s.language);
  const colorScheme = useKuraStore((s) => s.colorScheme);
  const dark = useResolvedDarkScheme(colorScheme);
  return (
    <img
      src={brandLogoSrc(variant, dark)}
      alt={decorative ? '' : t(language, 'app.lockupAlt', { name: BRAND.name })}
      className={className ? `kura-brand-logo ${className}` : 'kura-brand-logo'}
      width={width}
      height={Math.round((width * BRAND_LOGOS[variant].height) / BRAND_LOGOS[variant].width)}
      data-brand-scheme={dark ? 'dark' : 'light'}
    />
  );
};
