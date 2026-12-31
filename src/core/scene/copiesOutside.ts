/**
 * @file src/core/scene/copiesOutside.ts
 * @description Aviso de las copias recién creadas (Patrón o duplicar) que no caben en la cama de su placa, medidas en pose
 * de impresión. Usa el mismo código que la exportación 3MF (`EXPORT_OUTSIDE_BED`) con el motivo `copies`, que cambia solo
 * el texto. «Estudio 3D Libre» no tiene cama de la que salirse. Lo comparten la app, los comandos y el MCP sin interfaz. La
 * medida (`outsideOwnBed`) la usa también el aviso de importar.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { EngineWarning } from '../../engine/engineErrors';
import type { SceneObject } from '../../types/kura';
import { copyBedFor, projectBed, type CopyBedSource } from './activePlateBed';
import { outsideBed } from './bedFootprint';
import { isPrintable } from './objectRole';
import { adoptNewPieces } from './plateAdopt';
import { outsideBedWarnings } from './threeMfReport';

/** Piezas `ids` que se salen de la cama de su placa. `printObjects` es la escena en pose de impresión con ellas ya puestas. */
export function outsideOwnBed(printObjects: readonly SceneObject[], ids: ReadonlySet<string>, source: CopyBedSource): SceneObject[] {
  // Una pieza sin placa se mide contra la que le tocará: la que tiene debajo o la activa.
  const before = printObjects.filter((o) => !ids.has(o.id));
  const placed = adoptNewPieces(before, printObjects, source.plates ?? [], source.activePlateId, projectBed(source)) ?? printObjects;
  return placed.filter((o) => {
    if (!ids.has(o.id) || !isPrintable(o)) return false;
    const { bed, unlimited } = copyBedFor(source, o.plateRef);
    if (!bed || unlimited) return false;
    const [ox, oz] = bed.origin ?? [0, 0];
    const [x, y, z] = o.position;
    return outsideBed({ ...o, position: [x - ox, y, z - oz] }, { widthMm: bed.width, depthMm: bed.depth });
  });
}

/** Aviso (ninguno o uno) por las copias que devuelve `outsideOwnBed`; `short` abrevia los nombres, para la pantalla. */
export function copiesOutsideWarnings(outside: readonly SceneObject[], options?: { short?: boolean }): EngineWarning[] {
  return outsideBedWarnings(outside, options).map((w) => ({ ...w, params: { ...w.params, reason: 'copies' } }));
}

/** Aviso de una pieza recién creada que no cupo en la cama y quedó junto a ella (el mismo texto que muestra la app). */
export function placedOutsideWarnings(piece: SceneObject): EngineWarning[] {
  return outsideBedWarnings([piece]).map((w) => ({ ...w, params: { ...w.params, reason: 'placed' } }));
}
