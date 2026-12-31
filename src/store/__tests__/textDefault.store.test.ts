/**
 * @file src/store/__tests__/textDefault.store.test.ts
 * @description Texto 3D pedido sin palabra: el nuevo guarda la suya, y el de un proyecto anterior (que no la
 * guardaba) conserva «KURA» al cambiarle otra medida.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, expect, it } from 'vitest';
import { DEFAULT_TEXT_3D } from '../../engine/primitiveLimits';
import { createPrimitiveMesh } from '../../engine';
import { useKuraStore } from '../useKuraStore';

const get = useKuraStore.getState;
const baseline = get();
const SIZE = { fontSize: 12, height: 3 };
const width = () => get().objects[0].stats.dimensionsMm[0];
const widthOf = async (text: string) => {
  const { positions } = await createPrimitiveMesh('text', { ...SIZE, text });
  const xs = Array.from(positions).filter((_, i) => i % 3 === 0);
  return Math.max(...xs) - Math.min(...xs);
};

beforeEach(() => useKuraStore.setState({ ...baseline, objects: [], selectedIds: [], past: [], future: [], toasts: [] }, true));

it('un texto nuevo sin palabra guarda la que dibuja', async () => {
  const created = await get().createPrimitive('text', { ...SIZE });
  expect(created?.primitiveParams?.text).toBe(DEFAULT_TEXT_3D);
  expect(width()).toBeCloseTo(await widthOf(DEFAULT_TEXT_3D), 3);
});

it('un texto antiguo sin palabra guardada sigue diciendo KURA al cambiar su altura', async () => {
  const created = await get().createPrimitive('text', { ...SIZE, text: 'KURA' });
  const id = created!.id;
  // Así lo dejaban las versiones anteriores: la malla dice KURA y los parámetros no traen la palabra.
  useKuraStore.setState((s) => ({ objects: s.objects.map((o) => ({ ...o, primitiveParams: { ...SIZE } })) }));
  const before = width();
  await get().updatePrimitiveParams(id, { kind: 'primitive', params: { height: 5 } });
  expect(get().objects[0].stats.dimensionsMm[1]).not.toBeCloseTo(3, 1);
  expect(width()).toBeCloseTo(before, 3);
});
