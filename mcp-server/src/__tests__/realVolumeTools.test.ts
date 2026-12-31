/**
 * @file mcp-server/src/__tests__/realVolumeTools.test.ts
 * @description Volumen real por MCP (`docs/diseno/VOLUMEN_REAL_INSPECTOR.md`, criterios 1 y 7): dos cubos de 10 mm
 * cruzados en un objeto dan 1 640 mm³ en `kongroth_measure_object` sin la app y con la app conectada (el Command Bus
 * real de la app, por el WebSocket del puente), con el mismo resultado por los dos caminos; separar cuerpos avisa
 * `PARTS_OVERLAP` sin la app (en el resultado) y con la app (en el sobre, al lado del arreglo de piezas, que no cambia).
 * El inspector, `kongroth_measure_object` y `kongroth_analyze_printability` dan el mismo volumen con la misma nota, también con la
 * malla abierta y las estadísticas que dejó la importación.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { initManifoldEngine } from '../../../src/engine/manifoldKernel';
import { makeObject } from '../../../src/engine/__tests__/geometryTestUtils';
import { centerMeshOnBed } from '../../../src/engine/io/meshBuffers';
import { shownRealVolume } from '../../../src/engine/measure';
import { boxTriangles, cubesAt, insideOut, shuffled, weldedMesh } from '../../../src/engine/measure/__tests__/sharedCubesFixtures';
import { computeMeshStats } from '../../../src/engine/meshStats';
import { concat } from '../../../src/engine/split/__tests__/crossedShellsFixtures';
import { actionAvailability } from '../../../src/store/actionsCatalog';
import { mayHaveCrossingParts, requestRealVolume } from '../../../src/store/realVolumeRequest';
import { useKuraStore } from '../../../src/store/useKuraStore';
import type { MeshData, SceneObject, Vec3 } from '../../../src/types/kura';
import { connectApp, session, text } from './mcpSessionTestUtils.js';

/** Dos cubos de 10 mm, el segundo desplazado `offset`, en una sola malla sin unir. */
async function cubes(offset: Vec3 = [5, 1, 2]): Promise<MeshData> {
  const w = await initManifoldEngine();
  const a = w.Manifold.cube([10, 10, 10], false);
  const b = w.Manifold.cube([10, 10, 10], false).translate(offset);
  try {
    return concat([{ m: a }, { m: b }]);
  } finally {
    a.delete();
    b.delete();
  }
}

const body = (res: Awaited<ReturnType<Awaited<ReturnType<typeof session>>['client']['callTool']>>) => {
  expect(Boolean(res.isError), text(res)).toBe(false);
  return JSON.parse(text(res));
};

/** Sesión sin la app con los cubos (o la malla dada) como objeto `cubos`. */
async function headlessSession(offset?: Vec3, mesh?: MeshData) {
  const s = await session();
  s.headless.addObject({ ...makeObject('cubos', mesh ?? (await cubes(offset))), name: 'Cubes' });
  return s;
}

/** Sesión con la app conectada: el puente lleva cada comando al Command Bus real con los mismos cubos. */
async function liveSession(offset?: Vec3, mesh?: MeshData) {
  const s = await session();
  useKuraStore.setState({ objects: [{ ...makeObject('cubos', mesh ?? (await cubes(offset))), name: 'Cubes' }], selectedIds: [], past: [], future: [], engineReady: true, busyOperation: null });
  await connectApp(s.bridge);
  return s;
}

const measure = (s: Awaited<ReturnType<typeof session>>) => s.client.callTool({ name: 'kongroth_measure_object', arguments: { objectId: 'cubos' } });

describe('kongroth_measure_object con partes que se cruzan', () => {
  it('sin la app: 1 640 mm³, la suma y la línea', async () => {
    const r = body(await measure(await headlessSession()));
    expect(r).toMatchObject({
      volumeMm3: 1640, volumeMl: 1.64, volumeApproximate: false, partsSumMm3: 2000, crossingParts: 2,
      volumeNote: 'The parts of this model intersect; summed separately they would give 2000 mm³',
    });
    expect(r).not.toHaveProperty('warnings');
  });

  it('con la app: el mismo resultado por el Command Bus', async () => {
    const headless = body(await measure(await headlessSession()));
    const live = body(await measure(await liveSession()));
    expect(live.mode).toBe('live-bridge');
    expect(live.result).toEqual(headless);
  });

  it('tres cubos, dos con una cara en común (vértices soldados): la unión, el mismo número por los dos caminos', async () => {
    const mesh = weldedMesh(boxTriangles(cubesAt([[0, 0, 0], [20, 0, 0], [40, 0, 0]])));
    const headless = body(await measure(await headlessSession(undefined, mesh)));
    const live = body(await measure(await liveSession(undefined, { ...mesh })));
    expect(headless).toMatchObject({ volumeMm3: 128_000, volumeApproximate: false, partsSumMm3: 192_000 });
    expect(live.result).toEqual(headless);
  });

  it('partes separadas: el volumen de siempre, sin campos nuevos, por los dos caminos', async () => {
    const headless = body(await measure(await headlessSession([30, 0, 0])));
    const live = body(await measure(await liveSession([30, 0, 0])));
    expect(headless).toMatchObject({ volumeMm3: 2000, volumeApproximate: false });
    expect(headless).not.toHaveProperty('volumeNote');
    expect(live.result).toEqual(headless);
  });
});

describe('El mismo volumen en el inspector, en measure_object y en el informe de imprimibilidad', () => {
  const OPEN = 'Approximate volume: the mesh is not closed or has flipped faces. Repair it to get the exact volume';
  const CROSS = 'The parts of this model intersect; summed separately they would give 16000 mm³';
  const three = boxTriangles(cubesAt([[0, 0, 0], [60, 0, 0], [120, 0, 0]]));
  const crossed = boxTriangles(cubesAt([[0, 0, 0], [10, 0, 0]], 20));
  const leaking = [...boxTriangles(cubesAt([[0, 0, 0]])), ...insideOut(boxTriangles(cubesAt([[25, 10, 10]], 20)))];
  const LEAK = 'Approximate volume: this model has cavities that stick out of the part or inside-out parts (faces pointing inward)';
  const cases: Array<[string, Vec3[][], number, boolean, string | undefined]> = [
    ['tres cubos y un triángulo menos', three.slice(1), 192_000, true, OPEN],
    ['tres cubos cerrados', three, 192_000, false, undefined],
    ['dos cubos de 20 mm encimados', crossed, 12_000, false, CROSS],
    ['los mismos, con las normales al revés', insideOut(crossed), 12_000, false, CROSS],
    ['un hueco que se sale de su cubo', leaking, 56_000, true, LEAK],
  ];
  // El mismo modelo en milímetros y dibujado en metros, corregido con «Escalar ×1000».
  for (const unit of [1, 1000]) for (const [tag, drawn, volumeMm3, approximate, note] of cases) {
    it(unit === 1 ? tag : `${tag}, en metros y con escala 1000`, async () => {
      const tris = drawn.map((t) => t.map((p) => p.map((x) => x / unit) as Vec3));
      // Como al importar: las estadísticas son del archivo y la malla queda centrada sobre la cama.
      const file = weldedMesh(tris);
      const obj = { ...makeObject('cubos', centerMeshOnBed(file).mesh), name: 'Cubes', stats: computeMeshStats(file), scale: [unit, unit, unit] as Vec3 };

      const shown = shownRealVolume(obj.stats.volumeMm3 * unit ** 3, mayHaveCrossingParts(obj) ? await requestRealVolume(obj) : undefined, obj.scale);
      expect(shown.volumeMm3).toBeCloseTo(volumeMm3, 1);
      expect(shown.approximate).toBe(approximate);

      const h = await session();
      h.headless.addObject({ ...obj });
      const live = await session();
      useKuraStore.setState({ objects: [{ ...obj }], selectedIds: [], past: [], future: [], engineReady: true, busyOperation: null });
      await connectApp(live.bridge);
      const measured = body(await measure(h));
      expect(measured.volumeApproximate).toBe(approximate);
      expect(measured.volumeMm3).toBeCloseTo(volumeMm3, 1);
      expect(measured.volumeNote).toBe(note);
      expect(body(await measure(live)).result).toEqual(measured);

      const printed = async (s: typeof h) => body(await s.client.callTool({ name: 'kongroth_analyze_printability', arguments: { objectId: 'cubos' } }));
      for (const report of [await printed(h), (await printed(live)).result]) {
        expect(report.volumeCm3).toBeCloseTo(volumeMm3 / 1000, 3);
        expect(report.volumeApproximate).toBe(approximate);
        expect(report.volumeNote).toBe(note);
        expect(report.partsSumMm3).toBe(measured.partsSumMm3);
      }
    });
  }
});

describe('Separar cuerpos avisa si las partes se cruzan', () => {
  const OVERLAP = { code: 'PARTS_OVERLAP', params: { count: 2, extraMm3: 360 }, message: '2 parts intersect: together they add up to 360 mm³ more than the model.' };

  for (const tool of ['kongroth_separate_bodies', 'kongroth_split_disconnected']) {
    it(`${tool} sin la app: el aviso en el resultado`, async () => {
      const s = await headlessSession();
      const r = body(await s.client.callTool({ name: tool, arguments: { objectId: 'cubos' } }));
      expect(r.parts).toHaveLength(2);
      expect(r.warnings).toContainEqual(expect.objectContaining(OVERLAP));
    });

    it(`${tool} con la app: el arreglo de piezas no cambia y el aviso va en el sobre`, async () => {
      const s = await liveSession();
      const r = body(await s.client.callTool({ name: tool, arguments: { objectId: 'cubos' } }));
      expect(Array.isArray(r.result)).toBe(true);
      expect(r.result).toHaveLength(2);
      expect(r.result[0]).toEqual(expect.objectContaining({ id: expect.any(String), name: expect.any(String) }));
      expect(r.warnings).toContainEqual(expect.objectContaining(OVERLAP));
    });
  }

  it('dos cubos que comparten una arista: la acción de la app se ofrece y separa las mismas piezas que por MCP', async () => {
    const mesh = weldedMesh(shuffled(boxTriangles(cubesAt([[0, 0, 0], [40, 40, 0]])), 3));
    /** Volumen y centro de cada pieza de la escena; todas cerradas. */
    const pieces = (objects: SceneObject[]) => objects.map((o) => {
      const stats = computeMeshStats(o.mesh);
      expect(stats.isManifold).toBe(true);
      return [Math.round(stats.volumeMm3), ...o.position.map(Math.round)].join(' ');
    }).sort();
    const separate = (s: Awaited<ReturnType<typeof session>>) => s.client.callTool({ name: 'kongroth_separate_bodies', arguments: { objectId: 'cubos' } });

    const h = await headlessSession(undefined, mesh);
    body(await separate(h));
    const headless = pieces(h.headless.getSceneState().objects.map((o) => h.headless.getObject(o.id)));
    const live = await liveSession(undefined, mesh);
    body(await separate(live));
    const byBridge = pieces(useKuraStore.getState().objects);

    await liveSession(undefined, mesh);
    useKuraStore.getState().setSelection(['cubos']);
    expect(actionAvailability(useKuraStore.getState(), 'splitParts')).toEqual({ enabled: true });
    await useKuraStore.getState().splitDisconnectedObject('cubos');
    expect(pieces(useKuraStore.getState().objects)).toEqual(byBridge);
    expect(headless).toEqual(byBridge);
    expect(byBridge).toHaveLength(2);
    for (const p of byBridge) expect(p).toMatch(/^64000 /);
  });

  it('huecos que se cruzan: PARTS_UNDECIDED por los dos caminos, con las mismas piezas', async () => {
    const box = (min: Vec3, side: number) => boxTriangles([[min, [side, side, side]]]);
    const mesh = weldedMesh([...box([0, 0, 0], 40), ...box([60, 0, 0], 10), ...insideOut(box([5, 5, 5], 20)), ...insideOut(box([15, 15, 15], 20))]);
    const separate = async (s: Awaited<ReturnType<typeof session>>) => body(await s.client.callTool({ name: 'kongroth_separate_bodies', arguments: { objectId: 'cubos' } }));
    const h = await separate(await headlessSession(undefined, mesh));
    const l = await separate(await liveSession(undefined, { ...mesh }));
    const warning = expect.objectContaining({ code: 'PARTS_UNDECIDED', message: expect.stringContaining('may not add up to the original') });
    expect(h.warnings).toContainEqual(warning);
    expect(l.warnings).toContainEqual(warning);
    expect(h.parts).toHaveLength(2);
    expect(l.result).toHaveLength(2);
  });

  it('partes separadas: sin aviso por los dos caminos', async () => {
    const h = body(await (await headlessSession([30, 0, 0])).client.callTool({ name: 'kongroth_separate_bodies', arguments: { objectId: 'cubos' } }));
    expect(h).not.toHaveProperty('warnings');
    const l = body(await (await liveSession([30, 0, 0])).client.callTool({ name: 'kongroth_separate_bodies', arguments: { objectId: 'cubos' } }));
    expect(l).not.toHaveProperty('warnings');
    expect(l.result).toHaveLength(2);
  });
});
