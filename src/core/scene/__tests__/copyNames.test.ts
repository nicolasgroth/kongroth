/**
 * @file src/core/scene/__tests__/copyNames.test.ts
 * @description Nombres de las copias: el primero lleva la marca del idioma; si está en uso, se numera; duplicar una copia sigue
 * la cuenta y varias a la vez no se repiten entre sí.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { copyMarks } from '../../../i18n/copyMarks';
import { copyNamer, freeName } from '../copyNames';

const ES = copyMarks('es', 'copy');
const ZH = copyMarks('zh', 'copy');

describe('copyNamer', () => {
  it('la primera copia lleva la marca y las siguientes, un número', () => {
    const name = copyNamer(['Cubo 1'], ES);
    expect([name('Cubo 1'), name('Cubo 1'), name('Cubo 1')]).toEqual(['Cubo 1 (copia)', 'Cubo 1 (copia 2)', 'Cubo 1 (copia 3)']);
  });

  it('salta los nombres que ya están en uso, también los que escribió el usuario', () => {
    expect(copyNamer(['Cubo 1', 'Cubo 1 (copia)', 'Cubo 1 (copia 3)'], ES)('Cubo 1')).toBe('Cubo 1 (copia 2)');
  });

  it('duplicar una copia sigue la cuenta del original en vez de repetir la marca', () => {
    expect(copyNamer(['Cubo 1', 'Cubo 1 (copia)'], ES)('Cubo 1 (copia)')).toBe('Cubo 1 (copia 2)');
    expect(copyNamer(['Cubo 1 (copia 12)', 'Cubo 1 (copia)'], ES)('Cubo 1 (copia 12)')).toBe('Cubo 1 (copia 2)');
    expect(copyNamer(['方块 （副本）'], ZH)('方块 （副本）')).toBe('方块 （副本 2）');
  });

  it('un nombre que solo contiene la marca, o la lleva en medio, es un nombre como cualquiera', () => {
    expect(copyNamer(['(copia)'], ES)('(copia)')).toBe('(copia) (copia)');
    expect(copyNamer([], ES)('Tapa (copia) roja')).toBe('Tapa (copia) roja (copia)');
  });
});

describe('copyNamer con marcas de otro idioma', () => {
  it('la marca de otro idioma se cambia por una sola del activo, y la cuenta sigue', () => {
    expect(copyNamer(['X', 'X (copy)'], ES)('X (copy)')).toBe('X (copia)');
    expect(copyNamer(['X (copy 4)', 'X (copia)'], ES)('X (copy 4)')).toBe('X (copia 2)');
    expect(copyNamer(['X （副本）'], ES)('X （副本）')).toBe('X (copia)');
  });

  it('dos marcas ya encimadas quedan en una', () => {
    expect(copyNamer(['X (copia) (copy)'], ES)('X (copia) (copy)')).toBe('X (copia)');
    expect(copyNamer(['X (copia 2) （副本 3） (Kopie)'], ZH)('X (copia 2) （副本 3） (Kopie)')).toBe('X （副本）');
  });

  it('un paréntesis que no es de copia es parte del nombre, y un reflejo no es una copia', () => {
    expect(copyNamer([], ES)('Tapa (grande)')).toBe('Tapa (grande) (copia)');
    expect(copyNamer([], ES)('Tapa (espejo)')).toBe('Tapa (espejo) (copia)');
    expect(copyNamer(['Tapa (mirror)'], copyMarks('es', 'mirror'))('Tapa (mirror)')).toBe('Tapa (espejo)');
  });
});

describe('freeName', () => {
  it('conserva un nombre libre y numera el que ya está en uso', () => {
    expect(freeName('Patrón de A ×3', ['A'])).toBe('Patrón de A ×3');
    expect(freeName('Patrón de A ×3', ['Patrón de A ×3', 'Patrón de A ×3 (2)'])).toBe('Patrón de A ×3 (3)');
  });

  it('con un largo máximo recorta el nombre base, no el número', () => {
    expect(freeName('abcdefgh', ['abcdef'], 6)).toBe('ab (2)');
  });
});
