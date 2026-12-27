/**
 * @file src/core/__tests__/partsOverlapWarning.test.ts
 * @description Aviso `PARTS_OVERLAP` de Separar (`../operations/partsOverlapWarning.ts`): sale con un cruce de verdad;
 * no sale si las partes solo se tocan, sobre el tope, si la unión falla ni si el cálculo lanza (Manifold que no carga),
 * y en ese caso Separar entrega las mismas piezas que el motor de siempre; un error que deja inservible el módulo se
 * relanza y el guardia lo descarta.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as engine from '../../engine';
import { initManifoldEngine, isManifoldReady, runGuardedEngineOperation } from '../../engine/manifoldLifecycle';
import type { SceneObject, UnitSystem, Vec3 } from '../../types/kura';
import { formatVolume } from '../../utils/units';
import { measureEngineContext } from '../operations/measureOperations';
import { splitDisconnected } from '../operations/partOperations';
import { partsOverlapWarning } from '../operations/partsOverlapWarning';
import { localizeWarnings } from '../../store/operationErrors';
import { makeObject } from '../../engine/__tests__/geometryTestUtils';
import { boxTriangles, insideOut, rimPairs, shuffled, weldedMesh } from '../../engine/measure/__tests__/sharedCubesFixtures';
import { addBox, resetStore, store } from '../../store/__tests__/storeTestUtils';

const failing = vi.hoisted(() => ({ on: false, fatal: false }));
vi.mock('../../engine/measure/realVolume', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../engine/measure/realVolume')>();
  return {
    ...real,
    computeRealVolume: (...args: Parameters<typeof real.computeRealVolume>) =>
      failing.fatal ? Promise.reject(Object.assign(new Error('unreachable'), { name: 'RuntimeError' }))
        : failing.on ? Promise.reject(new Error('Manifold no cargó')) : real.computeRealVolume(...args),
  };
});

/** Dos cubos de 10 mm combinados sin unión (el segundo en `offset`). */
async function twoCubes(offset: Vec3): Promise<SceneObject> {
  const a = await addBox(10, [0, 0, 0]);
  const b = await addBox(10, offset);
  const combined = store().combineObjects([a.id, b.id], 'Cubos');
  if (!combined) throw new Error('No se pudo combinar');
  return combined;
}

beforeEach(() => resetStore());
afterEach(async () => {
  failing.on = false;
  failing.fatal = false;
  await initManifoldEngine();
});

describe('PARTS_OVERLAP', () => {
  it('cruce de verdad: 2 partes y lo que suman de más, en mundo', async () => {
    const obj = await twoCubes([5, 1, 2]);
    expect((await partsOverlapWarning(obj))?.params).toEqual({ count: 2, extraMm3: 360 });
    expect((await partsOverlapWarning({ ...obj, scale: [2, 1, 1] }))?.params).toEqual({ count: 2, extraMm3: 720 });
  });

  it('el texto sale en la unidad elegida; el parámetro y el mensaje de los comandos siguen en mm³', async () => {
    const warning = (await partsOverlapWarning(await twoCubes([5, 1, 2])))!;
    const text = (unit: UnitSystem, w = warning) => localizeWarnings('es', [w], unit)[0];
    expect(text('mm')).toBe('2 partes se cruzan: juntas suman 360 mm³ más que el modelo.');
    expect(text('cm')).toBe('2 partes se cruzan: juntas suman 0,36 cm³ más que el modelo.');
    expect(text('in')).toContain(formatVolume(360, 'in', 'es'));
    expect(engine.localizeEngineWarning('en', warning)).toBe('2 parts intersect: together they add up to 360 mm³ more than the model.');
    // Muy chico para la unidad: nunca «0».
    const tiny = { ...warning, params: { count: 2, extraMm3: 0.01 } };
    expect(text('in', tiny)).toMatch(/suman < 0,0*1 in³ más/);
    expect(warning.params).toEqual({ count: 2, extraMm3: 360 });
  });

  it('partes que solo se tocan (solape de 1e-4 mm): sin aviso', async () => {
    const obj = await twoCubes([10 - 1e-4, 0, 0]);
    expect(await partsOverlapWarning(obj)).toBeNull();
  });

  it('sobre el tope: sin aviso', async () => {
    const obj = await twoCubes([5, 1, 2]);
    expect(await partsOverlapWarning(obj, { limits: { maxShells: 1, maxTriangles: 10, maxPairs: 10 } })).toBeNull();
  });

  it('no se sabe a qué parte van algunas caras o huecos: PARTS_UNDECIDED, y las piezas no cambian', async () => {
    const box = (min: Vec3, size: Vec3) => boxTriangles([[min, size]]);
    const cases: Array<[string, Vec3[][]]> = [
      ['huecos que se cruzan', [...box([0, 0, 0], [40, 40, 40]), ...box([60, 0, 0], [10, 10, 10]), ...insideOut(box([5, 5, 5], [20, 20, 20])), ...insideOut(box([15, 15, 15], [20, 20, 20]))]],
      ['un hueco que se sale', [...box([0, 0, 0], [40, 40, 40]), ...insideOut(box([25, 10, 10], [20, 20, 20]))]],
      ['dos partes que se cruzan y además un hueco que se sale', [...box([0, 0, 0], [40, 40, 40]), ...box([30, 0, 0], [40, 40, 40]), ...insideOut(box([10, 30, 10], [20, 20, 20]))]],
      ['dos partes que se cruzan y además una al revés, suelta', [...box([0, 0, 0], [40, 40, 40]), ...box([30, 0, 0], [40, 40, 40]), ...insideOut(box([100, 0, 0], [20, 20, 20]))]],
      ['una caja que es la mitad exacta de otra, intercaladas', shuffled([...box([0, 0, 0], [40, 20, 20]), ...box([20, 0, 0], [20, 20, 20])], 4)],
    ];
    for (const [tag, tris] of cases) {
      const obj = makeObject('modelo', weldedMesh(tris));
      expect(await partsOverlapWarning(obj), tag).toMatchObject({ code: 'PARTS_UNDECIDED' });
      const expected = await engine.splitDisconnectedParts(obj);
      const out = await splitDisconnected(measureEngineContext(), obj);
      expect(out.parts.map((p) => Array.from(p.mesh.positions)), tag).toEqual(expected.map((p) => Array.from(p.mesh.positions)));
      expect(out.change.warnings?.map((x) => x.code), tag).toContain('PARTS_UNDECIDED');
    }
    const text = localizeWarnings('es', [(await partsOverlapWarning(makeObject('modelo', weldedMesh(cases[0][1]))))!], 'mm')[0];
    expect(text).toContain('los volúmenes de las piezas pueden no sumar el del original');
  });

  it('si no se pudo decidir a qué parte van las caras, avisa; una pieza que es una sola de verdad, no', async () => {
    const [[a, b]] = rimPairs(1);
    const glued = makeObject('contorno', weldedMesh(shuffled([...a, ...b], 1)));
    const out = await splitDisconnected(measureEngineContext(), glued);
    expect(out.pieceCount).toBe(2);
    expect(out.change.warnings.map((x) => x.code)).toEqual(['PARTS_UNDECIDED']);
    const cube = await splitDisconnected(measureEngineContext(), makeObject('cubo', weldedMesh(boxTriangles([[[0, 0, 0], [40, 40, 40]]]))));
    expect(cube.change.warnings).toEqual([]);
  });

  it('las piezas no suman el original (caras de un contorno común repartidas al revés): PARTS_UNDECIDED', async () => {
    const [a, b] = rimPairs(14)[13];
    const out = await splitDisconnected(measureEngineContext(), makeObject('contorno', weldedMesh(shuffled([...a, ...b], 13))));
    expect(out.pieceCount).toBe(2);
    expect(out.change.warnings.map((x) => x.code)).toEqual(['PARTS_UNDECIDED']);
  });

  it('la unión falla: sin aviso', async () => {
    const obj = await twoCubes([5, 1, 2]);
    const union = () => {
      throw new Error('union');
    };
    expect(await partsOverlapWarning(obj, { union })).toBeNull();
  });

  it('el cálculo lanza (Manifold no carga): sin aviso, y Separar entrega las piezas igual', async () => {
    const obj = await twoCubes([5, 1, 2]);
    failing.on = true;
    expect(await partsOverlapWarning(obj)).toBeNull();
    const expected = await engine.splitDisconnectedParts(obj);
    const out = await splitDisconnected(measureEngineContext(), obj);
    expect(out.pieceCount).toBe(2);
    expect(out.parts.map((p) => Array.from(p.mesh.positions))).toEqual(expected.map((p) => Array.from(p.mesh.positions)));
    expect(out.change.warnings ?? []).toEqual([]);
  });

  it('módulo inservible (error fatal del WASM): se relanza y el guardia descarta el módulo', async () => {
    const obj = await twoCubes([5, 1, 2]);
    failing.fatal = true;
    await expect(partsOverlapWarning(obj)).rejects.toMatchObject({ name: 'RuntimeError' });
    expect(isManifoldReady()).toBe(true);
    await expect(runGuardedEngineOperation(() => partsOverlapWarning(obj))).rejects.toMatchObject({ name: 'RuntimeError' });
    expect(isManifoldReady()).toBe(false);
  });
});
