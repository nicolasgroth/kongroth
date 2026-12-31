/**
 * @file mcp-server/src/__tests__/looseHoleParity.test.ts
 * @description Los huecos sueltos quedan igual con la app conectada y sin ella: al mover, copiar, espejar, restar, unir,
 * borrar y cambiar de modo, cada objeto está en el mismo lugar en armado y en imprimir (`src/core/scene/holeOwner.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { SceneObject } from '../../../src/types/kura';
import { MODES, openSide, type Side } from './liveParityTestUtils.js';

const round = (v: readonly number[]) => v.map((n) => Math.round(n * 1000) / 1000 + 0);
const pose = (o: Pick<SceneObject, 'position' | 'rotation'>) => [round(o.position), round(o.rotation)];

/**
 * Cada objeto en armado y en imprimir, y dónde está la pieza de cada hueco. Sin orden: la app pone las copias junto a su
 * original y el MCP sin interfaz, al final.
 */
async function look(side: Side) {
  const seen = () => new Map(side.objects().map((o) => [o.id, pose(o)]));
  const assembly = seen();
  const objects = side.objects().map((o) => ({ id: o.id, role: o.role, owner: o.holeOf }));
  await side.call('kongroth_set_layout', { layout: 'print' });
  const print = seen();
  await side.call('kongroth_set_layout', { layout: 'assembly' });
  expect(seen()).toEqual(assembly);
  return objects.map(({ id, role, owner }) => JSON.stringify({ role, assembly: assembly.get(id), print: print.get(id), owner: owner && print.get(owner) })).sort();
}

type Scene = { side: Side; piece: string; hole: string; other: string };
type Reply = Awaited<ReturnType<Side['call']>>;
const move = (side: Side, objectId: string, position: number[]) => side.call('kongroth_transform_object', { objectId, position });
const joinWithOther = async ({ side, piece, other }: Scene, operation: string) => {
  await move(side, other, [50, 15, 0]);
  return side.call('kongroth_boolean_operation', { targetId: piece, toolIds: [other], operation });
};
/** El hueco sobresale por ese lado: ya está en el borde y no se mueve. Repetirlo no cambia nada. */
const alignTwice = async (side: Side, objectIds: string[]) => {
  await move(side, objectIds[1], [38, 19, -5]);
  const at = () => objectIds.map((id) => side.objects().find((o) => o.id === id)!.position[0]);
  await side.call('kongroth_align_objects', { objectIds, mode: 'maxX' });
  const [piece, hole] = at();
  expect([Math.round(piece), Math.round(hole)]).toEqual([23, 38]);
  const again = await side.call('kongroth_align_objects', { objectIds, mode: 'maxX' });
  expect(at()).toEqual([piece, hole]);
  return again;
};
const STEPS: Record<string, (s: Scene) => Promise<Reply>> = {
  'mover la pieza': ({ side, piece }) => move(side, piece, [80, 60, 0]),
  'girar la pieza': ({ side, piece }) => side.call('kongroth_transform_object', { objectId: piece, position: [40, 0, 10], rotation: [0, 0, 0.6] }),
  'sacar el hueco': ({ side, hole }) => move(side, hole, [8, 90, -10]),
  'llevar el hueco a la otra': ({ side, hole }) => move(side, hole, [125, 4, -10]),
  'patrón apilado': ({ side, piece, hole }) => side.call('kongroth_pattern_linear', { ids: [piece, hole], count: 3, axis: 'z', distanceMm: 40 }),
  'patrón de solo el hueco': ({ side, hole }) => side.call('kongroth_pattern_linear', { ids: [hole], count: 2, axis: 'x', distanceMm: -14 }),
  'espejo con copia': ({ side, piece, hole }) => side.call('kongroth_mirror_object', { ids: [piece, hole], plane: 'yz', at: 'bed', offsetMm: 70, keepOriginal: true }),
  'espejo que reemplaza solo la pieza': ({ side, piece }) => side.call('kongroth_mirror_object', { ids: [piece], plane: 'yz', at: 'bed', offsetMm: 70, keepOriginal: false }),
  'alinear la pieza y el hueco': ({ side, piece, hole }) => alignTwice(side, [piece, hole]),
  restar: (s) => joinWithOther(s, 'subtract'),
  unir: (s) => joinWithOther(s, 'union'),
  'borrar la pieza': ({ side, piece }) => side.call('kongroth_delete_object', { objectId: piece }),
  'convertir la otra en hueco': ({ side, other }) => side.call('kongroth_set_object_role', { objectIds: [other], role: 'negative' }),
};

/** Cubo de 40 mm con un hueco que lo atraviesa y otro cubo al lado, corridos en armado. */
async function build(side: Side): Promise<Scene> {
  const piece = await side.box(40, { position: [0, 0, 0] });
  const hole = (await side.call('kongroth_create_primitive', {
    primitiveType: 'box', params: { width: 10, depth: 10, height: 60 }, position: [8, 4, -10], role: 'negative',
  })).result.id as string;
  const other = await side.box(40, { position: [120, 0, 0] });
  await side.call('kongroth_set_layout', { layout: 'assembly' });
  await move(side, piece, [20, 15, 5]);
  return { side, piece, hole, other };
}

describe('huecos sueltos con la app y sin ella', () => {
  it.each(Object.keys(STEPS))('%s', async (name) => {
    const seen = [];
    for (const mode of MODES) {
      const scene = await build(await openSide(mode));
      const start = await look(scene.side);
      expect(scene.side.objects().find((o) => o.id === scene.hole)!.holeOf, mode).toBe(scene.piece);
      const reply = await STEPS[name](scene);
      expect(reply.isError, `${mode}: ${reply.text}`).toBe(false);
      const once = await look(scene.side);
      // Y otra edición encima de lo que quedó.
      if (scene.side.objects().some((o) => o.id === scene.piece)) await move(scene.side, scene.piece, [-70, 30, 0]);
      seen.push({ start, once, twice: await look(scene.side) });
    }
    expect(seen[1]).toEqual(seen[0]);
  });
});
