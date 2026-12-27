/**
 * @file src/core/scene/__tests__/clipPlateName.test.ts
 * @description Todo recorte de un nombre de placa (o de su cama) respeta caracteres completos: un emoji compuesto o una
 * letra con tilde combinada justo en el corte salen enteros o no salen. Un nombre que cabe no cambia.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { readSlicerPlates } from '../../../engine/io/threeMfPlates';
import { DEFAULT_PRINTER_PROFILES } from '../../../types/kura';
import type { ScenePlate } from '../../../types/plates';
import { plateBedFromProfile, setPlateBed } from '../plateBedChange';
import { clipPlateName, createPlate, editPlateDetails, MAX_PLATE_NAME, reconcilePlates, renamePlate, uniquePlateName, type PlateScene } from '../plates';

const FAMILY = '👨‍👩‍👧‍👦';
const TILDE = 'e\u0301';
/** Cada caso: nombre demasiado largo con el carácter compuesto justo en el corte, y lo que debe quedar. */
const CASES: [string, string, string][] = [
  ['emoji compuesto', `${'n'.repeat(MAX_PLATE_NAME - 4)}${FAMILY} fin`, 'n'.repeat(MAX_PLATE_NAME - 4)],
  ['letra con tilde combinada', `${'n'.repeat(MAX_PLATE_NAME - 1)}${TILDE} fin`, 'n'.repeat(MAX_PLATE_NAME - 1)],
];
const BED = { widthMm: 220, depthMm: 220, heightMm: 250 };
const plate = (id: string, name: string, x = 0): ScenePlate => ({ id, name, origin: [x, 0] });
const scene = (...plates: ScenePlate[]): PlateScene => ({ objects: [], plates });
const implicit = { id: 'p0', name: 'Placa 1' };

describe.each(CASES)('recorte del nombre de una placa: %s en el corte', (_label, long, kept) => {
  it('la función común lo deja entero o fuera', () => expect(clipPlateName(long)).toBe(kept));
  it('al renombrar, crear o editar los datos', () => {
    expect(renamePlate(scene(plate('a', 'A')), 'a', long)!.plates[0].name).toBe(kept);
    expect(createPlate(scene(plate('a', 'A')), { id: 'b', name: long, projectBed: BED, implicit })!.scene.plates[1].name).toBe(kept);
    expect(editPlateDetails(scene(plate('a', 'A')), 'a', long, '', implicit)!.plates[0].name).toBe(kept);
  });
  it('al abrir un archivo', () => expect(reconcilePlates(scene(plate('a', long))).plates[0].name).toBe(kept));
  it('al leer una placa del laminador', () => {
    const xml = `<config><plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value="${long}"/></plate></config>`;
    expect(readSlicerPlates(xml)[0].name).toBe(kept);
  });
  it('en el nombre de su cama', () => {
    const bed = plateBedFromProfile({ ...DEFAULT_PRINTER_PROFILES[0], name: long });
    expect(bed.name).toBe(kept);
    const changed = setPlateBed(scene(plate('a', 'A')), 'a', { ...bed, name: long }, { projectBed: BED, layout: 'print', ctx: { bed: BED } });
    expect(changed!.scene.plates[0].bed!.name).toBe(kept);
  });
});

describe('nombre repetido con número y nombres que caben', () => {
  it('al hacer lugar para el número no parte el emoji', () => {
    const name = 'n'.repeat(MAX_PLATE_NAME - FAMILY.length) + FAMILY;
    expect(uniquePlateName([plate('a', name)], name)).toBe(`${'n'.repeat(MAX_PLATE_NAME - FAMILY.length)}2`);
  });

  it('un nombre de hasta 80 vuelve idéntico, con emoji, tildes o espacios', () => {
    for (const name of ['Placa 1', ` ${FAMILY} `, 'n'.repeat(MAX_PLATE_NAME - 2) + TILDE, '\ud83d']) expect(clipPlateName(name)).toBe(name);
    const s = scene(plate('a', ` ${FAMILY} `));
    expect(reconcilePlates(s)).toBe(s);
  });

  it('un solo carácter más largo que el máximo no deja la placa sin nombre', () => {
    const zalgo = `a${'\u0301'.repeat(200)}`;
    expect(clipPlateName(zalgo)).toHaveLength(MAX_PLATE_NAME);
  });
});
