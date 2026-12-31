/**
 * @file src/store/importExceedsBed.ts
 * @description Lo primero que se importa y no cabe en la cama: qué se mide, contra qué cama, con qué texto y cuándo se
 * calla. Sin placas se mide junto todo lo que quedó centrado; con placas, cada pieza contra la cama de la suya. En los dos
 * casos cuenta solo lo que se imprime, medido por sus vértices. Lo que buscó un hueco y no lo halló tiene otro aviso
 * (`toast.placedOutsideBed`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { copyBedFor, type CopyBedSource } from '../core/scene/activePlateBed';
import { fitTogether, jointSize } from '../core/scene/bedFootprint';
import { outsideOwnBed } from '../core/scene/copiesOutside';
import type { BedSize } from '../core/scene/freeSpot';
import { isPrintable } from '../core/scene/objectRole';
import { listNames } from '../core/scene/warningNames';
import { t } from '../i18n';
import type { LanguageCode, SceneObject } from '../types/kura';

/** Medidas de unas piezas y de la cama donde no caben, escritas para el texto de un aviso. */
export type ExceededSize = Record<'w' | 'd' | 'bw' | 'bd', string>;

/**
 * Medidas en planta de unas piezas tomadas juntas, si no caben en `bed` tal como están; `null` si caben, si ninguna se
 * imprime (huecos, referencias, ocultas) o si no hay una cama de la que salirse.
 */
export function exceededSize(language: LanguageCode, pieces: readonly SceneObject[], bed: BedSize | null, source?: CopyBedSource): ExceededSize | null {
  if (!bed || (source && copyBedFor(source).unlimited)) return null;
  const printed = pieces.filter(isPrintable);
  if (fitTogether(printed, { widthMm: bed.width, depthMm: bed.depth })) return null;
  const { widthMm, depthMm } = jointSize(printed);
  // Con decimales: redondeadas a enteros, 256,3 mm «no caben» en 256.
  const { format } = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  return { w: format(widthMm), d: format(depthMm), bw: format(bed.width), bd: format(bed.depth) };
}

export interface ImportedOnBed {
  /** Ids de lo que quedó centrado sin buscar hueco: lo primero de una escena vacía. */
  centered: readonly string[];
  /** La escena con lo importado ya puesto, en pose de impresión. */
  scene: readonly SceneObject[];
  /** Cama donde se centró. */
  bed: BedSize | null;
  /** Placas y cama del proyecto, con las que trajo el archivo. */
  source?: CopyBedSource;
}

/** Aviso (ninguno o uno) de que lo importado no cabe en su cama. */
export function importBedNotice(language: LanguageCode, { centered, scene, bed, source }: ImportedOnBed): { text: string; objectIds: string[] } | null {
  const ids = new Set(centered);
  if (source?.plates?.length) {
    const outside = outsideOwnBed(scene, ids, source);
    if (outside.length === 0) return null;
    return { text: t(language, 'importReal.outsidePlateBed', { count: outside.length, names: listNames(outside, true) }), objectIds: outside.map((o) => o.id) };
  }
  const size = exceededSize(language, scene.filter((o) => ids.has(o.id)), bed, source);
  return size && { text: t(language, 'importReal.exceedsBed', size), objectIds: [...centered] };
}
