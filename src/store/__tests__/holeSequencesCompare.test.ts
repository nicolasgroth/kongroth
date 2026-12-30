/**
 * @file src/store/__tests__/holeSequencesCompare.test.ts
 * @description El comparador de secuencias ve lo que tiene que ver: en lo medido en la 0.6.9 los huecos quedan lejos de su
 * pieza, y en lo medido en la rama descartada `fix/lote-7b-hueco` las copias apiladas que la 0.6.9 perforaba salen enteras.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { runSequences, type HoleResult, type Seen, type SequenceResult, type Who } from './holeSequences';
import { atEachStep, differences, lostHoles, upTo } from './holeSequencesCompare';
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

describe('lo que se ve distinto antes de imprimir', () => {
  const FULL = 38400, CUT = 36864;
  const solid = (x: number, z = 0): Seen => ['solid', x, 0, z, 0, 0, 0, 1, 1, 1];
  const hole = (x: number, z = 0): Seen => ['negative', x, 0, z, 0, 0, 0, 1, 1, 1];
  /** Dos piezas y un hueco que puede ser de `own`; `prints`, lo que queda de cada pieza al imprimir; `cuts`, qué piezas corta
   * el hueco en armado y al imprimir. */
  const sequence = (after: Seen[], { own = [0], prints = [CUT, FULL], full = [FULL, FULL], cuts = {} as Partial<HoleResult> } = {}): SequenceResult => {
    const who = (scene: Seen[]) => scene.map((o, i): Who => (o[0] === 'solid' ? [i] : [0, ...own]));
    const before = [solid(0), solid(80), hole(5)];
    const printed = {
      holes: [{ hole: 2, own, assembly: [0], print: [0], kept: true, still: false, ...cuts }],
      pieces: prints.map((print, piece) => ({ piece, full: full[piece], own: full[piece], assembly: full[piece], print })),
    };
    return { seed: 1, steps: ['mover'], seen: [before, after], who: [who(before), who(after)], saved: true, printed: [printed], ...printed };
  };
  const rules = (ref: SequenceResult, now: SequenceResult) => differences([ref], [now]).map((d) => d.rule);
  const still = [solid(0), solid(80), hole(5)];
  const gone = [solid(0), solid(80), hole(60)];

  it('el hueco sigue en su pieza y en la referencia no: reunido', () => {
    expect(rules(sequence(gone), sequence(still))).toEqual(['reunido']);
  });

  it('seguir en el lugar de otra pieza no alcanza', () => {
    const moved = (h: Seen) => [solid(0, 30), solid(80), h];
    expect(rules(sequence(moved(hole(60))), sequence(moved(hole(5, 30))))).toEqual(['reunido']);
    expect(rules(sequence(moved(hole(60))), sequence(moved(hole(5))))).toEqual(['sin regla']);
  });

  it('si en la referencia también sigue en una pieza suya, no hay nada que reunir', () => {
    const apart = (h: Seen) => [solid(0, 30), solid(80, 50), h];
    expect(rules(sequence(apart(hole(5, 30)), { own: [0, 1] }), sequence(apart(hole(5, 50)), { own: [0, 1] }))).toEqual(['sin regla']);
  });

  it('si además cambia una pieza o la cantidad de objetos, queda sin regla', () => {
    expect(rules(sequence([solid(0), solid(90), hole(60)]), sequence(still))).toEqual(['sin regla']);
    expect(rules(sequence([...gone, hole(70)]), sequence(still))).toEqual(['sin regla']);
  });

  describe('una pieza que salía perforada y sale entera necesita su regla, además de la del paso', () => {
    /** La pieza 1 sale cortada en la referencia, por el hueco, y entera ahora. */
    const was = { prints: [FULL, CUT], cuts: { print: [1] } };
    const with1 = (cuts: Partial<HoleResult>, more = {}) => rules(sequence(gone, was), sequence(still, { prints: [CUT, FULL], cuts, ...more }));

    it('ajeno: en armado ese hueco no la toca', () => {
      expect(with1({ assembly: [0], print: [0] })).toEqual(['reunido', 'ajeno']);
    });

    it('cruza dos: la toca, pero es de otra y sale en ella', () => {
      expect(with1({ assembly: [0, 1], print: [0] })).toEqual(['reunido', 'cruza dos']);
    });

    it('cruza las dos y no sale en la suya: sin regla', () => {
      expect(with1({ assembly: [0, 1], print: [] })).toEqual(['reunido', 'sin regla']);
    });

    it('es un hueco suyo, o puede serlo: sin regla', () => {
      expect(with1({ assembly: [0, 1], print: [0] }, { own: [0, 1] })).toEqual(['reunido', 'sin regla']);
      const whole = { prints: [FULL, FULL], cuts: { print: [] } };
      expect(rules(sequence(gone), sequence(still, whole))).toEqual(['reunido', 'sin regla']);
      const follows = [solid(0, 30), solid(80), hole(5, 30)], stays = [solid(0, 30), solid(80), hole(5)];
      expect(rules(sequence(stays), sequence(follows))).toEqual(['acompaña']);
      expect(rules(sequence(stays), sequence(follows, whole))).toEqual(['acompaña', 'sin regla']);
    });

    it('la referencia ya le restó el hueco, y ninguno suelto la corta: sin regla', () => {
      expect(rules(sequence(gone, { full: [CUT, FULL], cuts: { print: [] } }), sequence(still, { prints: [FULL, FULL], cuts: { print: [] } }))).toEqual(['reunido', 'sin regla']);
    });

    it('no quedan las mismas piezas: sin regla', () => {
      const now = sequence(still);
      now.printed[0].pieces.pop();
      expect(rules(sequence(gone), now)).toEqual(['reunido', 'sin regla']);
    });

    it('se mide en el paso en que se separan, no al final', () => {
      const [ref, now] = [sequence(gone), sequence(still)];
      now.pieces = [{ ...now.pieces[0], print: FULL }, now.pieces[1]];
      expect(rules(ref, now)).toEqual(['reunido']);
    });
  });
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

  // Con el lugar del hueco guardado aunque su parte no lo tuviera, 100 de estas ya daban piezas enteras: dividir y crear una placa.
  it('al dividir, cortar y cambiar placas, cama, impresora o rol, ningún hueco deja su pieza en ningún paso', async () => {
    const now = await runSequences(401, 560, 'edits');
    expect(atEachStep(5, (n) => lostHoles(upTo(now, n)))).toEqual([]);
  }, 60_000);

  it.each(['base', 'stacks', 'groups', 'far', 'edits'] as const)('%s: guardar y abrir no cambia nada: verlo, imprimirlo, mover cada pieza, deshacer y rehacer', async (mode) => {
    const lost = (await runSequences(1, 60, mode, { reopen: true })).flatMap(({ seed, reopened }) => reopened!.map((l) => ({ seed, ...l })));
    expect(lost).toEqual([]);
  }, 60_000);

  it('solo en imprimir queda exactamente como en la 0.6.9', async () => {
    const now = await runSequences(1, reference.print.length, 'print');
    // `still` se midió después: la referencia no lo trae.
    expect(now.map((s) => ({ ...s, holes: s.holes.map(({ still: _new, ...h }) => h) }))).toEqual(reference.print);
  }, 60_000);
});
