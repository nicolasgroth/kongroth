/**
 * @file src/store/__tests__/holeSequencesCompare.ts
 * @description Compara lo que midió `holeSequences.ts` en dos versiones. `lostHoles` dice qué se perdió en una sola (un hueco
 * que no corta nada de lo que cortaba, una pieza con hueco propio que sale entera, un hueco corrido de su pieza) y
 * `differences` explica cada diferencia con la versión de referencia por una de las reglas de `docs/diseno/HUECO_SUELTO.md`;
 * la que no cae en ninguna queda como `sin regla`. Si las dos se ven distinto tras un paso, cada pieza que la referencia
 * imprimiría perforada ahí y la otra entera necesita, además de la regla de ese paso, la suya. Se mide en ese paso porque
 * después la misma semilla ya no hace las mismas operaciones en las dos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import type { Seen, SequenceResult } from './holeSequences';

export interface Lost { seed: number; steps: string[]; what: 'hueco perdido' | 'pieza entera' | 'hueco corrido' | 'no se guarda igual'; at: number }

/** Lo que una versión pierde al imprimir respecto de lo que muestra en armado. */
export function lostHoles(results: readonly SequenceResult[]): Lost[] {
  return results.flatMap(({ seed, steps, holes, pieces, saved }) => {
    const lost = (what: Lost['what'], at: number): Lost => ({ seed, steps, what, at });
    const out = saved ? [] : [lost('no se guarda igual', -1)];
    for (const h of holes) {
      // El que en armado cae sobre una pieza ajena (el suyo quedó lejos al trabajar en imprimir) no pierde nada: es la regla 2.
      if (h.own.some((p) => h.assembly.includes(p)) && !h.assembly.some((p) => h.print.includes(p))) out.push(lost('hueco perdido', h.hole));
      if (h.own.length > 0 && !h.kept) out.push(lost('hueco corrido', h.hole));
    }
    for (const p of pieces) {
      if (p.own < p.full - 1 && p.print >= p.full - 1) out.push(lost('pieza entera', p.piece));
    }
    return out;
  });
}

export type Rule = 'reunido' | 'acompaña' | 'cruza dos' | 'ajeno' | 'suelto' | 'sin regla';
export interface Difference { seed: number; steps: string[]; rule: Rule; note: string }

const TOL = 2e-3;
const pose = (o: Seen) => o.slice(1) as number[];
const sameSeen = (a: Seen, b: Seen) => a[0] === b[0] && pose(a).every((v, i) => Math.abs(v - pose(b)[i]) <= TOL);
const matrix = (o: Seen) => {
  const [x, y, z, a, b, c, ...s] = pose(o);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(a, b, c)), new THREE.Vector3(...s));
};
const relative = (piece: Seen, hole: Seen) => matrix(piece).invert().multiply(matrix(hole)).elements;
const near = (a: readonly number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);

/** El primer paso en que las dos versiones muestran otra cosa se debe solo a huecos que fueron con una pieza que se movió. */
function accompanies(ref: SequenceResult, now: SequenceResult, step: number): boolean {
  const [was, a, b] = [ref.seen[step - 1], ref.seen[step], now.seen[step]];
  if (a.length !== b.length || was.length !== a.length) return false;
  return a.every((o, i) => sameSeen(o, b[i]) || (o[0] === 'negative' && sameSeen(o, was[i])
    && a.some((p, k) => p[0] === 'solid' && !sameSeen(p, was[k]) && near(relative(was[k], was[i]), relative(b[k], b[i])))));
}

/** Pasos que ponen lo que resulta en un lugar libre. */
const SEEKS_ROOM = new Set(['cortar', 'dividir', 'repartir', 'una placa por pieza', 'duplicar', 'duplicar solo la pieza', 'patrón', 'a una placa', 'quitar placa con sus piezas']);
/** Solo cambia dónde está en planta. */
const sameButPlan = (a: Seen, b: Seen) => sameSeen([a[0], b[1] as number, a[2] as number, b[3] as number, ...pose(a).slice(3)], b);
/** Antes de `step`, el hueco `n` salía al imprimir en su lugar de su pieza. */
const keptBefore = (r: SequenceResult, step: number, n: number) => (step < 2 ? undefined
  : r.printed[step - 2].holes.find((h) => r.who[step - 1][h.hole][0] === n)?.kept);
const printedHole = (r: SequenceResult, step: number, at: number) => r.printed[step - 1]?.holes.find((h) => h.hole === at);

/** Se debe solo a huecos que se quedaron sin pieza: en `now` están en el mismo lugar en los dos modos (regla 4) y en `ref` no. */
function looseInPlace(ref: SequenceResult, now: SequenceResult, step: number): boolean {
  const [a, b] = [ref.seen[step], now.seen[step]];
  return a.length === b.length && a.every((o, i) => {
    if (sameSeen(o, b[i])) return true;
    const [was, is] = [printedHole(ref, step, i), printedHole(now, step, i)];
    return !!was && !!is && is.own.length === 0 && is.still && !was.still;
  });
}

/** El primer paso en que las dos versiones muestran otra cosa se debe solo a huecos que en `now` siguen en el lugar que tenían
 * en SU pieza (una de ellas, si puede ser de varias) y en `ref` no. */
function reunites(ref: SequenceResult, now: SequenceResult, step: number): boolean {
  const [was, a, b] = [now.seen[step - 1], ref.seen[step], now.seen[step]];
  const reunitedBefore = (n: number) => keptBefore(now, step, n) === true && keptBefore(ref, step, n) === false;
  const holesBefore = now.who[step - 1].flatMap(([n], i) => (was[i][0] === 'negative' ? [n] : []));
  // «Restar todos» en imprimir: ahora también resta los que en `ref` no estaban en su pieza.
  if (now.steps[step - 1] === 'restar todos' && holesBefore.some(reunitedBefore)) {
    const left = (scene: readonly Seen[]) => scene.filter((o) => o[0] === 'negative').length;
    return left(b) <= left(a) && b.length - left(b) === a.length - left(a);
  }
  if (a.length !== b.length) return false;
  const at = (list: readonly Seen[], when: number, role: Seen[0], n: number): Seen | undefined => list[list.findIndex((o, i) => o[0] === role && now.who[when][i][0] === n)];
  return a.every((o, i) => {
    if (sameSeen(o, b[i])) return true;
    const n = now.who[step][i][0];
    const before = at(was, step - 1, 'negative', n);
    // La pieza quedó en otro lugar libre: la operación lo busca con los huecos donde están, y en `ref` alguno no estaba en la suya.
    if (o[0] === 'solid' && b[i][0] === 'solid') {
      // O era un hueco que pasó a pieza en imprimir, donde estaba.
      if (was[i]?.[0] === 'negative' && was.length === b.length) return reunitedBefore(now.who[step - 1][i][0]);
      return SEEKS_ROOM.has(now.steps[step - 1]) && sameButPlan(o, b[i]) && holesBefore.some(reunitedBefore);
    }
    if (o[0] === 'negative' && b[i][0] === 'negative' && !before && now.steps[step - 1].startsWith('duplicar') && sameButPlan(o, b[i]) && holesBefore.some(reunitedBefore)) return true;
    if (o[0] !== 'negative' || b[i][0] !== 'negative' || ref.who[step][i][0] !== n) return false;
    // Al imprimir ya estaba en su pieza y en `ref` no: lo que se hizo ahí partió desde otro lugar.
    if (reunitedBefore(n)) return true;
    // Lo que se hizo en imprimir se ve en armado en el mismo lugar de su pieza (regla 4).
    const [was0, is] = [printedHole(ref, step, i), printedHole(now, step, i)];
    if (is?.kept && was0 && !was0.kept) return true;
    if (!before) return false;
    const [, ...own] = now.who[step - 1][was.indexOf(before)];
    const kept = (hole: Seen, scene: readonly Seen[]) => own.some((p) => {
      const [from, to] = [at(was, step - 1, 'solid', p), at(scene, step, 'solid', p)];
      return !!from && !!to && near(relative(from, before), relative(to, hole));
    });
    return kept(b[i], b) && !kept(o, a);
  });
}

/** Las piezas que al imprimir tras `step`, el primero en que se ven distinto, `ref` saca perforadas y `now` enteras. Cada hueco
 * que en `ref` corta una tiene que ser, en `now`, uno que en armado no la toca («ajeno») o uno de otra pieza, que sale cortada
 * con él («cruza dos»). Las piezas y los huecos se emparejan por su número, y las piezas se miden contra la que tenga más
 * material: una pudo restarle el hueco de verdad y la otra no. */
function madeWhole(ref: SequenceResult, now: SequenceResult, step: number): { rule: Rule; note: string }[] {
  const at = (r: SequenceResult) => {
    const number = (i: number) => r.who[step][i][0];
    const { holes, pieces } = r.printed[step - 1];
    return { pieces: new Map(pieces.map((p) => [number(p.piece), p])), holes: new Map(holes.map((h) => [number(h.hole), h])) };
  };
  const [before, after] = [at(ref), at(now)];
  if (before.pieces.size !== after.pieces.size || [...before.pieces.keys()].some((n) => !after.pieces.has(n))) {
    return [{ rule: 'sin regla', note: 'no quedan las mismas piezas' }];
  }
  return [...after.pieces].flatMap(([n, p]) => {
    const q = before.pieces.get(n)!;
    const whole = Math.max(q.full, p.full) - 1;
    if (q.print >= whole || p.print < whole) return [];
    const rules = [...before.holes].filter(([, g]) => g.print.includes(q.piece)).map(([k]): Rule => {
      const h = after.holes.get(k);
      if (!h) return 'sin regla';
      if (!h.assembly.includes(p.piece)) return 'ajeno';
      return !h.own.includes(p.piece) && h.own.some((o) => h.print.includes(o)) ? 'cruza dos' : 'sin regla';
    });
    const note = `tras el paso ${step}, la pieza ${p.piece} salía perforada (${q.print} de ${whole + 1} mm³) y sale entera`;
    return [...new Set<Rule>(rules.length > 0 ? rules : ['sin regla'])].map((rule) => ({ rule, note }));
  });
}

/** Cada diferencia de `now` con `ref` (misma semilla) y la regla que la explica. */
export function differences(ref: readonly SequenceResult[], now: readonly SequenceResult[]): Difference[] {
  const bySeed = new Map(ref.map((r) => [r.seed, r]));
  const out: Difference[] = [];
  for (const b of now) {
    const a = bySeed.get(b.seed);
    const add = (rule: Rule, note: string) => out.push({ seed: b.seed, steps: b.steps, rule, note });
    if (!a) { add('sin regla', 'falta en la referencia'); continue; }
    const step = b.seen.findIndex((s, i) => s.length !== a.seen[i].length || s.some((o, k) => !sameSeen(o, a.seen[i][k])));
    if (step >= 0) {
      const rule = step === 0 ? 'sin regla' : accompanies(a, b, step) ? 'acompaña' : reunites(a, b, step) ? 'reunido' : looseInPlace(a, b, step) ? 'suelto' : 'sin regla';
      add(rule, `se ve distinto tras el paso ${step} (${b.steps[step - 1]})`);
      for (const { rule: why, note } of madeWhole(a, b, step)) add(why, note);
      continue;
    }
    for (const p of b.pieces) {
      const q = a.pieces.find((x) => x.piece === p.piece)!;
      if (Math.abs(p.print - q.print) <= 2) continue;
      const rules = new Set<Rule>();
      for (const h of b.holes) {
        const g = a.holes.find((x) => x.hole === h.hole)!;
        const [cut, cuts] = [g.print.includes(p.piece), h.print.includes(p.piece)];
        if (!cut && !cuts) continue;
        // Ahora está donde lo dejaste en su pieza y antes no: la diferencia es ese lugar.
        const reunited = h.kept && !g.kept;
        if (cuts && (reunited || (!cut && h.kept && h.own.includes(p.piece) && !g.own.includes(p.piece)))) rules.add('reunido');
        else if (cut && !cuts && !h.assembly.includes(p.piece)) rules.add('ajeno');
        else if (cut && !cuts && h.kept && !h.own.includes(p.piece)) rules.add('cruza dos');
        // Perforó varias a la vez y puede ser de cualquiera: cada versión lo imprime en una de ellas.
        else if (cut !== cuts && h.own.length > 1 && h.kept && g.kept) rules.add('cruza dos');
        else if (cut !== cuts) rules.add('sin regla');
      }
      if (rules.size === 0) rules.add('sin regla');
      for (const rule of rules) add(rule, `pieza ${p.piece}: ${q.print} → ${p.print} mm³ de ${p.full}`);
    }
  }
  return out;
}

/** Cada secuencia, cortada tras `steps` pasos. */
export const upTo = (results: readonly SequenceResult[], steps: number): SequenceResult[] => results.map((r) => ({
  ...r, steps: r.steps.slice(0, steps), seen: r.seen.slice(0, steps + 1), who: r.who.slice(0, steps + 1), printed: r.printed.slice(0, steps), ...r.printed[steps - 1],
}));

/** Lo que da `find` al parar tras cada paso, una vez por `key`: lo que un paso posterior taparía también cuenta. */
export function atEachStep<T extends { seed: number }>(steps: number, find: (steps: number) => T[], key: (x: T) => unknown = (x) => x.seed): T[] {
  const seen = new Set<unknown>();
  return Array.from({ length: steps }, (_, i) => find(i + 1)).flatMap((list) => {
    const fresh = list.filter((x) => !seen.has(key(x)));
    for (const x of fresh) seen.add(key(x));
    return fresh;
  });
}
