/**
 * @file src/core/scene/copiesOutside.ts
 * @description Aviso de las copias recién creadas (Patrón o duplicar) que no caben en la cama de su placa, medidas en pose
 * de impresión. Usa el mismo código que la exportación 3MF (`EXPORT_OUTSIDE_BED`) con el motivo `copies`, que cambia solo
 * el texto. «Estudio 3D Libre» no tiene cama de la que salirse. Lo comparten la app, los comandos y el MCP sin interfaz.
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

/** Avisos (ninguno o uno) por las piezas `ids` de `printObjects`, la escena en pose de impresión con las copias ya puestas. */
export function copiesOutsideWarnings(
  printObjects: readonly SceneObject[], ids: ReadonlySet<string>, source: CopyBedSource, options?: { short?: boolean },
): EngineWarning[] {
  // Una copia sin placa se mide contra la que le tocará: la que tiene debajo o la activa.
  const before = printObjects.filter((o) => !ids.has(o.id));
  const placed = adoptNewPieces(before, printObjects, source.plates ?? [], source.activePlateId, projectBed(source)) ?? printObjects;
  const outside = placed.filter((o) => {
    if (!ids.has(o.id) || !isPrintable(o)) return false;
    const { bed, unlimited } = copyBedFor(source, o.plateRef);
    if (!bed || unlimited) return false;
    const [ox, oz] = bed.origin ?? [0, 0];
    const [x, y, z] = o.position;
    return outsideBed({ ...o, position: [x - ox, y, z - oz] }, { widthMm: bed.width, depthMm: bed.depth });
  });
  return outsideBedWarnings(outside, options).map((w) => ({ ...w, params: { ...w.params, reason: 'copies' } }));
}
