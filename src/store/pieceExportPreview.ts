/**
 * @file src/store/pieceExportPreview.ts
 * @description Qué traería el 3MF de una petición: cuántas piezas saldrían como un objeto con sus partes (lote
 * feat/exportar-piezas-3mf) y cuántas placas con piezas llevaría cada archivo. El diálogo muestra la casilla «Exportar
 * cada pieza como un objeto con sus partes» solo si hay al menos una pieza así, y con dos o más placas y sin el perfil del
 * laminador avisa que se abrirán en una sola. Recorre los mismos caminos que `exportModel` (alcance, selección, placas, un archivo por pieza o por
 * placa, escena completa) y aplica la misma regla del escritor (`piecePartGroups` de `engine/io/threeMfPieces.ts`); no
 * escribe nada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { planPlateExport } from '../core/scene/plateExport';
import { isPrintable } from '../core/scene/objectRole';
import { exportedPieceGroups, piecePartGroups } from '../engine/io/threeMfPieces';
import { filledPlateCount, slicerPlatesOf } from '../engine/io/threeMfPlateAssign';
import type { SlicerProjectSample } from '../engine/io/slicerProjectSample';
import type { SceneGroup, SceneObject } from '../types/kura';
import type { ScenePlate } from '../types/plates';
import { selectExportTargets } from './exportTargets';
import type { ExportRequest } from './modelIoActions';
import { fullSceneObjects, onlyPlate, plateGridBedOf, singleFilePlan, threeMfSceneOf } from './plateExportFlow';
import { printPosedObjects } from './sceneLayout';
import { hasSplitParts, printLayoutTargets } from './splitExport';

/** Estado que mira la vista previa (el mismo que usa `exportModel`). */
export interface PieceExportState {
  objects: SceneObject[];
  selectedIds: string[];
  groups?: SceneGroup[];
  plates?: ScenePlate[];
  layout?: import('../types/plates').SceneLayout;
  printerProfile: { bedWidthMm?: number; bedDepthMm?: number };
  customBedDimensions?: { width: number; depth?: number } | null;
}

export interface ThreeMfPreview {
  /** Piezas de dos o más partes que irían como un objeto (0 si no es 3MF o no hay ninguna). */
  pieces: number;
  /** Placas con piezas de cada archivo (1 si no es 3MF o si va un archivo por placa o por pieza). */
  plateCount: number;
}

const onePlate = (pieces: number): ThreeMfPreview => ({ pieces, plateCount: 1 });

/** Lo que traería el 3MF de `request`; `profile`: perfil del laminador cargado, cuya cama manda si se sabe. */
export function previewThreeMf(
  state: PieceExportState, request: Omit<ExportRequest, 'fileName' | 'piecesAsObjects'>, profile: SlicerProjectSample | null = null,
): ThreeMfPreview {
  if (request.format !== '3mf') return onePlate(0);
  const plates = state.plates ?? [];
  const inScope = selectExportTargets(printPosedObjects(state), state.selectedIds, request.scope === 'selection').targets;
  const scoped = request.plateId ? onlyPlate(inScope, plates, request.plateId) : inScope;
  if (scoped.length === 0) return onePlate(0);
  const splitMode = hasSplitParts(scoped) ? request.splitMode : request.perObject ? 'perPiece' : undefined;
  // Un archivo por pieza (o por objeto de un grupo): cada pieza vinculada va en su archivo, sin placas.
  if (splitMode === 'perPiece') return onePlate(piecePartGroups(scoped).length);
  if (splitMode === 'printLayout') {
    return onePlate(exportedPieceGroups(printLayoutTargets(scoped, plateGridBedOf(state, profile).widthMm)).length);
  }
  const byPlate = planPlateExport(scoped, plates);
  // Un 3MF por placa: cada archivo con lo de su placa.
  if (byPlate.buckets.length >= 2 && request.plateMode === 'perPlate') {
    return onePlate(byPlate.buckets.reduce((n, b) => n + exportedPieceGroups(b.objects).length, 0));
  }
  const fullScene = request.scope === 'scene' && !request.plateId;
  const single = singleFilePlan(scoped, plates, fullScene ? fullSceneObjects(state) : undefined);
  const scene = threeMfSceneOf(state, single.plateLayout, fullScene, profile);
  return {
    pieces: exportedPieceGroups(single.targets, scene).length,
    plateCount: filledPlateCount(slicerPlatesOf(single.targets.filter(isPrintable), scene)),
  };
}
