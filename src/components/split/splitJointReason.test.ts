/**
 * @file src/components/split/splitJointReason.test.ts
 * @description Toda unión para pegar dice por qué en su detalle, una sola vez, y el motivo es cierto (lote 6, 26-dic-2026):
 * el ancho de la sección, el fondo medido en toda la cara (no donde se intentó poner el conector) o la falta de un lugar.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../types/kura';
import { strengthNotes } from './SplitJointStrengthNotes';
import { buildJointRows } from '../../core/scene/splitJointStatus';
import { localizeWarnings } from '../../store/operationErrors';
import { makeObject } from '../../engine/__tests__/geometryTestUtils';
import { initManifoldEngine, manifoldToMeshData } from '../../engine/manifoldKernel';
import { executeBedSplitGeometry, planBedSplit, type BedSplitResult, type SplitConnectorOptions, type SplitManualCut } from '../../engine/split';
import { magnetConnector } from '../../engine/split/splitMagnet';

let w: ManifoldToplevel;
beforeAll(async () => {
  w = await initManifoldEngine();
});

const DOWEL: SplitConnectorOptions = { type: 'dowel', size: 3, depth: 6, tolerance: 0.25, count: 1 };
const AUTO: SplitConnectorOptions = { ...DOWEL, size: 4, count: 2, sizeAuto: true };
const LOOSE: SplitConnectorOptions = { ...DOWEL, type: 'loose-dowel' };
const LAP: SplitConnectorOptions = { ...DOWEL, type: 'lap' };
const MAGNET = magnetConnector({ shape: 'round', sizeMm: 5, heightMm: 2, clearanceMm: 0.2, depthClearanceMm: 0.2, hidden: false }, 2);
const CONNECTORS = { espiga: DOWEL, automático: AUTO, tarugo: LOOSE, imán: MAGNET, solape: LAP };

const box = (lo: Vec3, hi: Vec3) => w.Manifold.cube([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]).translate(lo);
const cut = (axis: SplitManualCut['axis'], positionMm: number, tiltDeg?: [number, number]): SplitManualCut => ({ axis, positionMm, ...(tiltDeg ? { tiltDeg } : {}) });
async function split(m: Manifold, manualCuts: SplitManualCut[], connector: SplitConnectorOptions): Promise<BedSplitResult> {
  const obj = makeObject('pieza', manifoldToMeshData(m));
  const plan = await planBedSplit(obj, { widthMm: 250, depthMm: 250, heightMm: 250 }, { connector, manualCuts });
  return executeBedSplitGeometry(obj, plan, { connector });
}

/** Textos que muestra el detalle de cada unión para pegar (avisos propios y firmeza). */
function gluedTexts(res: BedSplitResult): string[][] {
  const joints = res.joints.map((j) => ({ ...j, a: j.a.code, b: j.b.code }));
  const group = { parts: [{ metadata: { split: { joints } } }] } as never;
  const notes = { warnings: res.warnings, suggestions: [], weakJoints: [], gluedByFix: [], changedByFix: [] };
  return buildJointRows(group, notes, null).filter((r) => r.status === 'glue')
    .map((r) => [...localizeWarnings('es', r.warnings, 'mm'), ...strengthNotes('es', r).facts]);
}
const reasons = (res: BedSplitResult) => res.warnings.filter((x) => /^SPLIT_JOINT_(GLUE_ONLY|NO_CONNECTOR)$/.test(x.code)).map((x) => x.params.reason ?? x.code);

describe('toda unión para pegar dice su motivo una vez', () => {
  const models: Array<[string, () => Manifold, SplitManualCut[]]> = [
    ...[4, 5.5, 6.5, 7.5].map((t) => [`pared de ${t} mm`, () => box([0, 0, 0], [60, t, 60]), [cut('z', 30)]] as [string, () => Manifold, SplitManualCut[]]),
    ['barra de 12 × 20', () => box([0, 0, 0], [12, 20, 60]), [cut('z', 30)]],
    ['tapa de 2 mm', () => box([0, 0, 0], [60, 40, 42]), [cut('z', 40)]],
    ['pared de 4 mm con tapa de 6', () => box([0, 0, 0], [200, 4, 36]), [cut('z', 30)]],
    ['franja entre dos cortes', () => box([-60, 0, 0], [60, 40, 60]), [cut('x', -8), cut('x', 8), cut('z', 30)]],
    ['tubo con cortes inclinados cruzados', () => box([-24, -24, 0], [24, 24, 48]).subtract(box([-12, -12, -1], [12, 12, 49])), [cut('y', 4, [-12, -12]), cut('x', -4)]],
  ];
  it.each(models.flatMap(([name, m, cuts]) => Object.entries(CONNECTORS).map(([c, connector]) => [name, c, m, cuts, connector] as const)))('%s, %s', async (_n, _c, m, cuts, connector) => {
    for (const texts of gluedTexts(await split(m(), cuts, connector))) {
      expect(texts.length).toBeGreaterThan(0);
      expect(new Set(texts).size).toBe(texts.length);
    }
  }, 60_000);

  it('una pared de 4 mm deja uniones para pegar (la tabla de arriba no pasa vacía)', async () => {
    expect(gluedTexts(await split(box([0, 0, 0], [60, 4, 60]), [cut('z', 30)], DOWEL))).toHaveLength(1);
  }, 60_000);
});

describe('el motivo es cierto', () => {
  it('solape en una pared delgada con tapa corta: falta fondo, no ancho', async () => {
    const res = await split(box([0, 0, 0], [200, 4, 33]), [cut('z', 30)], LAP);
    expect(reasons(res)).toEqual(['depth']);
    expect(res.joints[0].strength!.discarded).toEqual([]);
  }, 60_000);

  it('caras en cuña con lugar en otra parte: no se dice que falte fondo', async () => {
    const tube = box([-24, -24, 0], [24, 24, 48]).subtract(box([-12, -12, -1], [12, 12, 49]));
    const res = await split(tube, [cut('y', 4, [-12, -12]), cut('x', -4)], { ...DOWEL, depth: 8 });
    expect(reasons(res)).not.toContain('depth');
  }, 60_000);

  it('una tapa sin fondo en ninguna parte sí lo dice, con cualquier conector', async () => {
    for (const c of [DOWEL, AUTO, LOOSE, MAGNET]) expect(reasons(await split(box([0, 0, 0], [60, 40, 42]), [cut('z', 40)], c))).toEqual(['depth']);
    // El tarugo suelto también necesita fondo abajo
    expect(reasons(await split(box([0, 0, 0], [60, 40, 60]), [cut('z', 4)], LOOSE))).toEqual(['depth']);
  }, 60_000);
});
