/**
 * @file src/core/scene/__tests__/holeOwner.test.ts
 * @description Las siete reglas de los huecos sueltos (`docs/diseno/HUECO_SUELTO.md`), una por una sobre objetos sueltos: al
 * quitar cualquiera de ellas falla su prueba. También las fallas del prototipo, las mallas densas y lo que se recupera al
 * abrir. Con la app de por medio: `looseHoleInAssembly.store.test.ts`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { SceneObject, SplitPartMetadata, Vec3 } from '../../../types/kura';
import type { RestPose, SceneLayout } from '../../../types/plates';
import { remapAddonHosts } from '../../addons/addonFollow';
import { carriedHoles, recoverOwners, settleHoles } from '../holeOwner';
import { layoutPoseOf } from '../layoutPoses';
import { CONTACT_MAX_TRIANGLES } from '../subtractContact';
import { cube } from './copyFixtures';

const ctx = { bed: { widthMm: 220, depthMm: 200 } };
const at = (...position: Vec3): RestPose => ({ position, rotation: [0, 0, 0] });
const piece = (id: string, position: Vec3, extra: Partial<SceneObject> = {}) => cube(id, 40, position, extra);
const hole = (id: string, position: Vec3, extra: Partial<SceneObject> = {}) => cube(id, 10, position, { role: 'negative', ...extra });
const moved = (o: SceneObject, position: Vec3): SceneObject => ({ ...o, position });
const get = (objects: readonly SceneObject[], id: string) => objects.find((o) => o.id === id)!;
/** Tras el cambio `before` → `after`, en armado si no se dice otra cosa. */
const settle = (before: SceneObject[], after: SceneObject[], layout: SceneLayout = 'assembly') => settleHoles(before, after, { layout, ctx });
const start = (...objects: SceneObject[]) => settle([], objects);
const otherPlace = (objects: SceneObject[], id: string, layout: SceneLayout = 'assembly') =>
  layoutPoseOf(objects, get(objects, id), layout, layout === 'print' ? 'assembly' : 'print', ctx).position;

describe('las siete reglas', () => {
  it('1: es de la primera pieza que perfora, al crearlo, al moverlo o al convertir algo en hueco', () => {
    const a = piece('a', [0, 0, 0]);
    expect(get(start(a, piece('b', [100, 0, 0]), hole('h', [105, 5, 0])), 'h').holeOf).toBe('b');
    const loose = start(a, hole('h', [80, 5, 0]));
    expect(get(loose, 'h').holeOf).toBeNull();
    expect(get(settle(loose, [a, moved(get(loose, 'h'), [5, 5, 0])]), 'h').holeOf).toBe('a');
    const solids = start(a, hole('h', [5, 5, 0], { role: 'solid' }));
    expect(get(solids, 'h').holeOf).toBeUndefined();
    expect(get(settle(solids, [a, { ...get(solids, 'h'), role: 'negative' }]), 'h').holeOf).toBe('a');
  });

  it('1: si perfora varias, la que está con él en los dos modos; si no se distingue, la de su grupo', () => {
    // «a» y «b» se tocan en armado; al imprimir «a» está lejos y «b» donde mismo, como el hueco.
    const a = piece('a', [0, 0, 0], { restPose: at(0, 0, 90) });
    const b = piece('b', [30, 0, 0]);
    expect(get(start(a, b, hole('h', [15, 5, 0])), 'h').holeOf).toBe('b');
    const apart = piece('b', [30, 0, 0], { restPose: at(0, 0, -90), groupRef: 'g' });
    expect(get(start(a, apart, hole('h', [15, 5, 0], { groupRef: 'g' })), 'h').holeOf).toBe('b');
    expect(get(start(a, apart, hole('h', [15, 5, 0])), 'h').holeOf).toBe('a');
  });

  it('2: la conserva mientras la perfore; cambia solo si la deja por otra, y fuera de todas sigue siendo suya', () => {
    const [a, b] = [piece('a', [0, 0, 0]), piece('b', [35, 0, 0], { restPose: at(0, 0, 90) })];
    let scene = start(a, b, hole('h', [0, 5, 0]));
    const go = (position: Vec3) => { scene = settle(scene, [a, b, moved(get(scene, 'h'), position)]); return get(scene, 'h').holeOf; };
    expect(go([18, 5, 0])).toBe('a');
    expect(go([18, 5, 80])).toBe('a');
    expect(go([40, 5, 0])).toBe('b');
    expect(go([18, 5, 0])).toBe('b');
  });

  it('2: si solo roza la suya, la deja únicamente por una que sí perfore', () => {
    // En una malla abierta no se puede asegurar que un hueco metido entero la perfore.
    const open = { stats: { isManifold: false } as SceneObject['stats'] };
    const a = piece('a', [0, 0, 0], open);
    const scene = start(a, hole('h', [0, 5, 0]));
    expect(get(scene, 'h').holeOf).toBe('a');
    const twin = settle(scene, [piece('b', [0, 0, 0], open), a, moved(get(scene, 'h'), [1, 5, 0])]);
    expect(get(twin, 'h').holeOf).toBe('a');
    expect(get(settle(twin, [...twin, piece('c', [20, 0, 0])]), 'h').holeOf).toBe('c');
  });

  it('3: en armado el hueco va con la pieza que se mueve, también bloqueado; en imprimir no, ni si no la perfora', () => {
    for (const locked of [false, true]) {
      const scene = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 0], { locked }));
      const go = (layout: SceneLayout) => get(settle(scene, [moved(scene[0], [60, 0, 30]), scene[1]], layout), 'h').position;
      expect(go('assembly')).toEqual([65, 5, 30]);
      expect(go('print')).toEqual([5, 5, 0]);
    }
    const inside = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 0]));
    const apart = settle(inside, [inside[0], moved(inside[1], [5, 5, 100])]);
    expect(get(settle(apart, [moved(apart[0], [60, 0, 30]), apart[1]]), 'h').position).toEqual([5, 5, 100]);
  });

  it('3: gira con ella', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [10, 5, 0]));
    const out = get(settle(scene, [{ ...scene[0], rotation: [0, Math.PI / 2, 0] }, scene[1]]), 'h');
    expect(out.position.map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 5, -10]);
    expect(out.rotation[1]).toBeCloseTo(Math.PI / 2, 9);
  });

  it('3: si la operación también lo incluyó queda donde lo puso, aunque sea donde ya estaba', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [18, 5, 0]));
    const go = (h: SceneObject) => get(settle(scene, [moved(scene[0], [3, 0, 0]), h]), 'h').position;
    expect(go(moved(scene[1], [18, 5, 0]))).toEqual([18, 5, 0]);
    expect(go({ ...scene[1], name: 'otro' })).toEqual([21, 5, 0]);
  });

  it('3: lo que rehace la malla de la pieza en otro lugar se lleva los huecos que la perforan, solo en armado', () => {
    const scene = start(piece('a', [0, 0, 0]), piece('b', [100, 0, 0]), hole('h', [5, 5, 0]), hole('k', [105, 5, 0]), hole('n', [5, 5, 0]));
    const apart = settle(scene, scene.map((o) => (o.id === 'n' ? moved(o, [5, 5, 90]) : o)));
    expect(get(apart, 'n').holeOf).toBe('a');
    const carried = (ids: string[], layout: SceneLayout) => carriedHoles(apart, new Set(ids), layout).map((o) => o.id);
    expect(carried(['a'], 'assembly')).toEqual(['h']);
    expect(carried(['a', 'b', 'k'], 'assembly')).toEqual(['h']);
    expect(carried(['a'], 'print')).toEqual([]);
  });

  it('3: escalar no es mover: el hueco queda donde está, o donde lo deje el mismo cambio', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 0]));
    const big = { ...moved(scene[0], [20, 0, 0]), scale: [2, 1, 1] as Vec3 };
    expect(get(settle(scene, [big, scene[1]]), 'h').position).toEqual([5, 5, 0]);
    expect(get(settle(scene, [moved(scene[0], [20, 0, 0]), { ...scene[1], scale: [2, 1, 1] }]), 'h').position).toEqual([5, 5, 0]);
  });

  it('4: está en el mismo lugar de su pieza en los dos modos, y sin pieza, en el mismo lugar', () => {
    const a = piece('a', [100, 0, 0], { restPose: at(0, 0, 0) });
    const scene = start(a, hole('h', [107, 5, -3]), hole('suelto', [0, 5, 150]));
    expect(get(scene, 'h').restPose).toEqual(at(7, 5, -3));
    expect(otherPlace(scene, 'h')).toEqual([7, 5, -3]);
    expect(otherPlace(scene, 'suelto')).toEqual([0, 5, 150]);
    // Mover la pieza en imprimir desde armado (repartir, cambiar de placa) lleva la pose de impresión del hueco.
    const spread = settle(scene, scene.map((o) => (o.id === 'a' ? { ...o, restPose: at(50, 0, 50) } : o)));
    expect(get(spread, 'h').restPose).toEqual(at(57, 5, 47));
    // Fuera de su pieza conserva la distancia.
    const out = settle(scene, scene.map((o) => (o.id === 'h' ? moved(o, [100, 5, 60]) : o)));
    expect(get(out, 'h').restPose).toEqual(at(0, 5, 60));
  });

  it('4: un lugar que ningún proyecto podría guardar queda en el límite', () => {
    const scene = start(piece('a', [90_000, 0, 0], { restPose: at(-90_000, 0, 0) }), hole('h', [-90_000, 5, 0]));
    const out = settle(scene, [scene[0], { ...scene[1], holeOf: 'a', position: [-90_000, 5, 1] }]);
    expect(get(out, 'h').holeOf).toBe('a');
    expect(get(out, 'h').restPose).toEqual(at(-100_000, 5, 1));
  });

  it('5: la copia de un hueco es de la copia de su pieza; copiado sin ella, de la copia que perfora o de la misma', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 0]));
    const copies = (ids: Record<string, string>) => remapAddonHosts(
      scene.filter((o) => ids[o.id]).map((o) => ({ ...moved(o, [o.position[0], o.position[1] + 20, 0]), id: ids[o.id] })), new Map(Object.entries(ids)));
    // Apartado de su pieza, copiado con ella.
    const apart = settle(scene, [scene[0], moved(scene[1], [5, 5, 100])]);
    const pair = remapAddonHosts(apart.map((o) => ({ ...o, id: `${o.id}2` })), new Map([['a', 'a2'], ['h', 'h2']]));
    expect(get(settle(apart, [...apart, ...pair]), 'h2').holeOf).toBe('a2');
    // Apilada, la copia del hueco cruza las dos piezas.
    expect(get(settle(scene, [...scene, ...copies({ a: 'a2', h: 'h2' })]), 'h2').holeOf).toBe('a2');
    expect(get(settle(scene, [...scene, ...copies({ h: 'h2' })]), 'h2').holeOf).toBe('a');
    const other = piece('b2', [0, 24, 0]);
    expect(get(settle(scene, [...scene, other, ...copies({ h: 'h2' })]), 'h2').holeOf).toBe('b2');
    expect(get(settle(scene, [...scene, other, ...copies({ h: 'h2' })]), 'h').holeOf).toBe('a');
  });

  it('6: si su pieza desaparece pasa a la que la reemplaza, aunque no la perfore, o a otra que perfore; si no hay, a ninguna', () => {
    const [a, b] = [piece('a', [100, 0, 0], { restPose: at(0, 0, 0) }), piece('b', [130, 0, 0], { restPose: at(0, 0, 90) })];
    const scene = start(a, b, hole('h', [115, 5, 0]));
    expect(get(scene, 'h').holeOf).toBe('a');
    const without = (...added: SceneObject[]) => get(settle(scene, [...scene.filter((o) => o.id !== 'a'), ...added]), 'h');
    expect(without(piece('r', [100, 0, 0])).holeOf).toBe('r');
    expect(without()).toMatchObject({ holeOf: 'b', restPose: at(-15, 5, 90) });

    const apart = settle(scene, scene.map((o) => (o.id === 'h' ? moved(o, [100, 5, 70]) : o)));
    const left = (...added: SceneObject[]) => get(settle(apart, [...apart.filter((o) => o.id !== 'a'), ...added]), 'h');
    expect(left(piece('r', [100, 0, 0], { restPose: at(0, 0, 0) }))).toMatchObject({ holeOf: 'r', restPose: at(0, 5, 70) });
    expect(left().holeOf).toBeNull();
    expect(left().restPose).toBeUndefined();
  });

  it('7: ocultar, bloquear, agrupar, pintar o renombrar no cambian nada', () => {
    const scene = start(piece('a', [0, 0, 0]), piece('b', [30, 0, 0], { restPose: at(0, 0, 90) }), hole('h', [15, 5, 0]));
    expect(get(scene, 'h').holeOf).toBe('a');
    for (const patch of [{ visible: false }, { locked: true }, { groupRef: 'g' }, { color: '#123456' }, { name: 'otro' }]) {
      for (const ids of [['a'], ['h'], ['b', 'h']]) {
        const after = scene.map((o) => (ids.includes(o.id) ? { ...o, ...patch } : o));
        expect(settle(scene, after)).toBe(after);
      }
    }
  });
});

describe('fallas del prototipo', () => {
  it('mover primero el hueco y después la pieza no lo corre dos veces', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 0]));
    const first = settle(scene, [scene[0], moved(scene[1], [65, 5, 30])]);
    const both = settle(first, [moved(first[0], [60, 0, 30]), first[1]]);
    expect(get(both, 'h').position).toEqual([65, 5, 30]);
  });

  it('una pieza que llega a un hueco apartado lo recibe', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 100]));
    expect(get(scene, 'h').holeOf).toBeNull();
    const reached = settle(scene, [{ ...moved(scene[0], [0, 0, 100]), restPose: at(0, 0, 0) }, scene[1]]);
    expect(get(reached, 'h')).toMatchObject({ holeOf: 'a', position: [5, 5, 100], restPose: at(5, 5, 0) });
  });

  it('la misma escena no le da pieza a un hueco que se decidió sin ella', () => {
    const scene = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 100]));
    // Cambiar de modo junta en pantalla lo que estaba separado: no es una edición.
    const swapped = scene.map((o) => (o.id === 'a' ? moved(o, [0, 0, 100]) : o));
    expect(settle(swapped, swapped)).toBe(swapped);
  });
});

describe('otras piezas', () => {
  it('una malla densa se decide por cajas: conserva su hueco y lo lleva', () => {
    const count = 3 * (CONTACT_MAX_TRIANGLES + 1);
    const dense = piece('a', [0, 0, 0]);
    const indices = Uint32Array.from({ length: count }, (_, i) => dense.mesh.indices[i % dense.mesh.indices.length]);
    const scene = start({ ...dense, mesh: { ...dense.mesh, indices } }, hole('h', [5, 5, 0]));
    expect(get(scene, 'h').holeOf).toBe('a');
    const next = settle(scene, [moved(scene[0], [60, 0, 0]), piece('b', [60, 0, 0]), scene[1]]);
    expect(get(next, 'h')).toMatchObject({ holeOf: 'a', position: [65, 5, 0] });
  });

  it('en una pieza de Dividir que no se ha armado, el hueco deriva su lugar con ella', () => {
    const split: SplitPartMetadata = {
      groupId: 'g', code: 'A1', cell: [0, 0, 0], jointLabels: [], assembly: at(0, 0, 0), print: { ...at(80, 0, 0), plate: 0, downFace: '-y' },
    };
    const part = piece('a', layoutPoseOf([], piece('a', [0, 0, 0], { metadata: { split } }), 'assembly', 'print', ctx).position, { metadata: { split } });
    for (const locked of [false, true]) {
      const h = hole('h', [part.position[0] + 5, 5, part.position[2]], { locked });
      const scene = settle([], [part, h], 'print');
      expect(get(scene, 'h')).toMatchObject({ holeOf: 'a' });
      expect(get(scene, 'h').restPose).toBeUndefined();
      const assembled = layoutPoseOf(scene, get(scene, 'a'), 'print', 'assembly', ctx).position;
      expect(otherPlace(scene, 'h', 'print')).toEqual([assembled[0] + 5, 5, assembled[2]]);
    }
  });

  it('los agregados y las referencias no entran', () => {
    const magnet = hole('h', [5, 5, 0], { metadata: { addon: { kind: 'keyhole' } } as unknown as SceneObject['metadata'] });
    const scene = [piece('a', [0, 0, 0]), magnet, hole('r', [5, 5, 0], { role: 'reference' })];
    expect(settle([], scene)).toBe(scene);
    expect(get(start(piece('a', [0, 0, 0], { role: 'reference' }), hole('h', [5, 5, 0])), 'h').holeOf).toBeNull();
  });
});

describe('al abrir (`recoverOwners`)', () => {
  const open = (...objects: SceneObject[]) => recoverOwners(objects, 'assembly', ctx);

  it('si al imprimir ya perfora una pieza es de esa, y nada se mueve', () => {
    // En armado perfora «b»; al imprimir, «a».
    const scene = [piece('a', [100, 0, 0], { restPose: at(0, 0, 0) }), piece('b', [0, 0, 0], { restPose: at(0, 0, 90) }), hole('h', [5, 5, 0])];
    const out = open(...scene);
    expect(out).toEqual([scene[0], scene[1], { ...scene[2], holeOf: 'a', restPose: at(5, 5, 0) }]);
    expect(otherPlace(out, 'h')).toEqual([5, 5, 0]);
  });

  it('si al imprimir perfora varias, es de la que también perfora en armado', () => {
    const [a, b] = [piece('a', [0, 0, 300], { restPose: at(0, 0, 0) }), piece('b', [31, 0, 0], { restPose: at(30, 0, 0) })];
    expect(get(open(a, b, hole('h', [15, 5, 0])), 'h').holeOf).toBe('b');
  });

  it('si perfora varias en los dos modos, es de la que está con él en ambos, no de la primera', () => {
    const [a, b] = [piece('a', [98, 0, 0], { restPose: at(0, 0, 0) }), piece('b', [130, 0, 0], { restPose: at(30, 0, 0) })];
    expect(get(open(a, b, hole('h', [115, 5, 0], { restPose: at(15, 5, 0) })), 'h').holeOf).toBe('b');
  });

  it('separado en armado de la pieza que perfora al imprimir, lo sigue haciendo aunque la pieza se mueva, hasta juntarse', () => {
    const scene = open(piece('a', [100, 0, 0], { restPose: at(0, 0, 0) }), hole('h', [5, 5, 0]));
    const far = settle(scene, [moved(scene[0], [150, 0, 50]), scene[1]]);
    expect(otherPlace(far, 'h')).toEqual([5, 5, 0]);
    const under = settle(far, [moved(far[0], [10, 0, 0]), far[1]]);
    expect(otherPlace(under, 'h')).toEqual([-5, 5, 0]);
  });

  it('si al imprimir no corta nada vuelve con la que perfora en armado', () => {
    const out = open(piece('a', [100, 0, 0], { restPose: at(0, 0, 0) }), hole('h', [105, 5, 0]));
    expect(get(out, 'h')).toMatchObject({ holeOf: 'a', position: [105, 5, 0], restPose: at(5, 5, 0) });
  });

  it('el lugar que le daba su grupo queda anotado tal cual', () => {
    const scene = [piece('a', [100, 0, 0], { restPose: at(0, 0, 0), groupRef: 'g' }), hole('h', [105, 5, 0], { groupRef: 'g' })];
    expect(get(open(...scene), 'h')).toMatchObject({ holeOf: 'a', restPose: at(5, 5, 0) });
  });

  it('apartado de su pieza, es de la que está igual de lejos en los dos modos; si ninguna, no tiene', () => {
    const [a, b] = [piece('a', [100, 0, 0], { restPose: at(0, 0, 0) }), piece('b', [-100, 0, 0], { restPose: at(0, 0, 90) })];
    const h = hole('h', [100, 5, 60], { restPose: at(0, 5, 60) });
    expect(get(open(b, a, h), 'h')).toEqual({ ...h, holeOf: 'a' });
    expect(get(open(b, a, { ...h, restPose: at(0, 5, 200) }), 'h').holeOf).toBeNull();
  });

  it('lo que ya se sabía no se vuelve a decidir', () => {
    const known = start(piece('a', [0, 0, 0]), hole('h', [5, 5, 100]));
    expect(open(...known)).toEqual(known);
  });
});
