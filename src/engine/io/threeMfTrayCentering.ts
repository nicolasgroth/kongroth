/**
 * @file src/engine/io/threeMfTrayCentering.ts
 * @description Bandejas centradas al exportar a 3MF (`docs/diseno/CENTRAR_BANDEJAS_3MF.md`). Cuando las bandejas son
 * grupos raíz (no placas reales), cada una se centra en su cama según la caja XY de lo que imprime
 * (`threeMfPlateAssign.ts` dice cuándo): al importar un 3MF de varias bandejas, `importPlacement.ts` las deja una al lado de la otra sobre una sola
 * cama, y sin este paso ese corrimiento quedaba dentro del archivo. Todo lo del grupo raíz (ocultos, negativos y
 * subgrupos incluidos) se mueve junto, con el mismo mecanismo de las placas reales: `relativeToOrigin` de
 * `core/scene/plateExport.ts` y el corrimiento restado por objeto, que viaja como `plateOffset` en
 * `Metadata/kura_scene.json` para que Kurra Studio restaure cada objeto en su lugar de mundo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { relativeToOrigin } from '../../core/scene/plateExport';
import type { SceneObject } from '../../types/kura';
import { applyTransformToMesh } from '../primitives';
import type { TrayOf } from './threeMfPlateAssign';

/** Objetos ya centrados (copias; los que no se mueven, la misma referencia) y el corrimiento [X, Z] de cada uno por id. */
export interface CenteredTrays {
  objects: SceneObject[];
  offsets: Record<string, [number, number]>;
}

/**
 * Amplía `box` ([X mín, X máx, Z mín, Z máx] de mundo) con los vértices del objeto en mundo: la misma transformación
 * (`applyTransformToMesh`) con la que el escritor escribe sus vértices.
 */
function growXZ(box: number[], o: SceneObject): void {
  const p = applyTransformToMesh(o.mesh, o.position, o.rotation, o.scale).positions;
  for (let i = 0; i + 2 < p.length; i += 3) {
    const x = p[i];
    const z = p[i + 2];
    if (x < box[0]) box[0] = x;
    if (x > box[1]) box[1] = x;
    if (z < box[2]) box[2] = z;
    if (z > box[3]) box[3] = z;
  }
}

/**
 * Centra cada bandeja en su cama. `written`: objetos que se escriben; los primeros `printed` son lo impreso. El centro
 * de cada bandeja es el de la caja XY de lo que imprime; sus objetos se trasladan −centro en X/Z (la cama los vuelve a
 * colocar con la celda de `slicerPlateShift`). Lo que no está en ninguna bandeja (p. ej. lo impreso sin grupo, que va con
 * la primera placa) no cuenta para el centro y no se mueve: queda donde está respecto del centro de la cama, sin
 * `plateOffset`.
 */
export function centerTrays(written: readonly SceneObject[], printed: number, trayOf: TrayOf): CenteredTrays {
  const boxes = new Map<string, number[]>();
  for (const o of written.slice(0, printed)) {
    const tray = trayOf(o);
    if (tray === undefined) continue;
    let box = boxes.get(tray);
    if (!box) boxes.set(tray, (box = [Infinity, -Infinity, Infinity, -Infinity]));
    growXZ(box, o);
  }
  const centers = new Map<string, [number, number]>();
  for (const [tray, b] of boxes) if (b[0] <= b[1] && b[2] <= b[3]) centers.set(tray, [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2]);
  const offsets: Record<string, [number, number]> = {};
  const objects = written.map((o) => {
    const tray = trayOf(o);
    const center = tray !== undefined ? centers.get(tray) : undefined;
    if (!center) return o;
    const moved = relativeToOrigin(o, center);
    if (moved !== o) offsets[o.id] = [center[0], center[1]];
    return moved;
  });
  return { objects, offsets };
}
