/**
 * @file src/store/__tests__/cancelSequences.store.test.ts
 * @description Secuencias con semilla fija de operar, cancelar en un punto al azar, deshacer y rehacer sobre Corte,
 * Exportar (interfaz y comando), los tres análisis y Abrir, con piezas giradas en los tres ejes, fuera del origen, con
 * escala no uniforme, agrupadas y en la segunda placa. Tras cada operación: si Cancelar se aceptó, la escena entera queda
 * como estaba y se dice una sola vez; si no, la operación entrega su resultado; nunca queda algo corriendo ni el cuadro
 * abierto, y deshacer y rehacer vuelven al mismo sitio. Sin reloj: el motor y el códec quedan pendientes hasta que la
 * secuencia los suelta. En la suite corren 50; `KURA_SECUENCIAS=300` corre más y `KURA_SECUENCIAS_INFORME=<ruta>` escribe
 * el detalle por semilla para comparar dos versiones.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../i18n';
import { decodeProject, encodeProject } from '../../project/projectCodec';
import { decodeProjectAsync, ProjectCodecCancelled } from '../../project/projectCodecClient';
import { saveFileSet } from '../../utils/platformBridge';
import { captureProject } from '../projectDocument';
import { setStoreEngineClient } from '../storeContext';
import { createHeldEngine, liveJobs, tick, until, type HeldJob } from './heldEngine';
import { addBox, resetStore, store } from './storeTestUtils';
import { useKuraStore } from '../useKuraStore';

vi.mock('../../project/projectCodecClient', async (actual) => ({
  ...(await actual<typeof import('../../project/projectCodecClient')>()),
  decodeProjectAsync: vi.fn(),
}));
vi.mock('../../utils/platformBridge', async (actual) => ({
  ...(await actual<typeof import('../../utils/platformBridge')>()),
  saveFileSet: vi.fn(async () => true),
}));

const STEPS = 4;
const FIRST_SEED = 1000;
/** Node sin sus tipos en el proyecto (como `realVolumeFile.perf.test.ts`). */
const node = (globalThis as unknown as {
  process: { env: Record<string, string | undefined>; getBuiltinModule: (id: 'node:fs') => { writeFileSync: (path: string, data: string) => void } };
}).process;
const SEQUENCES = Number(node.env.KURA_SECUENCIAS ?? 50);
const REPORT = node.env.KURA_SECUENCIAS_INFORME;
const CANCELLED = () => t('es', 'store.operationCancelled');
const TOO_LATE = () => t('es', 'progress.cancelAsk.tooLate');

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

let jobs: HeldJob[];
let decode: { deliver: () => void } | null;

/** Todo lo que «la escena como estaba» promete: piezas con sus mallas, selección, historial, grupos y placas. */
const scene = () => {
  const { objects, selectedIds, past, future, groups, plates, layout, projectName } = store();
  return { objects, selectedIds, past, future, groups, plates, layout, projectName };
};
const sameScene = (a: ReturnType<typeof scene>, b: ReturnType<typeof scene>) =>
  (Object.keys(a) as (keyof typeof a)[]).filter((k) => {
    const [x, y] = [a[k], b[k]];
    if (Array.isArray(x) && Array.isArray(y)) return x.length !== y.length || x.some((v, i) => v !== y[i]);
    return x !== y;
  });
const shape = () => JSON.stringify([
  store().objects.map((o) => [o.id, o.name, o.mesh.indices.length, o.mesh.positions.length, o.position, o.rotation, o.scale, o.groupRef ?? null]),
  store().groups, store().plates,
]);

async function buildScene(rnd: Random) {
  await resetStore('es');
  useKuraStore.setState({
    groups: [], plates: [], layout: 'print', activePlateId: null, projectName: 'anterior.kongroth', projectBusy: false, busyProgress: null, backgroundProgress: null,
    fitCheck: null, fitCheckRunning: null, orient: null, orientRunning: false, askBeforeParamsLoss: false,
  });
  const boxes = [];
  for (let i = 0; i < 3; i++) boxes.push(await addBox(10 + rnd.int(12), [rnd.range(-60, 60), 0, rnd.range(-60, 60)], { name: `Pieza ${i}` }));
  store().setObjectTransform(boxes[0].id, { rotation: [rnd.range(-3, 3), rnd.range(-3, 3), rnd.range(-3, 3)] });
  store().setObjectTransform(boxes[1].id, { scale: [rnd.range(0.5, 2), rnd.range(0.5, 2), rnd.range(0.5, 2)], rotation: [rnd.range(-3, 3), 0, rnd.range(-3, 3)] });
  // Suelta el arrastre: con uno pendiente la escena queda bloqueada y nada opera.
  store().commitTransformSnapshot();
  if (rnd.next() < 0.5) store().groupObjects([boxes[0].id, boxes[1].id]);
  if (rnd.next() < 0.5) {
    store().createPlate({ name: 'Uno' });
    store().createPlate({ name: 'Dos' });
    const second = store().plates.at(-1);
    if (second) store().moveToPlate(second.id, [boxes[2].id]);
  }
  useKuraStore.setState({ selectedIds: [rnd.pick(boxes).id], past: [], future: [], toasts: [] });
}

type Kind = 'cut' | 'exportUi' | 'exportCommand' | 'fitCheck' | 'orient' | 'fitToBed' | 'open';
const KINDS: Kind[] = ['cut', 'cut', 'exportUi', 'exportCommand', 'fitCheck', 'orient', 'fitToBed', 'open'];
const ANALYSES: Kind[] = ['fitCheck', 'orient', 'fitToBed'];

function launch(kind: Kind, rnd: Random): Promise<unknown> {
  const objects = store().objects;
  const target = rnd.pick(objects);
  switch (kind) {
    case 'cut':
      return store().planeCutObject(target.id, {
        axis: rnd.pick(['x', 'y', 'z']), offset: rnd.range(-2, 2), connectorType: rnd.pick(['none', 'dowel']), connectorSize: 2, connectorDepth: 2,
        connectorCount: 1, tolerance: 0.2, keepMode: 'both', keptHalfPlacement: 'inPlace',
      } as never).then((parts) => parts.length > 0);
    case 'exportUi': return store().exportModel({ format: rnd.pick(['stl', '3mf', 'obj']), scope: 'scene' });
    case 'exportCommand': return rnd.pick([() => store().exportSceneStl(), () => store().exportScene3mf(), () => store().exportSceneObj()])();
    case 'fitCheck': return store().checkFit({ ids: objects.map((o) => o.id) });
    case 'orient': return store().analyzeOrient(target.id);
    case 'fitToBed': return store().analyzeFitToBed([target.id]);
    case 'open': return store().openProject(async () => ({ name: 'nuevo.kongroth', bytes: Uint8Array.from([1]) }));
  }
}

/** Cancela en el punto pedido y dice si el cuadro lo ofrecía y si se aceptó. */
function pressCancel() {
  const shown = store().busyProgress ?? store().backgroundProgress;
  const offered = shown?.cancellable === true;
  return { shown: shown?.name ?? null, offered, accepted: store().cancelBusyOperation() };
}

const started = (kind: Kind, from: number) => (kind === 'open' ? decode !== null : jobs.length > from);
const release = async (kind: Kind, from: number) => {
  if (kind === 'open') decode?.deliver();
  else await jobs[from]?.finish();
};

/** Suelta las tareas desde `from` (exportar por placas pide varias, una tras otra) hasta que `run` termine, con tope de pasos. */
async function drain<T>(run: Promise<T>, from: number): Promise<T> {
  let done = false;
  const settle = () => void (done = true);
  run.then(settle, settle);
  for (let i = 0; i < 400 && !done; i++) {
    await Promise.all(liveJobs(jobs.slice(from)).map((j) => j.finish()));
    decode?.deliver();
    await tick();
  }
  if (!done) throw new Error('La operación no terminó');
  return run;
}

/** Cuántas operaciones terminaron y cuántas se cancelaron, por tipo: una secuencia que no opera no prueba nada. */
const outcomes: Record<string, number> = {};

/** Una operación con su cancelación al azar; devuelve lo que salió mal (vacío si nada). */
async function step(rnd: Random): Promise<string[]> {
  const wrong: string[] = [];
  const kind = rnd.pick(KINDS);
  const when = rnd.pick(['nunca', 'al empezar', 'a la mitad', 'al llegar el resultado', 'al final'] as const);
  const fail = (what: string) => wrong.push(`${kind}, cancelar ${when}: ${what}`);
  useKuraStore.setState({ toasts: [] });
  // Los avisos se anotan al salir: uno posterior puede retirar de pantalla al anterior.
  const said = new Map<string, string>();
  const unwatch = useKuraStore.subscribe((s) => s.toasts.forEach((x) => said.set(x.id, x.text)));
  decode = null;
  const from = jobs.length;
  const before = scene();
  const shapeBefore = shape();

  const run = launch(kind, rnd);
  let pressed: ReturnType<typeof pressCancel> | null = null;
  if (when === 'al empezar') pressed = pressCancel();
  if (!pressed?.accepted) {
    await until(() => started(kind, from) || !(store().busyProgress ?? store().backgroundProgress ?? store().busyOperation), `${kind} empieza`);
    // Con la operación a la mitad parte otra: un comando de exportar, o un análisis sobre otro análisis.
    let second: { kind: Kind; at: number; run: Promise<unknown> } | null = null;
    if (kind !== 'open' && kind !== 'cut' && rnd.next() < 0.5) {
      const other: Kind = ANALYSES.includes(kind) ? rnd.pick(ANALYSES) : 'exportCommand';
      const at = jobs.length;
      second = { kind: other, at, run: launch(other, rnd) };
      await until(() => jobs.length > at, `${other} empieza encima`);
      if (ANALYSES.includes(kind) && jobs[from].cancelled === null) fail(`${other} dejó corriendo el análisis anterior`);
    }
    if (when === 'a la mitad') pressed = pressCancel();
    if (second?.kind === 'exportCommand') {
      const commandJob = jobs[second.at];
      if (commandJob.cancelled) fail('cortó la exportación por comando');
      const shown = store().backgroundProgress;
      if ((await drain(second.run, second.at)) !== true) fail('la exportación por comando no terminó bien');
      if (store().backgroundProgress !== shown) fail('la exportación por comando cambió el cuadro');
    }
    await release(kind, from);
    if (second && second.kind !== 'exportCommand') await release(second.kind, second.at);
    if (when === 'al llegar el resultado' || when === 'al final') {
      const wait = when === 'al final' ? 3 + rnd.int(6) : rnd.int(3);
      for (let i = 0; i < wait; i++) await Promise.resolve();
      pressed = pressCancel();
    }
    if (second) await drain(second.run, second.at);
  }
  const value = await drain(run, from);
  await tick();
  await tick();

  unwatch();
  const texts = [...said.values()];
  const changed = sameScene(before, scene());
  const ending = pressed?.accepted ? 'cancelada' : value ? 'terminada' : 'sin resultado';
  outcomes[`${kind} ${ending}`] = (outcomes[`${kind} ${ending}`] ?? 0) + 1;
  if (pressed?.offered && !pressed.accepted) fail('el cuadro ofrecía Cancelar y el clic no se aceptó');
  if (texts.includes(TOO_LATE())) fail('el clic se aceptó y la operación terminó igual');
  if (pressed?.accepted) {
    if (changed.length) fail(`cancelada, pero cambió ${changed.join(', ')}`);
    const times = texts.filter((x) => x === CANCELLED()).length;
    if (times < 1 || times > 2) fail(`«Operación cancelada» salió ${times} veces`);
  } else if (kind === 'cut' || kind === 'open') {
    if (value === true && !changed.length) fail('terminó sin cambiar la escena');
    if (value !== true && changed.length) fail(`no terminó y cambió ${changed.join(', ')}`);
  } else if (changed.length) fail(`cambió ${changed.join(', ')}`);
  if (store().busyOperation || store().busyProgress || store().backgroundProgress || store().projectBusy) fail('quedó el cuadro o el bloqueo');
  if (liveJobs(jobs).length) fail('quedó una tarea corriendo');

  if (kind === 'cut' && changed.length) {
    const after = shape();
    store().undo();
    if (shape() !== shapeBefore) fail('deshacer no volvió a la escena anterior');
    store().redo();
    if (shape() !== after) fail('rehacer no volvió al corte');
    if (rnd.next() < 0.5) store().undo();
  }
  liveJobs(jobs).forEach((j) => j.reject(new Error('limpieza')));
  await tick();
  return wrong;
}

const report: { seed: number; wrong: string[] }[] = [];

beforeEach(() => {
  jobs = [];
  vi.mocked(decodeProjectAsync).mockImplementation((_bytes, signal) => new Promise((resolve, reject) => {
    const copy = decodeProject(encodeProject({ ...captureProject(store()), selectedIds: [] }));
    decode = { deliver: () => resolve(copy) };
    signal?.addEventListener('abort', () => reject(new ProjectCodecCancelled()));
  }));
});
afterEach(() => setStoreEngineClient(null));
afterAll(() => {
  if (REPORT) node.getBuiltinModule('node:fs').writeFileSync(REPORT, JSON.stringify({ outcomes, report }, null, 1));
});

describe('secuencias con semilla de operar, cancelar, deshacer y rehacer', () => {
  const BLOCK = 25;
  for (let first = 0; first < SEQUENCES; first += BLOCK) {
    it(`semillas ${FIRST_SEED + first} a ${FIRST_SEED + first + BLOCK - 1}`, async () => {
      const wrong: string[] = [];
      for (let i = first; i < first + BLOCK; i++) {
        const seed = FIRST_SEED + i;
        const rnd = random(seed);
        setStoreEngineClient(null);
        await buildScene(rnd);
        setStoreEngineClient(createHeldEngine(jobs));
        const own: string[] = [];
        for (let s = 0; s < STEPS; s++) own.push(...(await step(rnd)).map((x) => `paso ${s + 1}: ${x}`));
        report.push({ seed, wrong: own });
        wrong.push(...own.map((x) => `semilla ${seed}, ${x}`));
      }
      expect(wrong).toEqual([]);
    }, 60_000);
  }

  it('ninguna familia quedó sin operar ni sin cancelar', () => {
    for (const kind of ['cut', 'exportUi', 'fitCheck', 'orient', 'fitToBed', 'open']) {
      expect(outcomes[`${kind} terminada`] ?? 0, `${kind} terminada`).toBeGreaterThan(0);
      expect(outcomes[`${kind} cancelada`] ?? 0, `${kind} cancelada`).toBeGreaterThan(0);
    }
  });
});
