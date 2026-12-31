/**
 * @file mcp-server/src/__tests__/patternTools.test.ts
 * @description Herramientas MCP `kongroth_pattern_linear`, `kongroth_pattern_circular` y el espejo con plano de
 * `kongroth_mirror_object` sin interfaz: casos válidos (fila, rejilla, circular con y sin giro, espejo con y sin conservar el
 * original), `dryRun` sin efectos, entrada inválida, límites, unión y la regla de los bloqueados (no se mueven, ni se
 * eliminan; un original bloqueado se copia pero no se consume). Modo solo lectura: bloqueado.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createKuraMcpServer } from '../index.js';

const TOKEN = 'p'.repeat(16) + '0123456789abcdef';
const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()?.();
});

async function setup(readOnly = false) {
  const exportDir = await mkdtemp(join(tmpdir(), 'kura3d-pattern-'));
  const { server, bridge, headless } = createKuraMcpServer({ bridgePort: 0, authToken: TOKEN, exportDir, readOnly });
  const client = new Client({ name: 'kura3d-pattern-test', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  cleanup.push(async () => {
    await client.close();
    await server.close();
    await bridge.close();
    await rm(exportDir, { recursive: true, force: true });
  });
  const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args });
  const ok = async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const res = await call(name, args);
    const text = (res.content as Array<{ text?: string }>)[0]?.text ?? '';
    expect(res.isError, `${name}: ${text}`).not.toBe(true);
    return JSON.parse(text);
  };
  const failCode = async (name: string, args: Record<string, unknown>) => {
    const res = await call(name, args);
    expect(res.isError, `${name} debía fallar`).toBe(true);
    const text = (res.content as Array<{ text?: string }>)[0]?.text ?? '';
    return /^\[([a-z-]+)\]/.exec(text)?.[1] ?? text;
  };
  const count = async () => (await ok('kongroth_get_scene_state')).objectCount as number;
  return { headless, call, ok, failCode, count };
}

const box = (h: Awaited<ReturnType<typeof setup>>['headless'], position: [number, number, number] = [0, 0, 0]) =>
  h.createPrimitive({ primitiveType: 'box', params: { width: 10, height: 10, depth: 10 }, position }).then((o) => o.id);

describe('MCP sin interfaz: kongroth_pattern_linear', () => {
  it('fila en X con paso en mm: crea las copias y devuelve sus ids', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless);
    const out = await ok('kongroth_pattern_linear', { ids: [id], count: 4, axis: 'x', distanceMm: 25 });
    const r = out.result ?? out;
    expect(r.createdIds).toHaveLength(3);
    expect(await count()).toBe(4);
  });

  it('rejilla N × M y distancia total', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless);
    await ok('kongroth_pattern_linear', { ids: [id], count: 3, rows: 2, mode: 'total', distanceMm: 60, rowDistanceMm: 40 });
    expect(await count()).toBe(6);
  });

  it('dryRun devuelve posiciones del usuario y no crea nada', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless);
    const out = await ok('kongroth_pattern_linear', { ids: [id], count: 3, axis: 'z', distanceMm: 15, dryRun: true });
    const r = out.result ?? out;
    expect(r.dryRun).toBe(true);
    expect(r.positions.map((p: { positionMm: number[] }) => p.positionMm[2])).toEqual([0, 15, 30]);
    expect(await count()).toBe(1);
  });

  it('entrada inválida y límites', async () => {
    const { headless, failCode, count } = await setup();
    const id = await box(headless);
    expect(await failCode('kongroth_pattern_linear', { ids: [id], count: 3 })).toBe('invalid-params');
    expect(await failCode('kongroth_pattern_linear', { ids: [id], count: 3, distanceMm: 0 })).toBe('invalid-params');
    expect(await failCode('kongroth_pattern_linear', { ids: [id], count: 3, distanceMm: 1, axis: 'w' })).not.toBe('');
    expect(await failCode('kongroth_pattern_linear', { ids: ['nope'], count: 3, distanceMm: 5 })).toBe('not-found');
    expect(await failCode('kongroth_pattern_linear', { count: 3, distanceMm: 5 })).toBe('no-target');
    expect(await failCode('kongroth_pattern_linear', { ids: [id], count: 400, rows: 2, distanceMm: 5, rowDistanceMm: 5 })).toBe('precondition');
    expect(await count()).toBe(1);
  });

  it('la pieza unida no repite el nombre de otra que sigue en la escena', async () => {
    const { headless, ok } = await setup();
    const id = await box(headless);
    const other = await box(headless, [100, 0, 0]);
    const objects = (headless as any).objects as Map<string, { name: string }>;
    objects.get(id)!.name = objects.get(other)!.name = 'Placa';
    const { unionId } = await ok('kongroth_pattern_linear', { ids: [id], count: 2, distanceMm: 8, union: true });
    expect(objects.get(unionId)!.name).toBe('Placa (2)');
  });

  it('unir deja una sola pieza; con una pieza bloqueada se rechaza (también en dryRun) y no se toca', async () => {
    const { headless, ok, failCode, count } = await setup();
    const id = await box(headless);
    await ok('kongroth_pattern_linear', { ids: [id], count: 3, distanceMm: 8, union: true });
    expect(await count()).toBe(1);

    const locked = await box(headless, [100, 0, 0]);
    (headless as any).objects.get(locked).locked = true;
    for (const dryRun of [true, false]) {
      expect(await failCode('kongroth_pattern_linear', { ids: [locked], count: 2, distanceMm: 30, union: true, dryRun })).toBe('locked');
    }
    expect(await count()).toBe(2);
  });

  it('un original bloqueado se copia sin moverse ni borrarse', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless, [0, 0, 0]);
    (headless as any).objects.get(id).locked = true;
    await ok('kongroth_pattern_linear', { ids: [id], count: 2, distanceMm: 30 });
    expect(await count()).toBe(2);
    expect((headless as any).objects.get(id).position).toEqual([0, 0, 0]);
  });

  it('el modo solo lectura la bloquea', async () => {
    const { headless, failCode } = await setup(true);
    const id = await box(headless).catch(() => 'x');
    expect(await failCode('kongroth_pattern_linear', { ids: [id], count: 2, distanceMm: 5 })).toBe('read-only');
  });
});

describe('MCP sin interfaz: kongroth_pattern_circular', () => {
  it('reparte alrededor del centro de la cama y las copias giran', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless, [40, 0, 0]);
    const out = await ok('kongroth_pattern_circular', { ids: [id], count: 4 });
    expect((out.result ?? out).createdIds).toHaveLength(3);
    expect(await count()).toBe(4);
  });

  it('sin girar las copias conserva la orientación (dryRun)', async () => {
    const { headless, ok } = await setup();
    const id = await box(headless, [40, 0, 0]);
    const out = await ok('kongroth_pattern_circular', { ids: [id], count: 3, rotateCopies: false, totalAngleDeg: 180, dryRun: true });
    expect((out.result ?? out).positions).toHaveLength(3);
  });

  it('inválidos: count 1, ángulo 0, punto sin center point, centro sobre la pieza sin girar', async () => {
    const { headless, failCode } = await setup();
    const id = await box(headless, [40, 0, 0]);
    expect(await failCode('kongroth_pattern_circular', { ids: [id], count: 1 })).toBe('invalid-params');
    expect(await failCode('kongroth_pattern_circular', { ids: [id], count: 3, totalAngleDeg: 0 })).toBe('invalid-params');
    expect(await failCode('kongroth_pattern_circular', { ids: [id], count: 3, center: 'point' })).toBe('invalid-params');
    expect(await failCode('kongroth_pattern_circular', { ids: [id], count: 3, center: 'selection', rotateCopies: false })).toBe('precondition');
  });
});

describe('MCP sin interfaz: kongroth_mirror_object con plano', () => {
  it('conserva el original (por defecto) y agrega el reflejo', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless, [30, 0, 0]);
    const out = await ok('kongroth_mirror_object', { objectId: id, plane: 'yz', at: 'bed' });
    expect((out.result ?? out).createdIds).toHaveLength(1);
    expect(await count()).toBe(2);
  });

  it('sin conservar reemplaza; con bloqueada se rechaza (también en dryRun)', async () => {
    const { headless, ok, failCode, count } = await setup();
    const id = await box(headless, [30, 0, 0]);
    await ok('kongroth_mirror_object', { objectId: id, plane: 'yz', at: 'bed', keepOriginal: false });
    expect(await count()).toBe(1);
    (headless as any).objects.get(id).locked = true;
    for (const dryRun of [true, false]) {
      expect(await failCode('kongroth_mirror_object', { objectId: id, plane: 'yz', keepOriginal: false, dryRun })).toBe('locked');
    }
  });

  it('dryRun devuelve el plano; plano y eje incoherentes y llamada vacía se rechazan', async () => {
    const { headless, ok, failCode } = await setup();
    const id = await box(headless, [30, 0, 0]);
    const out = await ok('kongroth_mirror_object', { objectId: id, plane: 'xz', at: 'bed', offsetMm: 12, dryRun: true });
    expect((out.result ?? out).plane).toEqual({ axis: 'y', coordinateMm: 12 });
    expect(await failCode('kongroth_mirror_object', { objectId: id, plane: 'yz', axis: 'z' })).toBe('invalid-params');
    expect(await failCode('kongroth_mirror_object', { objectId: id })).toBe('invalid-params');
  });

  it('solo `axis` sigue reflejando en el lugar', async () => {
    const { headless, ok, count } = await setup();
    const id = await box(headless, [30, 0, 0]);
    await ok('kongroth_mirror_object', { objectId: id, axis: 'x' });
    expect(await count()).toBe(1);
  });
});

describe('MCP sin interfaz: nombres de las copias', () => {
  it('patrón y espejo repetidos no entregan nombres iguales', async () => {
    const { headless, ok } = await setup();
    const id = await box(headless, [30, 0, 0]);
    const names = () => headless.readonlyObjects().map((o) => o.name);
    const [base] = names();
    for (let i = 0; i < 2; i++) await ok('kongroth_mirror_object', { objectId: id, plane: 'yz', at: 'bed' });
    for (let i = 0; i < 2; i++) await ok('kongroth_pattern_linear', { ids: [id], count: 2, distanceMm: 25 });
    expect(names()).toEqual([base, ...['(mirror)', '(mirror 2)', '(copy)', '(copy 2)'].map((mark) => `${base} ${mark}`)]);
  });

  it('la marca que la app puso en otro idioma se cambia por una sola, en inglés', async () => {
    const { headless, ok } = await setup();
    const id = await box(headless, [30, 0, 0]);
    headless.readonlyObjects().find((o) => o.id === id)!.name = 'Tapa (copia 2)';
    await ok('kongroth_pattern_linear', { ids: [id], count: 2, distanceMm: 25 });
    expect(headless.readonlyObjects().map((o) => o.name)).toEqual(['Tapa (copia 2)', 'Tapa (copy)']);
  });
});

describe('MCP sin interfaz: patrón en armado', () => {
  it('cada copia recibe su pose de impresión: al volver a imprimir no se enciman ni salen de la cama', async () => {
    const { headless, ok } = await setup();
    const id = await box(headless, [20, 0, 0]);
    const poses = async () => ((await ok('kongroth_get_scene_state')).objects as Array<{ id: string; position: number[] }>).map((o) => ({ id: o.id, position: o.position }));
    const [original] = await poses();
    await ok('kongroth_set_layout', { layout: 'assembly' });
    const out = await ok('kongroth_pattern_linear', { ids: [id], count: 4, axis: 'z', distanceMm: 25 });
    const armado = await poses();
    expect(armado.map((o) => o.position[2] - armado[0].position[2])).toEqual([0, 25, 50, 75]);
    await ok('kongroth_set_layout', { layout: 'print' });
    const printed = await poses();
    expect(printed[0]).toEqual(original);
    expect(printed.map((o) => o.id)).toEqual([id, ...(out.result ?? out).createdIds]);
    printed.forEach((a, i) => {
      expect(a.position[2], 'apoyada').toBeCloseTo(original.position[2], 6);
      expect(Math.max(Math.abs(a.position[0]), Math.abs(a.position[1])), 'dentro').toBeLessThan(120);
      for (const b of printed.slice(i + 1)) {
        expect(Math.max(Math.abs(a.position[0] - b.position[0]), Math.abs(a.position[1] - b.position[1])), 'separadas').toBeGreaterThanOrEqual(10);
      }
    });
    await ok('kongroth_set_layout', { layout: 'assembly' });
    expect(await poses()).toEqual(armado);
  });

  it.each([['solo la pieza', [0]], ['el hueco primero', [1, 0]]] as const)('un hueco suelto acompaña a su pieza al volver a imprimir, con sus copias (moviendo %s)', async (_way, order) => {
    const { headless, ok } = await setup();
    const at = async (id: string) => ((await ok('kongroth_get_scene_state')).objects as Array<{ id: string; position: number[] }>).find((o) => o.id === id)!.position;
    const between = async (piece: string, hole: string) => {
      const [a, b] = [await at(piece), await at(hole)];
      return b.map((v, i) => Math.round((v - a[i]) * 1e4) / 1e4 + 0);
    };
    const piece = (await headless.createPrimitive({ primitiveType: 'box', params: { width: 40, height: 40, depth: 40 }, position: [0, 0, 0] })).id;
    const hole = (await headless.createPrimitive({ primitiveType: 'box', params: { width: 10, height: 60, depth: 10 }, position: [8, 4, -10], role: 'negative' })).id;
    const place = await between(piece, hole);
    await ok('kongroth_set_layout', { layout: 'assembly' });
    for (const i of order) {
      const id = [piece, hole][i];
      const [x, y, z] = await at(id);
      await ok('kongroth_transform_object', { objectId: id, position: [x + 80, y + 60, z] });
    }
    expect(await between(piece, hole)).toEqual(place);
    const out = await ok('kongroth_pattern_linear', { ids: [piece, hole], count: 3, axis: 'z', distanceMm: 45 });
    await ok('kongroth_set_layout', { layout: 'print' });
    const ids = [piece, hole, ...(out.result ?? out).createdIds];
    expect(ids).toHaveLength(6);
    for (let i = 0; i < ids.length; i += 2) expect(await between(ids[i], ids[i + 1])).toEqual(place);
  });

  for (const layout of ['print', 'assembly']) {
    it(`avisa cuántas copias no caben en la cama (${layout}); si todas caben no avisa`, async () => {
      const { headless, ok } = await setup();
      const id = (await headless.createPrimitive({ primitiveType: 'box', params: { width: 100, height: 10, depth: 100 }, position: [0, 0, 0] })).id;
      await ok('kongroth_set_layout', { layout });
      const out = await ok('kongroth_pattern_linear', { ids: [id], count: 7, distanceMm: 110 });
      const warning = (out.warnings ?? out.result.warnings).find((w: { code: string }) => w.code === 'EXPORT_OUTSIDE_BED');
      await ok('kongroth_set_layout', { layout: 'print' });
      const half = 256 / 2 + 0.05;
      const outside = ((await ok('kongroth_get_scene_state')).objects as Array<{ id: string; position: number[] }>)
        .filter((o) => Math.max(Math.abs(o.position[0]), Math.abs(o.position[1])) + 50 > half);
      expect(outside.length).toBeGreaterThan(0);
      expect(warning.params).toMatchObject({ count: outside.length, reason: 'copies', ids: outside.map((o) => o.id).join(', ') });
      expect(warning.message).toContain(`${outside.length} `);

      const small = await box(headless, [0, 0, 60]);
      const fine = await ok('kongroth_pattern_linear', { ids: [small], count: 2, distanceMm: 12 });
      expect(JSON.stringify(fine)).not.toContain('EXPORT_OUTSIDE_BED');
    });
  }
});
