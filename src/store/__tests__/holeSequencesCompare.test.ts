/**
 * @file src/store/__tests__/holeSequencesCompare.test.ts
 * @description El comparador de secuencias ve lo que tiene que ver: en lo medido en la 0.6.9 los huecos quedan lejos de su
 * pieza, y en lo medido en la rama descartada `fix/lote-7b-hueco` las copias apiladas que la 0.6.9 perforaba salen enteras.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { expect, it } from 'vitest';
import type { SequenceResult } from './holeSequences';
import { differences, lostHoles } from './holeSequencesCompare';
import main from './fixtures/holeSequencesMain.json';
import oldBranch from './fixtures/holeSequencesOldBranch.json';

const reference = main as unknown as Record<'base' | 'stacks' | 'print', SequenceResult[]>;
const discarded = oldBranch as unknown as SequenceResult[];

it('en la 0.6.9 mover la pieza y su hueco en armado los separa al imprimir', () => {
  const what = lostHoles(reference.base).map((l) => l.what);
  expect(what.filter((w) => w === 'hueco perdido').length).toBeGreaterThan(20);
  expect(what.filter((w) => w === 'pieza entera').length).toBeGreaterThan(20);
});

it('en la rama descartada, una pila que la 0.6.9 perforaba sale entera: queda sin regla', () => {
  const lost = lostHoles(discarded).filter((l) => l.what === 'pieza entera');
  expect(lost.map((l) => l.seed)).toEqual(expect.arrayContaining([4, 18]));
  const unexplained = differences(reference.stacks, discarded).filter((d) => d.rule === 'sin regla');
  expect(unexplained.map((d) => d.seed)).toEqual(expect.arrayContaining([4, 18]));
});

it('la misma medición no tiene diferencias consigo misma', () => {
  expect(differences(reference.stacks, reference.stacks)).toEqual([]);
});
