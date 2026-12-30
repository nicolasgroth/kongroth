/**
 * @file src/store/__tests__/holeSequencesCompare.test.ts
 * @description El comparador de secuencias ve lo que tiene que ver: en lo medido en la 0.6.9 los huecos quedan lejos de su
 * pieza, y en lo medido en la rama descartada `fix/lote-7b-hueco` las copias apiladas que la 0.6.9 perforaba salen enteras.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { runSequences, type SequenceResult } from './holeSequences';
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

describe('esta versión', () => {
  it.each(['base', 'stacks'] as const)('%s: ningún hueco deja su pieza, y cada diferencia con la 0.6.9 tiene su regla', async (mode) => {
    const now = await runSequences(1, reference[mode].length, mode);
    expect(lostHoles(now)).toEqual([]);
    const found = differences(reference[mode], now);
    expect(found.filter((d) => d.rule === 'sin regla')).toEqual([]);
    expect(found.filter((d) => d.rule === 'reunido').length).toBeGreaterThan(20);
  }, 60_000);

  it('con arrastres, ningún hueco deja su pieza, y volver al inicio deja la escena como estaba', async () => {
    const now = await runSequences(1, 60, 'drags');
    expect(lostHoles(now)).toEqual([]);
    const returned = now.flatMap(({ seed, steps, seen }) => steps.flatMap((step, i) => (step.endsWith('y volver') ? [{ seed, i, before: seen[i], after: seen[i + 1] }] : [])));
    expect(returned.length).toBeGreaterThan(30);
    expect(returned.filter((r) => JSON.stringify(r.before) !== JSON.stringify(r.after))).toEqual([]);
  }, 60_000);

  it.each(['base', 'stacks', 'groups'] as const)('%s: guardar y abrir no cambia lo que se imprime, tampoco después de deshacer', async (mode) => {
    const lost = (await runSequences(1, 60, mode, { reopen: true })).flatMap(({ seed, reopened }) => reopened!.map((l) => ({ seed, ...l })));
    // De quién era un hueco que cruza dos piezas igual en los dos modos, o que no toca ninguna, no está en el archivo: eso se
    // nota recién al mover una pieza después de abrir.
    expect(lost.filter((l) => l.what !== 'mover una pieza e imprimir')).toEqual([]);
  }, 60_000);

  it('solo en imprimir queda exactamente como en la 0.6.9', async () => {
    expect(await runSequences(1, reference.print.length, 'print')).toEqual(reference.print);
  }, 60_000);
});
