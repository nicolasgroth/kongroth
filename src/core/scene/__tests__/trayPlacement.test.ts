/**
 * @file src/core/scene/__tests__/trayPlacement.test.ts
 * @description Reparto de bandejas importadas entre placas: orden (activa primero), placas bloqueadas, la que no cabe y
 * cuándo no se toca nada.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { FootprintXZ } from '../../../engine/io/importPlacement';
import { DEFAULT_PRINTER_PROFILES } from '../../../types/kura';
import type { ScenePlate } from '../../../types/plates';
import { placeTrays, type TraySpot } from '../trayPlacement';

const plate = (id: string, x: number, extra: Partial<ScenePlate> = {}): ScenePlate => ({ id, name: id, origin: [x, 0], locked: false, ...extra } as ScenePlate);
const source = (plates: ScenePlate[], activePlateId: string | null = plates[0]?.id ?? null, showPrintVolume = true) => ({
  plates, activePlateId, customBedDimensions: null,
  printerProfile: { ...DEFAULT_PRINTER_PROFILES[0], bedWidthMm: 200, bedDepthMm: 200, showPrintVolume },
});
/** Bandeja cuadrada de `size` mm hecha de dos piezas, centrada en `x`. */
const tray = (size: number, x: number) => {
  const h = size / 2;
  return { boxes: [{ minX: x - h, maxX: x - 5, minZ: -h, maxZ: h }, { minX: x + 5, maxX: x + h, minZ: -h, maxZ: h }] };
};
const centerX = (t: { boxes: FootprintXZ[] }, spot: TraySpot) => (t.boxes[0].minX + t.boxes[1].maxX) / 2 + spot.move[0];

describe('placeTrays', () => {
  it('sin placas, o si cada bandeja ya cae entera en una, no reparte nada', () => {
    expect(placeTrays([tray(180, 0)], [], source([]))).toBeNull();
    expect(placeTrays([tray(180, 0), tray(180, 300)], [], source([plate('a', 0), plate('b', 300)]))).toBeNull();
  });

  it('una bandeja por placa, desde la activa; salta la bloqueada', () => {
    const trays = [tray(180, 0), tray(180, 150)];
    expect(placeTrays(trays, [], source([plate('a', 0), plate('b', 300)], 'b'))!.map((s) => [s.plateId, s.fits])).toEqual([['b', true], ['a', true]]);
    const spots = placeTrays(trays, [], source([plate('a', 0), plate('b', 300, { locked: true }), plate('c', 600)]))!;
    expect(spots.map((s) => s.plateId)).toEqual(['a', 'c']);
    expect(centerX(trays[1], spots[1])).toBeCloseTo(600, 6);
  });

  it('la que no cabe queda al costado de todas las camas y se informa', () => {
    const trays = [tray(180, 0), tray(180, 150), tray(180, 340)];
    const spots = placeTrays(trays, [], source([plate('a', 0), plate('b', 300)]))!;
    expect(spots.map((s) => s.fits)).toEqual([true, true, false]);
    expect(centerX(trays[2], spots[2]) - 90).toBeGreaterThanOrEqual(400);
  });

  it('en «Estudio 3D Libre» no hay cama de la que quedar fuera', () => {
    const spots = placeTrays([tray(180, 0), tray(180, 100)], [{ minX: -90, maxX: 90, minZ: -90, maxZ: 90 }], source([plate('a', 0)], 'a', false))!;
    expect(spots.every((s) => s.fits)).toBe(true);
  });
});
