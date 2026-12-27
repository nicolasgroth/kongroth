/**
 * @file src/core/scene/trayPlacement.ts
 * @description Reparto de las bandejas de un 3MF importado entre las placas que el proyecto ya tiene: cada bandeja va
 * entera a una sola placa (primero la activa, después las demás en su orden) y ninguna pieza queda fuera de su cama. Las
 * piezas de una bandeja no se separan ni cambian de lugar entre sí. No crea placas: la bandeja que no cabe en ninguna
 * queda al costado de las camas, asignada a la activa, y se informa. Si todo quedaba bien en su sitio, no se toca nada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { FootprintXZ } from '../../engine/io/importPlacement';
import type { ScenePlate } from '../../types/plates';
import { copyBedFor, projectBed, type CopyBedSource } from './activePlateBed';
import { insideBed, overlapXZ, shiftedXZ, unionXZ } from './footprints';
import { findFreeSpot, type BedSize } from './freeSpot';
import { plateAtPoint } from './plateMove';
import { resolveActivePlate } from './plates';

/** Bandeja (o piezas sueltas del mismo archivo) con la huella de cada pieza donde quedó al importar. */
export interface ImportedTray {
  boxes: readonly FootprintXZ[];
}

/** Placa de la bandeja, cuánto se mueve [dx, dz] y si quedó dentro de la cama. */
export interface TraySpot {
  plateId: string;
  move: [number, number];
  fits: boolean;
}

interface Slot { id: string; bed: BedSize }

/** Placas donde se puede dejar una bandeja: la activa y luego las demás que no estén bloqueadas. */
function slotsOf(source: CopyBedSource, active: ScenePlate): Slot[] {
  const others = (source.plates ?? []).filter((p) => p.id !== active.id && !p.locked);
  return [active, ...others].flatMap((p) => {
    const { bed } = copyBedFor(source, p.id);
    return bed ? [{ id: p.id, bed }] : [];
  });
}

const bedArea = ({ width, depth, origin: [x, z] = [0, 0] }: BedSize): FootprintXZ => (
  { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 });

/** true si cada bandeja ya cae entera en una sola placa, dentro de su cama y sin pisar nada. */
function alreadyGood(trays: readonly ImportedTray[], occupied: readonly FootprintXZ[], source: CopyBedSource, active: ScenePlate): boolean {
  const project = projectBed(source);
  return trays.every(({ boxes }) => {
    const plates = new Set(boxes.map((b) => (plateAtPoint(source.plates ?? [], project, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2) ?? active).id));
    const [plateId] = plates;
    const { bed, unlimited } = copyBedFor(source, plateId);
    return plates.size === 1 && boxes.every((b) => (!bed || unlimited || insideBed(b, bed)) && !occupied.some((o) => overlapXZ(b, o)));
  });
}

/**
 * Placa y desplazamiento de cada bandeja, o null si no hay placas o si ya quedaban bien. `occupied` son las huellas, en
 * pose de impresión, de lo que ya estaba en la escena.
 */
export function placeTrays(trays: readonly ImportedTray[], occupied: readonly FootprintXZ[], source: CopyBedSource): TraySpot[] | null {
  const active = resolveActivePlate(source.plates ?? [], source.activePlateId);
  if (!active || alreadyGood(trays, occupied, source, active)) return null;
  const slots = slotsOf(source, active);
  const beds = (source.plates ?? []).flatMap((p) => copyBedFor(source, p.id).bed ?? []).map(bedArea);
  const taken = [...occupied];
  return trays.map(({ boxes }) => {
    const box = unionXZ(boxes);
    const size: [number, number] = [box.maxX - box.minX, box.maxZ - box.minZ];
    const settle = (spot: { x: number; z: number }, plateId: string, fits: boolean): TraySpot => {
      const move: [number, number] = [spot.x - (box.minX + box.maxX) / 2, spot.z - (box.minZ + box.maxZ) / 2];
      taken.push(shiftedXZ(box, move));
      return { plateId, move, fits };
    };
    for (const { id, bed } of slots) {
      const spot = findFreeSpot(taken, size, bed);
      if (spot.fits) return settle(spot, id, true);
    }
    // Al costado de todas las camas: sobre la de otra placa parecería suya.
    const { bed, unlimited } = copyBedFor(source, active.id);
    return settle(findFreeSpot([...taken, ...beds], size, bed), active.id, unlimited);
  });
}
