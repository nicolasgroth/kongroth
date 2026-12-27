/**
 * @file src/core/scene/threeMfReport.ts
 * @description Qué trae un 3MF ya armado: cuántas placas con piezas y qué piezas quedan fuera de su cama. Mira las mismas
 * placas y el mismo centrado de bandejas que el escritor (`slicerPlatesOf`, `centerTrays`), así el informe es del archivo y
 * no de la escena. Lo comparten la app, el comando `export_3mf` y el MCP sin interfaz. Da el aviso `EXPORT_OUTSIDE_BED`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { engineWarning, type EngineWarning } from '../../engine/engineErrors';
import { slicerPlatesOf, type SlicerPlateScene } from '../../engine/io/threeMfPlateAssign';
import { centerTrays } from '../../engine/io/threeMfTrayCentering';
import type { SceneObject } from '../../types/kura';
import type { ScenePlate } from '../../types/plates';
import { outsideBed, type BedArea } from './bedFootprint';
import { isPrintable } from './objectRole';
import { exportPlateOf } from './plateExport';
import { listNames } from './warningNames';

export interface ThreeMfReport {
  /** Placas del archivo con piezas (1 si no tiene más que la implícita). */
  plateCount: number;
  /** Piezas impresas que quedan fuera de su cama. */
  outside: SceneObject[];
}

/** Camas contra las que se mide: la del proyecto (null si no tiene límites) y las placas de la escena, con la propia de cada una. */
export interface ReportBeds {
  bed: BedArea | null;
  plates: readonly ScenePlate[];
}

/**
 * Cama de una pieza. Si el archivo lleva la cama del proyecto (`fixedBed`), el laminador la supone para todas las placas:
 * cuenta la parte común con la propia de su placa, las dos centradas en el mismo punto. Si no la lleva (un archivo por
 * placa), solo la propia. null = sin límites.
 */
function bedOf(o: SceneObject, objects: readonly SceneObject[], { bed, plates }: ReportBeds, fixedBed: boolean): BedArea | null {
  const own = (plates.length === 1 ? plates[0] : exportPlateOf(objects, plates, o))?.bed;
  if (!own || !bed || !fixedBed) return own ?? bed;
  return { widthMm: Math.min(own.widthMm, bed.widthMm), depthMm: Math.min(own.depthMm, bed.depthMm) };
}

/** Informe del 3MF que escribiría `exportSceneTo3MF` con `objects` (respecto de su cama) y esas placas. */
export function reportThreeMf(objects: readonly SceneObject[], scene: SlicerPlateScene, beds: ReportBeds): ThreeMfReport {
  const printed = objects.filter(isPrintable);
  const { plates, centered } = slicerPlatesOf(printed, scene);
  const written = centered ? centerTrays(printed, printed.length, centered).objects : printed;
  return {
    plateCount: plates ? plates.filter((p) => p.members.size > 0).length : 1,
    outside: written.filter((o) => {
      const bed = bedOf(o, objects, beds, scene.bed !== undefined);
      return bed !== null && outsideBed(o, bed);
    }),
  };
}

/**
 * Aviso `EXPORT_OUTSIDE_BED` con las piezas que quedaron fuera de su cama (ninguno si no hay). `short` abrevia los nombres
 * para un aviso en pantalla; los `ids` van siempre completos.
 */
export function outsideBedWarnings(outside: readonly SceneObject[], { short = false } = {}): EngineWarning[] {
  if (outside.length === 0) return [];
  return [engineWarning('EXPORT_OUTSIDE_BED', { count: outside.length, names: listNames(outside, short), ids: outside.map((o) => o.id).join(', ') })];
}
