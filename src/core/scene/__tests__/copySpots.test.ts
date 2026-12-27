/**
 * @file src/core/scene/__tests__/copySpots.test.ts
 * @description Ubicación de copias en la cama de su original: dónde queda cada bloque, qué viaja junto (huecos, imanes y
 * partes de una misma pieza) y a qué placa va un hueco, que no lleva placa propia.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { SceneObject } from '../../../types/kura';
import { copyFootprint, platesOfCopies, settleCopies, type CopyBed } from '../copySpots';
import { solidAt } from './copyFixtures';

const beds: Record<string, [number, number]> = { a: [0, 0], b: [300, 0] };
const bedFor = (ref: string | undefined): CopyBed => ({ bed: { width: 200, depth: 200, origin: beds[ref ?? 'a'] }, unlimited: false });
const item = (copy: SceneObject, cell = 0) => ({ copy, cell, pose: { position: copy.position, rotation: copy.rotation } });
const hole = (id: string, size: number, at: [number, number], extra: Partial<SceneObject> = {}) => solidAt(id, size, at, { role: 'negative', ...extra });
const plates = (items: ReturnType<typeof item>[]) => platesOfCopies(items.map((i) => ({ ...i, box: copyFootprint(i.copy) })));

describe('settleCopies', () => {
  it('lo que ya cae libre y dentro de la cama no se mueve', () => {
    const copy = solidAt('c', 20, [50, 10], { plateRef: 'a' });
    expect(settleCopies([solidAt('x', 20, [0, 0])], [item(copy)], bedFor).get('c')!.position).toEqual([50, 0, 10]);
  });

  it('un hueco viaja con la pieza que perfora, en la placa de ella, aunque la copia no quepa', () => {
    for (const size of [40, 190]) {
      const solid = solidAt('c', size, [300, 0], { plateRef: 'b' });
      const poses = settleCopies([solidAt('x', size, [300, 0], { plateRef: 'b' })], [item(solid), item(hole('h', 10, [306, -3]))], bedFor);
      const [s, h] = [poses.get('c')!.position, poses.get('h')!.position];
      expect(s[0]).not.toBe(300);
      expect(h[0] - s[0]).toBeCloseTo(6, 6);
      expect(h[2] - s[2]).toBeCloseTo(-3, 6);
    }
  });

  it('las partes vinculadas de una pieza no se separan; dos copias distintas sí', () => {
    const part = (id: string, x: number, pieceRef: string) => solidAt(id, 60, [x, 0], { plateRef: 'a', pieceRef });
    const linked = settleCopies([solidAt('x', 60, [0, 0])], [item(part('p', -35, 'k')), item(part('q', 35, 'k'))], bedFor);
    expect(linked.get('q')!.position[0] - linked.get('p')!.position[0]).toBeCloseTo(70, 6);
    const loose = settleCopies([solidAt('x', 60, [0, 0])], [item(part('p', 0, 'k'), 0), item(part('q', 0, 'm'), 1)], bedFor);
    expect(loose.get('q')!.position).not.toEqual(loose.get('p')!.position);
  });

  it('lo que no cabe queda junto a la cama, sin pisarse entre sí', () => {
    const items = Array.from({ length: 4 }, (_, i) => item(solidAt(`c${i}`, 150, [0, 0], { plateRef: 'a' }), i));
    const xs = [...settleCopies([], items, bedFor).values()].map((p) => p.position[0]).sort((a, b) => a - b);
    expect(xs[0]).toBe(0);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThanOrEqual(150));
    expect(xs[1] - 75).toBeGreaterThanOrEqual(100);
  });
});

describe('platesOfCopies', () => {
  const first = solidAt('s1', 40, [0, 0], { plateRef: 'a' });
  const second = solidAt('s2', 40, [300, 0], { plateRef: 'b' });

  it('un hueco va con la pieza de la que cuelga, luego con la que perfora y si no con la primera de su copia', () => {
    const magnet = hole('m', 5, [0, 0], { metadata: { addon: { hostId: 's2' } } as SceneObject['metadata'] });
    expect(plates([item(first), item(second), item(magnet), item(hole('h', 5, [300, 0])), item(hole('far', 5, [150, 90]))])).toEqual(['a', 'b', 'b', 'b', 'a']);
  });

  it('un hueco no sigue a una pieza de otra copia, y un sólido sin placa sigue sin ella', () => {
    expect(plates([item(first, 0), item(hole('h', 5, [0, 0]), 1), item(solidAt('s', 5, [0, 0]), 0)])).toEqual(['a', undefined, undefined]);
  });
});
