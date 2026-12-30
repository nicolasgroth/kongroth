/**
 * @file src/engine/io/threeMfPlateAssign.ts
 * @description Placas del laminador de un 3MF (Bambu Studio / OrcaSlicer): con placas reales de la escena, ellas mandan
 * (en su orden, vacías incluidas); sin ellas, en la escena completa, un grupo raíz por placa. Lo usan el escritor
 * (`threeMfExport.ts`) y la regla de qué partes salen juntas (`threeMfPieces.ts`), para que ambos vean las mismas placas.
 * También dice cuándo las bandejas (los grupos raíz) se centran en su cama (`threeMfTrayCentering.ts`): siempre que son
 * las placas de la escena completa y, en una selección o con una sola bandeja, solo si algo quedó fuera de la cama, todo
 * está en alguna bandeja y cada una cabe en ella.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { fitTogether, outsideBed } from '../../core/scene/bedFootprint';
import type { SceneGroup, SceneObject } from '../../types/kura';
import { validSlicerBed, type SlicerBed } from './slicerPlateGrid';
import type { ThreeMfPlateLayout } from './threeMfExport';

/** Placa del laminador: nombre e índices de lo impreso que lleva. */
export interface SlicerPlate {
  name: string;
  members: Set<number>;
}

/** Bandeja de un objeto: el id de su grupo raíz, o undefined si no está en ninguna. */
export type TrayOf = (o: SceneObject) => string | undefined;

/** Lo que decide las placas: los grupos de la escena, las placas reales y la cama. */
export interface SlicerPlateScene {
  /** Árbol de grupos (solo en el 3MF de escena completa). */
  groups?: readonly SceneGroup[];
  /**
   * Árbol de grupos cuando sale solo una parte de la escena (selección, objetos pedidos): el archivo no cambia mientras
   * todo quede dentro de la cama; si algo queda fuera, sus grupos raíz son las bandejas (`shiftedTraysFit`).
   */
  trays?: readonly SceneGroup[];
  plateLayout?: ThreeMfPlateLayout;
  /** Cama del laminador; sin ella no hay bandejas que centrar. */
  bed?: SlicerBed;
}

/** Placas del laminador de lo impreso. */
export interface SlicerPlates {
  /** null = una sola placa implícita. */
  plates: SlicerPlate[] | null;
  /** Placa (desde 0) de cada objeto impreso. */
  plateIndex: number[];
  /** Bandeja de cada objeto, si el escritor tiene que centrarlas en su cama; undefined = todo queda donde está. */
  centered?: TrayOf;
}

/** Placas del archivo con piezas (1 si no tiene más que la implícita). */
export const filledPlateCount = ({ plates }: Pick<SlicerPlates, 'plates'>): number =>
  plates ? plates.filter((p) => p.members.size > 0).length : 1;

/**
 * Placas del laminador desde las placas reales, en su orden y con las vacías incluidas (el laminador guarda una placa
 * vacía como `<plate>` sin `<model_instance>`): así la numeración y la celda de la rejilla calzan con la app. null si
 * quedan menos de dos placas o ninguna con piezas.
 */
function realPlates(printed: readonly SceneObject[], layout: ThreeMfPlateLayout): SlicerPlate[] | null {
  const index = new Map(printed.map((o, i) => [o.id, i]));
  const owned = new Set<number>();
  const plates: SlicerPlate[] = [];
  for (const plate of layout.plates) {
    const members = new Set<number>();
    for (const id of plate.objectIds) {
      const i = index.get(id);
      if (i === undefined || owned.has(i)) continue;
      members.add(i);
      owned.add(i);
    }
    plates.push({ name: plate.name, members });
  }
  // Lo impreso que no nombra ninguna placa (no debería pasar) va con la primera: nunca queda fuera del archivo.
  if (plates.length > 0) for (let i = 0; i < printed.length; i++) if (!owned.has(i)) plates[0].members.add(i);
  return plates.length >= 2 && owned.size > 0 ? plates : null;
}

/** Grupo raíz de un grupo (por id), acotado ante ciclos; undefined si el id no es de ningún grupo. */
function rootById(groups: readonly SceneGroup[]): (id: string | undefined) => SceneGroup | undefined {
  const byId = new Map(groups.map((g) => [g.id, g]));
  return (id) => {
    let g = id !== undefined ? byId.get(id) : undefined;
    for (let steps = 0; g?.parentId !== undefined && byId.has(g.parentId) && steps < groups.length; steps++) g = byId.get(g.parentId);
    return g;
  };
}

/**
 * Bandeja de cada objeto. Una parte sin grupo va con la bandeja de las otras partes impresas de su pieza (`pieceRef`):
 * si se centrara solo una de ellas, la pieza saldría desarmada. Si esas partes están en dos bandejas no hay una que elegir
 * y la suelta queda sin bandeja.
 */
function trayRootOf(printed: readonly SceneObject[], groups: readonly SceneGroup[]): (o: SceneObject) => SceneGroup | undefined {
  const rootOf = rootById(groups);
  /** Bandeja de cada pieza; null = sus partes están en más de una. */
  const rootOfPiece = new Map<string, SceneGroup | null>();
  for (const o of printed) {
    const root = o.pieceRef !== undefined ? rootOf(o.groupRef) : undefined;
    if (!root) continue;
    const known = rootOfPiece.get(o.pieceRef!);
    rootOfPiece.set(o.pieceRef!, known === undefined || known === root ? root : null);
  }
  return (o) => rootOf(o.groupRef) ?? (o.pieceRef !== undefined ? rootOfPiece.get(o.pieceRef) ?? undefined : undefined);
}

/**
 * Placas del laminador: una por grupo raíz con algo impreso, si son dos o más. Lo impreso que no está en ningún grupo va
 * con la primera, como en `realPlates` (nunca queda fuera del archivo); no es parte de su bandeja.
 */
function scenePlates(printed: readonly SceneObject[], rootOf: (o: SceneObject) => SceneGroup | undefined): SlicerPlate[] | null {
  const plates = new Map<string, SlicerPlate>();
  const loose: number[] = [];
  for (let i = 0; i < printed.length; i++) {
    const root = rootOf(printed[i]);
    if (!root) {
      loose.push(i);
      continue;
    }
    let plate = plates.get(root.id);
    if (!plate) plates.set(root.id, (plate = { name: root.name, members: new Set() }));
    plate.members.add(i);
  }
  if (plates.size < 2) return null;
  const list = [...plates.values()];
  for (const i of loose) list[0].members.add(i);
  return list;
}

/**
 * Bandejas corridas que se pueden centrar: algo se sale de la cama, todo está en alguna bandeja y cada una cabe. Con
 * piezas fuera de las bandejas no se mueve nada (una bandeja podría quedar encima de ellas), y si una no cabe tampoco:
 * centrarla sacaría lo que hoy está dentro.
 */
function shiftedTraysFit(printed: readonly SceneObject[], trayOf: TrayOf, bed: SlicerBed): boolean {
  if (!printed.some((o) => outsideBed(o, bed))) return false;
  const trays = new Map<string, SceneObject[]>();
  for (const o of printed) {
    const tray = trayOf(o);
    if (tray === undefined) return false;
    const members = trays.get(tray);
    if (members) members.push(o);
    else trays.set(tray, [o]);
  }
  return [...trays.values()].every((members) => fitTogether(members, bed));
}

/**
 * Placas del laminador de lo impreso (`printed`). Con piezas en varias placas reales, ellas definen las placas; sin placas
 * reales, los grupos raíz. Si todo lo impreso está en una sola placa real, manda ella mientras las piezas queden dentro de
 * su cama; si no, valen las bandejas corridas, como sin placas. Un `plateLayout` que solo trae `scenePlates` (una placa en
 * el origen) no cambia las placas del laminador.
 */
export function slicerPlatesOf(printed: readonly SceneObject[], scene: SlicerPlateScene): SlicerPlates {
  const { plateLayout, groups, trays } = scene;
  const bed = validSlicerBed(scene.bed) ? scene.bed : undefined;
  const realLayout = plateLayout && (plateLayout.plates.length > 0 || plateLayout.offsets) ? plateLayout : undefined;
  let plates = realLayout ? realPlates(printed, realLayout) : null;
  let centered: TrayOf | undefined;
  const tree = groups ?? trays;
  if (!plates && tree) {
    const rootOf = trayRootOf(printed, tree);
    const trayOf: TrayOf = (o) => rootOf(o)?.id;
    const byTray = scenePlates(printed, rootOf);
    if ((byTray && groups && !realLayout) || (bed && shiftedTraysFit(printed, trayOf, bed))) {
      plates = byTray;
      centered = bed && trayOf;
    }
  }
  const plateIndex = new Array<number>(printed.length).fill(0);
  plates?.forEach((p, i) => p.members.forEach((m) => { plateIndex[m] = i; }));
  return { plates, plateIndex, ...(centered ? { centered } : {}) };
}
