/**
 * @file src/store/importExceedsBed.ts
 * @description Lo primero que se importa y no cabe en la cama: cuánto mide en planta y el texto que lo avisa. Con piezas en
 * la escena no se usa: ahí se busca hueco y, si no lo hay, queda junto a la cama con otro aviso (`toast.placedOutsideBed`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { copyBedFor, type CopyBedSource } from '../core/scene/activePlateBed';
import { sceneFootprints, type BedSize } from '../core/scene/freeSpot';
import { t } from '../i18n';
import type { LanguageCode, SceneObject } from '../types/kura';

/** Exceso (mm) que no se avisa: es menos de lo que muestran las medidas del texto. */
const TOLERANCE_MM = 0.005;

export interface ExceededBed {
  width: number;
  depth: number;
  bed: BedSize;
}

/** Una planta de `width` × `depth` no cabe en la cama tal como está, sin girarla. */
export const isWiderThanBed = (width: number, depth: number, bed: BedSize): boolean =>
  width > bed.width + TOLERANCE_MM || depth > bed.depth + TOLERANCE_MM;

/** Medidas en planta de todo lo importado si no cabe en `bed`; `null` si cabe o no hay una cama de la que salirse. */
export function exceededBed(objects: readonly SceneObject[], bed: BedSize | null, source?: CopyBedSource): ExceededBed | null {
  if (!bed || (source && copyBedFor(source).unlimited)) return null;
  const boxes = sceneFootprints(objects);
  if (boxes.length === 0) return null;
  const span = (min: 'minX' | 'minZ', max: 'maxX' | 'maxZ') =>
    boxes.reduce((top, b) => Math.max(top, b[max]), -Infinity) - boxes.reduce((low, b) => Math.min(low, b[min]), Infinity);
  const width = span('minX', 'maxX');
  const depth = span('minZ', 'maxZ');
  return isWiderThanBed(width, depth, bed) ? { width, depth, bed } : null;
}

export function exceededBedText(language: LanguageCode, { width, depth, bed }: ExceededBed): string {
  const fmt = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  return t(language, 'importReal.exceedsBed', { w: fmt.format(width), d: fmt.format(depth), bw: fmt.format(bed.width), bd: fmt.format(bed.depth) });
}
