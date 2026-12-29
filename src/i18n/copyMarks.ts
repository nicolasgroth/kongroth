/**
 * @file src/i18n/copyMarks.ts
 * @description Marcas con que terminan los nombres de las copias («(copia)», «(copia 2)») y de los reflejos («(espejo)»)
 * en un idioma, junto con las de los 6 para reconocer un nombre marcado en otro. Las usan la app y el motor sin app.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CopyMarks, CopyMarkSet } from '../core/scene/copyNames';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../types/kura';
import { t } from './index';

const KEYS = {
  copy: ['store.copySuffix', 'store.copySuffixN'],
  mirror: ['pattern.mirrorSuffix', 'pattern.mirrorSuffixN'],
} as const;

export type CopyMarkKind = keyof typeof KEYS;

const marksIn = (language: LanguageCode, kind: CopyMarkKind): CopyMarks => {
  const [first, numbered] = KEYS[kind];
  return { first: t(language, first), numbered: (n) => t(language, numbered, { n }) };
};

export function copyMarks(language: LanguageCode, kind: CopyMarkKind): CopyMarkSet {
  return { ...marksIn(language, kind), known: SUPPORTED_LANGUAGES.map(({ code }) => marksIn(code, kind)) };
}
