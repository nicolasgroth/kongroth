/**
 * @file src/store/__tests__/historySequences.store.test.ts
 * @description Secuencias con semilla fija de 8 a 20 operaciones (crear, mover, girar, duplicar, agrupar, cortar, restar,
 * reparar, simplificar, recalcular, pintar, placas) mezcladas con Deshacer, Rehacer, saltos en el historial y el «Deshacer» de los avisos,
 * sobre piezas giradas en los tres ejes, fuera del origen, con escala no uniforme, agrupadas y en la segunda placa. Tras
 * cada movimiento del historial la escena entera (piezas, mallas, poses de Armado e Imprimir, grupos, placas, selección, caja de lo
 * que se exporta y Mensajes de malla) es la que había en ese punto; cada operación registra a lo más un paso; y un
 * aviso solo ofrece «Deshacer» si su operación es la última. En la suite corren 40; `KURA_SECUENCIAS=500` corre más y
 * `KURA_SECUENCIAS_INFORME=<ruta>` escribe el detalle por semilla para comparar dos versiones.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterAll, describe, expect, it } from 'vitest';
import { recomputeWithToast } from '../../components/useFunctionKeys';
import { APP_BUILD_POLICY, buildSceneObject } from '../../core/scene/sceneObjects';
import { applyTransformToMesh } from '../../engine/primitives';
import type { MeshData } from '../../types/kura';
import { isPaintDeltaStep } from '../historySteps';
import { printPosedObjects } from '../sceneLayout';
import { indexObjects, toastActionBlock } from '../toastActionState';
import { useKuraStore } from '../useKuraStore';
import { addBox, resetStore, store } from './storeTestUtils';

const FIRST_SEED = 5000;
const BLOCK = 20;
/** Una operación que no termina en este plazo es una falla. */
const OP_TIMEOUT_MS = 10_000;
/** Node sin sus tipos en el proyecto (como `realVolumeFile.perf.test.ts`). */
const node = (globalThis as unknown as {
  process: { env: Record<string, string | undefined>; getBuiltinModule: (id: 'node:fs') => { writeFileSync: (path: string, data: string) => void } };
}).process;
const SEQUENCES = Number(node.env.KURA_SECUENCIAS ?? 40);
const REPORT = node.env.KURA_SECUENCIAS_INFORME;

/** Generador con semilla (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)], range: (lo: number, hi: number) => lo + next() * (hi - lo) };
}
type Random = ReturnType<typeof random>;

/** Huella del contenido de una malla (FNV-1a sobre sus bytes y colores): ve también un cambio hecho en el lugar. */
function meshPrint(mesh: MeshData): string {
  let h = 0x811c9dc5;
  const eat = (view: ArrayBufferView) => {
    for (const b of new Uint8Array(view.buffer, view.byteOffset, view.byteLength)) h = Math.imul(h ^ b, 0x01000193);
  };
  eat(mesh.positions);
  eat(mesh.indices);
  for (const c of mesh.faceColors ?? []) for (let i = 0; i < c.length; i++) h = Math.imul(h ^ c.charCodeAt(i), 0x01000193);
  return `${mesh.indices.length}:${mesh.positions.length}:${mesh.faceColors?.length ?? 0}:${h >>> 0}`;
}

/** Caja de mundo de cada pieza tal como se exporta (pose de Imprimir). */
function exportedBoxes(): string {
  return JSON.stringify(printPosedObjects(store()).map((o) => {
    const p = applyTransformToMesh(o.mesh, o.position, o.rotation, o.scale).positions;
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], p[i + k]);
      box[k + 3] = Math.max(box[k + 3], p[i + k]);
    }
    return [o.id, ...box.map((v) => Math.round(v * 1e4) / 1e4)];
  }));
}

/** Mensajes que ofrecen algo sobre una malla que sigue como estaba. */
const meshNotices = () => {
  const index = indexObjects(store().objects);
  return store().toastHistory
    .filter((e) => !e.applied && e.actions?.some((a) => a.watch === 'mesh' && toastActionBlock(a, false, index) === null))
    .map((e) => `${e.kind}|${e.text}|${(e.objectIds ?? e.actions?.[0].targetIds ?? []).join()}|${e.actions?.map((a) => a.label).join()}`);
};

function photo() {
  const { objects, groups, plates, layout, selectedIds } = store();
  return {
    piezas: JSON.stringify(objects.map(({ mesh, ...rest }) => ({ ...rest, mesh: meshPrint(mesh) }))),
    grupos: JSON.stringify(groups),
    placas: JSON.stringify(plates),
    vista: layout,
    exportado: exportedBoxes(),
    selección: JSON.stringify(selectedIds),
    mensajes: meshNotices(),
  };
}
type Photo = ReturnType<typeof photo>;
const SCENE_KEYS = ['piezas', 'grupos', 'placas', 'vista', 'exportado', 'selección'] as const;
const sceneDiff = (want: Photo, got: Photo, skip: readonly string[] = []) => SCENE_KEYS.filter((k) => !skip.includes(k) && want[k] !== got[k]);

/** Caja sin una cara, con los avisos con los que entraría al importarla: uno que pide reparar y uno que ofrece separar. */
function addOpenBox(rnd: Random, n: number) {
  const s = 10 + rnd.int(10);
  const p: number[] = [];
  for (let i = 0; i < 8; i++) p.push(i & 1 ? s : 0, i & 2 ? s : 0, i & 4 ? s : 0);
  const idx = [0, 2, 3, 0, 3, 1, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
  const id = `open${n}`;
  const obj = buildSceneObject(
    { id, name: `Abierta ${n}`, source: 'import', mesh: { positions: new Float32Array(p), indices: new Uint32Array(idx), normals: new Float32Array(24) }, position: [rnd.range(-50, 50), 0, rnd.range(-50, 50)], color: '#38bdf8' } as never,
    APP_BUILD_POLICY,
  );
  useKuraStore.setState((st) => ({ objects: [...st.objects, obj] }));
  store().addToast(`${obj.name}: varios cuerpos`, 'info', { label: 'Separar', run: () => void store().splitDisconnectedObject(id), targetIds: [id], watch: 'mesh' });
  store().addToast(`${obj.name}: malla abierta`, 'warning', { label: 'Reparar malla', run: () => void store().repairObjectMesh(id), targetIds: [id], watch: 'mesh', repairs: true }, { objectIds: [id] });
}

const spin = (rnd: Random): [number, number, number] => [rnd.range(-3, 3), rnd.range(-3, 3), rnd.range(-3, 3)];

async function buildScene(rnd: Random) {
  await resetStore('es');
  useKuraStore.setState({ groups: [], plates: [], layout: 'print', activePlateId: null, askBeforeParamsLoss: false, smoothSession: null, simplifyPreview: null, selectionByUser: false } as never);
  store().resetMessages();
  const boxes: { id: string }[] = [];
  for (let i = 0; i < 3; i++) boxes.push(await addBox(10 + rnd.int(12), [rnd.range(-60, 60), 0, rnd.range(-60, 60)], { name: `Pieza ${i}` }));
  // Una pieza con triángulos de sobra para Simplificar.
  if (rnd.next() < 0.5) boxes.push(await store().createPrimitive('sphere', undefined, { position: [rnd.range(-60, 60), 0, rnd.range(-60, 60)], rotation: spin(rnd), name: 'Esfera' }) as { id: string });
  store().resetMessages();
  addOpenBox(rnd, 1);
  if (rnd.next() < 0.5) addOpenBox(rnd, 2);
  store().setObjectTransform(boxes[0].id, { rotation: [rnd.range(-3, 3), rnd.range(-3, 3), rnd.range(-3, 3)] });
  store().setObjectTransform(boxes[1].id, { scale: [rnd.range(0.5, 2), rnd.range(0.5, 2), rnd.range(0.5, 2)], rotation: [rnd.range(-3, 3), 0, rnd.range(-3, 3)] });
  store().commitTransformSnapshot();
  if (rnd.next() < 0.5) store().groupObjects([boxes[0].id, boxes[1].id]);
  if (rnd.next() < 0.5) {
    store().createPlate({ name: 'Uno' });
    store().createPlate({ name: 'Dos' });
    const second = store().plates.at(-1);
    if (second) store().moveToPlate(second.id, [boxes[2].id]);
  }
  useKuraStore.setState({ selectedIds: [boxes[rnd.int(3)].id], past: [], future: [], toasts: [] });
}

/** `prepare`: lo que la persona elige antes, que ya es parte del punto al que se vuelve. */
type Op = [name: string, run: (rnd: Random) => unknown, prepare?: (rnd: Random) => void];
/** Operaciones: cada una elige sus piezas por posición, así la misma semilla hace lo mismo en dos versiones. */
const OPS: Op[] = [
  ['crear', (r) => store().createPrimitive(r.pick(['box', 'cylinder', 'sphere'] as const), undefined, r.next() < 0.5 ? { placement: 'free' } : { position: [r.range(-60, 60), 0, r.range(-60, 60)] })],
  ['mover', (r) => { store().setObjectTransform(r.pick(store().objects).id, { position: [r.range(-70, 70), r.range(0, 5), r.range(-70, 70)] }); store().commitTransformSnapshot(); }],
  ['girar', (r) => store().setObjectTransform(r.pick(store().objects).id, { rotation: spin(r) }, true)],
  ['escalar', (r) => store().setObjectTransform(r.pick(store().objects).id, { scale: [r.range(0.5, 2), r.range(0.5, 2), r.range(0.5, 2)] }, true)],
  ['empujar', (r) => store().nudgeSelectedObjects([r.range(-9, 9), 0, r.range(-9, 9)])],
  ['duplicar', (r) => store().duplicateObjects([r.pick(store().objects).id])],
  ['borrar', (r) => { if (store().objects.length > 2) store().deleteObjects([r.pick(store().objects).id]); }],
  ['agrupar', (r) => { const a = r.pick(store().objects).id; const b = r.pick(store().objects).id; if (a !== b) store().groupObjects([a, b]); }],
  ['desagrupar', (r) => { const g = r.pick(store().groups); if (g) store().ungroupObjects(g.id); }],
  ['cortar', (r) => store().planeCutObject(r.pick(store().objects).id, { axis: r.pick(['x', 'y', 'z']), offset: r.range(-2, 2), connectorType: r.pick(['none', 'dowel']), connectorSize: 2, connectorDepth: 2, connectorCount: 1, tolerance: 0.2, keepMode: 'both', keptHalfPlacement: 'inPlace' } as never)],
  ['espejar', (r) => store().mirrorObject(r.pick(store().objects).id, r.pick(['x', 'y', 'z'] as const))],
  ['reparar', (r) => store().repairObjectMesh((store().objects.find((o) => !o.stats.isManifold) ?? r.pick(store().objects)).id)],
  ['reparar varias', () => store().repairObjectMeshes(store().objects.filter((o) => !o.stats.isManifold).map((o) => [o.id]))],
  ['simplificar', (r) => store().simplifySelectedMesh((store().objects.find((o) => o.stats.triangles > 200) ?? r.pick(store().objects)).id, { mode: 'target', targetPercent: 40 + r.int(40) })],
  ['recalcular', () => recomputeWithToast(), (r) => store().setSelection(store().objects.slice(0, 1 + r.int(5)).map((o) => o.id))],
  ['agregar hueco', (r) => store().addPieceToObject(r.pick(['box', 'cylinder', 'disc'] as const), 'negative', r.pick(store().objects).id)],
  ['agregar pieza', (r) => store().addPieceToObject('box', 'positive', r.pick(store().objects).id)],
  ['aplicar restas', () => store().applyHolesOnSolids()],
  ['pintar', (r) => { store().setPaintSettings({ paintColor: r.pick(['#ff0000', '#00ff00', '#0000ff']) }); const o = r.pick(store().objects); store().paintObjectSurface(o.id, null, r.int(o.mesh.indices.length / 3), r.pick(['smart_fill', 'whole'] as const)); }],
  ['crear placa', () => { if (store().plates.length < 4) store().createPlate(); }],
  ['mover a placa', (r) => { const p = r.pick(store().plates); if (p) store().moveToPlate(p.id, [r.pick(store().objects).id]); }],
  ['repartir', () => store().spreadOnePlatePerObject(store().objects.slice(0, 3).map((o) => o.id))],
  ['quitar placa', (r) => { const p = r.pick(store().plates); if (p && store().plates.length > 1) store().removePlate(p.id); }],
  ['centrar en la cama', (r) => store().centerSelectionOnBed([r.pick(store().objects).id])],
  ['quitar giro', (r) => store().resetObjectsRotation([r.pick(store().objects).id])],
];
/** Las que cambian la escena y muestran su resultado: con paso, alguno de sus avisos trae «Deshacer». */
const ANNOUNCED = new Set(['crear', 'duplicar', 'borrar', 'agrupar', 'desagrupar', 'cortar', 'espejar', 'reparar', 'reparar varias', 'simplificar', 'recalcular', 'crear placa', 'centrar en la cama', 'quitar giro', 'agregar hueco', 'agregar pieza', 'aplicar restas']);

const UNDO = 'Deshacer';
const undoOf = (entry: { actions?: ReadonlyArray<{ label: string; applicable?: () => boolean; run: () => unknown }> }) =>
  entry.actions?.find((a) => a.label === UNDO && (a.applicable?.() ?? true));

const counts: Record<string, number> = {};
const report: { seed: number; ops: string[]; wrong: string[] }[] = [];

async function sequence(seed: number): Promise<{ ops: string[]; wrong: string[] }> {
  const rnd = random(seed);
  const wrong: string[] = [];
  const ops: string[] = [];
  await buildScene(rnd);
  /** Foto de cada punto del historial (null: no se sabe) y qué operación registró el paso que llega a él. */
  let points: (Photo | null)[] = [photo()];
  let owners: number[] = [];
  /** Pasos que solo guardan los colores cambiados: al cruzarlos, la vista y la selección siguen como están. */
  let onlyColors: boolean[] = [];
  /** Operación que mostró cada aviso. */
  const toastOwner = new Map<string, number>();
  const at = () => store().past.length;
  const total = 8 + rnd.int(13);

  /** Comprueba el punto al que se llegó desde `from` y los avisos que quedan. */
  const check = (what: string, from: number) => {
    const want = points[at()];
    const got = photo();
    const byColors = onlyColors[at() < from ? at() : at() - 1];
    if (want) {
      const diff = sceneDiff(want, got, !byColors ? [] : want.vista === got.vista ? ['selección'] : ['selección', 'vista', 'piezas', 'exportado']);
      if (diff.length) wrong.push(`${what}: no volvió a ${diff.join(', ')}`);
      const missing = want.mensajes.filter((m) => !got.mensajes.includes(m));
      if (missing.length) wrong.push(`${what}: faltan en Mensajes ${missing.map((m) => m.split('|').slice(0, 2).join(' ')).join('; ')}`);
    }
    if (new Set(got.mensajes).size !== got.mensajes.length) wrong.push(`${what}: Mensajes repetidos`);
    if (!byColors && store().selectionByUser) wrong.push(`${what}: la selección quedó como del usuario`);
    const ids = new Set(store().objects.map((o) => o.id));
    if (store().selectedIds.some((id) => !ids.has(id))) wrong.push(`${what}: quedó elegida una pieza que no existe`);
  };
  const checkOffers = (what: string) => {
    for (const e of store().toastHistory) {
      if (undoOf(e) && toastOwner.get(e.id) !== owners[at() - 1]) wrong.push(`${what}: «${e.text}» ofrece deshacer otra operación`);
    }
  };

  for (let n = 0; n < total; n++) {
    // Entre operaciones la persona elige piezas y cambia de vista: no son pasos, pero cambian el punto donde está.
    if (rnd.next() < 0.4) store().setUserSelection([rnd.pick(store().objects).id, rnd.pick(store().objects).id]);
    if (rnd.next() < 0.12) store().setLayout(store().layout === 'print' ? 'assembly' : 'print');
    const moves = rnd.next() < 0.38 && store().past.length + store().future.length > 0;
    const [name, run, prepare] = rnd.pick(OPS);
    if (!moves) prepare?.(rnd);
    const here = photo();
    points[at()] = here;
    if (moves) {
      const entry = [...store().toastHistory].reverse().find((e) => undoOf(e));
      const move = rnd.pick(['deshacer', 'deshacer', 'rehacer', 'saltar', 'aviso'] as const);
      const goal = move === 'saltar' ? rnd.int(points.length) : move === 'rehacer' ? Math.min(at() + 1, points.length - 1) : Math.max(at() - 1, 0);
      const from = at();
      const what = `${n + 1} ${move} ${from}→${goal}`;
      const expectMove = goal !== from;
      if (move === 'deshacer') store().undo();
      else if (move === 'rehacer') store().redo();
      else if (move === 'saltar') store().jumpToHistory(goal);
      else if (entry) store().runToastAction(entry.id, undoOf(entry) as never);
      else store().undo();
      ops.push(what);
      if (at() !== goal) wrong.push(`${what}: quedó en ${at()}`);
      if (expectMove && at() !== from) check(what, from);
      checkOffers(what);
      continue;
    }
    const before = store();
    const seen = new Set(before.toastHistory.map((e) => e.id));
    const what = `${n + 1} ${name}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<'tarde'>((resolve) => (timer = setTimeout(() => resolve('tarde'), OP_TIMEOUT_MS)));
    const ended = await Promise.race([Promise.resolve(run(rnd)).then(() => 'bien' as const), late]);
    clearTimeout(timer);
    if (ended === 'tarde') {
      wrong.push(`${what}: no terminó`);
      break;
    }
    // Si la operación registró pasos, el futuro quedó vacío y su paso va detrás del punto donde estaba.
    const from = points.indexOf(here);
    const steps = store().past === before.past ? 0 : at() - from;
    ops.push(`${what} (${steps})`);
    if (steps > 0) counts[name] = (counts[name] ?? 0) + 1;
    if (steps > 1) wrong.push(`${what}: registró ${steps} pasos`);
    const fresh = store().toastHistory.filter((e) => !seen.has(e.id));
    for (const e of fresh) toastOwner.set(e.id, n);
    const now = photo();
    if (steps === 0) {
      const diff = sceneDiff(here, now, ['selección', 'vista']);
      if (diff.length) wrong.push(`${what}: cambió ${diff.join(', ')} sin registrar un paso`);
    } else {
      points = [...points.slice(0, from + 1), ...Array.from({ length: steps - 1 }, () => null), now];
      owners = [...owners.slice(0, from), ...Array.from({ length: steps }, () => n)];
      onlyColors = store().past.map(isPaintDeltaStep);
      if (ANNOUNCED.has(name) && fresh.some((e) => e.kind !== 'error') && !fresh.some((e) => undoOf(e))) wrong.push(`${what}: ningún aviso ofrece «Deshacer»`);
    }
    checkOffers(what);
  }
  return { ops, wrong };
}

afterAll(() => {
  if (REPORT) node.getBuiltinModule('node:fs').writeFileSync(REPORT, JSON.stringify({ counts, report }, null, 1));
});

describe('secuencias con semilla de operar, deshacer, rehacer y saltar', () => {
  for (let first = 0; first < SEQUENCES; first += BLOCK) {
    it(`semillas ${FIRST_SEED + first} a ${FIRST_SEED + first + BLOCK - 1}`, async () => {
      const wrong: string[] = [];
      for (let seed = FIRST_SEED + first; seed < FIRST_SEED + first + BLOCK; seed++) {
        const done = await sequence(seed);
        report.push({ seed, ...done });
        wrong.push(...done.wrong.map((x) => `semilla ${seed}, ${x}`));
      }
      expect(wrong).toEqual([]);
    }, 120_000);
  }

  it('todas las operaciones llegaron a registrar un paso', () => {
    expect(OPS.map(([name]) => name).filter((name) => !counts[name])).toEqual([]);
  });
});
