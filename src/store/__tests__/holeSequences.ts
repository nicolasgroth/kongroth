/**
 * @file src/store/__tests__/holeSequences.ts
 * @description Secuencias al azar (con semilla fija) de operaciones sobre piezas con huecos sueltos, para comparar dos
 * versiones de Kurra. Devuelve, tras cada paso, qué se ve en armado y, si ahí se volviera a imprimir, qué perfora cada hueco, el
 * volumen de cada pieza y si el hueco sigue en el lugar que tenía en SU pieza. De quién es cada hueco lo lleva esta sonda por su
 * cuenta, sin mirar lo que anota la app. No usa nada que no exista en versiones anteriores: corre igual en todas.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import { booleanOperation } from '../../core/operations';
import { createKeyedNaming } from '../../core/scene/resultNames';
import { APP_BUILD_POLICY } from '../../core/scene/sceneObjects';
import { subtractContact } from '../../core/scene/subtractContact';
import { decodeProject, encodeProjectImage } from '../../project/projectCodec';
import type { SceneObject, Vec3 } from '../../types/kura';
import { captureProject } from '../projectDocument';
import { useKuraStore } from '../useKuraStore';
import { reopenLosses, type ReopenLoss } from './holeReopen';
import { byId, resetStore, store } from './storeTestUtils';

/** `base`: operaciones sueltas; `stacks`: además apila copias; `print`: solo en imprimir, sin pasar por armado; `drags`: además arrastra cuadro a cuadro;
 * `groups`: además agrupa huecos con piezas que no son la suya y las junta; `far`: con dos placas, deja huecos lejos de su pieza. */
export type SequenceMode = 'base' | 'stacks' | 'print' | 'drags' | 'groups' | 'far';

/** Un objeto tal como se ve: rol y pose (posición, giro, escala). */
export type Seen = [role: string, ...pose: number[]];

/** Qué objeto es cada uno de los que se ven: su número (piezas y huecos se cuentan aparte, en el orden en que aparecen, y no
 * lo pierden al reordenarse la lista; la pieza que reemplaza a otra, como al restar, toma el suyo) y, si es un hueco, los números de las piezas de las que puede ser. */
export type Who = [number: number, ...own: number[]];

/** Un hueco al imprimir. Las piezas se nombran por su lugar en la escena. */
export interface HoleResult {
  hole: number;
  /** Piezas de las que puede ser (más de una solo si perforó varias a la vez al quedar sin la suya). */
  own: number[];
  assembly: number[];
  print: number[];
  /** En imprimir está en el mismo lugar de una de sus piezas que en armado. */
  kept: boolean;
}

/** `own`: lo que le quitan en armado solo sus propios huecos. */
export interface PieceResult { piece: number; full: number; own: number; assembly: number; print: number }

/** Lo que sale al imprimir la escena de un momento de la secuencia. */
export interface Printed { holes: HoleResult[]; pieces: PieceResult[] }

export interface SequenceResult extends Printed {
  seed: number;
  steps: string[];
  /** Lo que se ve tras cada paso (en el modo en que se trabajó). */
  seen: Seen[][];
  /** Quién es cada objeto de `seen`. */
  who: Who[][];
  /** Se guarda y se abre con las mismas poses. */
  saved: boolean;
  /** Lo impreso si se parara tras cada paso; `holes` y `pieces` son lo del final. No se mide si solo se trabaja en imprimir. */
  printed: Printed[];
  /** Solo si se pide: lo que cambia por guardar y abrir la escena final. */
  reopened?: ReopenLoss[];
}

const matrixOf = (o: SceneObject) => new THREE.Matrix4().compose(
  new THREE.Vector3(...o.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rotation)), new THREE.Vector3(...o.scale));
const placeOn = (piece: SceneObject, hole: SceneObject) => matrixOf(piece).invert().multiply(matrixOf(hole)).elements;
const near = (a: readonly number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]) < 2e-3);
const pieces = () => store().objects.filter((o) => o.role === 'solid');
const holes = () => store().objects.filter((o) => o.role === 'negative');
const cutBy = (hole: SceneObject) => pieces().filter((p) => subtractContact(p, hole) === 'cuts').map((p) => p.id);
const round = (v: number, k = 1e4) => Math.round(v * k) / k + 0;
const seenNow = (): Seen[] => store().objects.map((o) => [o.role, ...[...o.position, ...o.rotation, ...o.scale].map((v) => round(v))]);
const poses = (objects: readonly SceneObject[]) => JSON.stringify(objects.map((o) => [o.id, o.position, o.rotation, o.restPose]));

function volumeOf({ mesh: { positions: p, indices: x }, scale }: SceneObject): number {
  let v = 0;
  for (let i = 0; i < x.length; i += 3) {
    const [a, b, c] = [x[i] * 3, x[i + 1] * 3, x[i + 2] * 3];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs((v / 6) * scale[0] * scale[1] * scale[2]);
}

let temporary = 0;
const operation = () => ({ policy: APP_BUILD_POLICY, naming: createKeyedNaming((key) => key, { color: String, structure: () => '', shortMm: String }), newId: () => `tmp${++temporary}` });

/** Volumen de una pieza al restarle los huecos de `from` que la perforan donde están ahora. */
export async function cutVolume(piece: SceneObject, from = holes()): Promise<number> {
  const tools = from.filter((h) => subtractContact(piece, h) === 'cuts');
  if (tools.length === 0) return volumeOf(piece);
  const { result } = await booleanOperation(operation(), { target: piece, tools, op: 'subtract', keepTools: true, name: 'x' });
  return volumeOf(result ?? piece);
}

/** Azar repetible (Lehmer). */
function randomFrom(start: number) {
  let seed = start;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  next();
  return {
    chance: (p: number) => next() < p,
    between: (a: number, b: number) => Math.round((a + next() * (b - a)) * 10) / 10,
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
  };
}

type Random = ReturnType<typeof randomFrom>;
type Command = Parameters<ReturnType<typeof store>['executeCommand']>[0]['command'];
const run = (command: Command, params: Record<string, unknown>) => store().executeCommand({ id: 's', command, params });
const room = (most: number) => store().objects.length < most;

function shift(ids: readonly string[], d: Vec3, turn = 0) {
  const delta = new THREE.Matrix4().makeTranslation(...d).multiply(new THREE.Matrix4().makeRotationY(turn));
  store().setObjectTransforms(new Map(ids.map((id) => {
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    delta.clone().multiply(matrixOf(byId(id)!)).decompose(p, q, new THREE.Vector3());
    const e = new THREE.Euler().setFromQuaternion(q);
    return [byId(id)!, { position: p.toArray() as Vec3, rotation: [e.x, e.y, e.z] as Vec3 }];
  })));
}

/** De quién es cada hueco, llevado aparte de la app. */
class Owners {
  private now = new Map<string, string[]>();
  private readonly known = new Map<string, Map<string, string[]>>();
  private ids = new Set<string>();

  of(hole: string): string[] {
    return (this.now.get(hole) ?? []).filter((p) => byId(p)?.role === 'solid');
  }

  /** Mira la escena tras un cambio. Al moverse por el historial vuelve lo que se sabía de esa misma escena. */
  note(restored = false): void {
    const key = JSON.stringify(store().objects.map((o) => [o.id, o.position.map((v) => round(v)), o.rotation.map((v) => round(v)), o.scale.map((v) => round(v))]));
    const before = restored ? this.known.get(key) : undefined;
    if (before) this.now = new Map(before);
    else {
      const fresh = pieces().filter((p) => !this.ids.has(p.id)).map((p) => p.id);
      for (const h of holes()) this.now.set(h.id, this.ownersOf(h, fresh));
    }
    this.known.set(key, new Map(this.now));
    this.ids = new Set(store().objects.map((o) => o.id));
  }

  private ownersOf(hole: SceneObject, fresh: readonly string[]): string[] {
    const cuts = cutBy(hole);
    const mine = this.of(hole.id);
    const stays = mine.filter((p) => cuts.includes(p));
    // Podía ser de cualquiera de varias y una se reemplazó: puede ser también de la que quedó en su lugar.
    const gone = (this.now.get(hole.id)?.length ?? 0) > mine.length;
    if (gone && stays.length > 0 && fresh.length === 1 && cuts.includes(fresh[0])) return [...stays, ...fresh];
    if (stays.length > 0) return stays;
    // Copia nueva o pieza reemplazada: la que nació en el mismo paso. Un hueco que ya no tenía pieza no gana una por eso.
    const waiting = !this.ids.has(hole.id) || (this.now.get(hole.id)?.length ?? 0) > 0;
    if (waiting && mine.length === 0 && fresh.length === 1 && (cuts.length === 0 || cuts.includes(fresh[0]))) return [...fresh];
    // Rozar la suya no alcanza a decir que la dejó.
    const grazes = mine.filter((p) => subtractContact(byId(p)!, hole) === 'maybe');
    if (cuts.length > 0) return [...grazes, ...cuts];
    return mine;
  }
}

/** Pasa a imprimir y mide lo que sale. Deja la escena en imprimir. */
async function printNow(owners: Owners, mode: SequenceMode): Promise<Printed> {
  const at = new Map(store().objects.map((o, i) => [o.id, i]));
  const inAssembly = holes().map((h) => ({ id: h.id, cuts: cutBy(h), own: owners.of(h.id).map((p) => ({ p, place: placeOn(byId(p)!, h) })) }));
  const volumes = new Map<string, [own: number, all: number]>();
  for (const p of pieces()) {
    const mine = holes().filter((h) => { const o = owners.of(h.id); return o.length === 1 && o[0] === p.id; });
    volumes.set(p.id, [await cutVolume(p, mine), await cutVolume(p)]);
  }
  if (mode !== 'print') store().setLayout('print');
  const results: PieceResult[] = [];
  for (const p of pieces()) {
    const [own, assembly] = volumes.get(p.id)!.map(Math.round);
    results.push({ piece: at.get(p.id)!, full: Math.round(volumeOf(p)), own, assembly, print: Math.round(await cutVolume(p)) });
  }
  return {
    pieces: results,
    holes: inAssembly.map(({ id, cuts, own }) => ({
      hole: at.get(id)!, own: own.map(({ p }) => at.get(p)!), assembly: cuts.map((p) => at.get(p)!),
      print: cutBy(byId(id)!).map((p) => at.get(p)!), kept: own.some(({ p, place }) => near(place, placeOn(byId(p)!, byId(id)!))),
    })),
  };
}

/** Numera cada pieza y cada hueco la primera vez que aparece en la secuencia. */
function numbering(owners: Owners) {
  const numbers = new Map<string, number>();
  const count = { solid: 0, negative: 0 };
  let before: string[] = [];
  return (): Who[] => {
    const fresh = pieces().filter((p) => !numbers.has(p.id));
    const replaced = before.filter((id) => !byId(id)).map((id) => numbers.get(id)!);
    if (fresh.length === 1 && replaced.length > 0) numbers.set(fresh[0].id, Math.min(...replaced));
    for (const o of store().objects) if (!numbers.has(o.id)) numbers.set(o.id, count[o.role === 'solid' ? 'solid' : 'negative']++);
    before = pieces().map((p) => p.id);
    return store().objects.map((o) => [numbers.get(o.id)!, ...(o.role === 'solid' ? [] : owners.of(o.id).map((p) => numbers.get(p)!))]);
  };
}

type Step = (r: Random, piece: string, mine: string[], note: () => void) => unknown;

const BASE: Record<string, Step> = {
  juntos: (r, piece, mine) => shift([piece, ...mine], [r.between(-90, 90), r.between(0, 20), r.between(-90, 90)], r.chance(0.3) ? r.between(-1, 1) : 0),
  pieza: (r, piece) => shift([piece], [r.between(-12, 12), 0, r.between(-60, 60)]),
  hueco: (r) => holes().length && shift([r.pick(holes()).id], [r.between(-12, 12), 0, r.between(-60, 60)]),
  agrupar: (_r, piece, mine) => store().groupObjects([piece, ...mine]),
  'agrupar con otra': (r, piece, mine) => store().groupObjects([piece, ...mine, r.pick(pieces()).id]),
  desagrupar: () => { const group = store().objects.find((o) => o.groupRef)?.groupRef; if (group) store().ungroupObjects(group); },
  'sacar del grupo': (r) => { const inside = store().objects.filter((o) => o.groupRef); if (inside.length) store().moveSceneNode(`o:${r.pick(inside).id}`, null); },
  restar: (_r, piece, mine) => mine.length && run('boolean_operation', { targetId: piece, toolIds: [mine[0]], op: 'subtract' }),
  combinar: (r, piece) => pieces().length > 1 && run('combine_objects', { ids: [piece, r.pick(pieces().filter((p) => p.id !== piece)).id] }),
  patrón: (r, piece, mine) => room(14) && run('pattern_linear', { ids: [piece, ...mine], count: 2, axis: r.pick(['x', 'z']), distanceMm: 65 }),
  duplicar: (_r, piece, mine) => room(14) && store().duplicateObjects([piece, ...mine]),
  espejo: (r, piece, mine) => room(14) && run('mirror_object', { ids: [piece, ...mine], plane: 'yz', at: 'bed', offsetMm: 60, keepOriginal: r.chance(0.5) }),
  'borrar la pieza': (_r, piece) => pieces().length > 1 && store().deleteObjects([piece]),
  deshacer: () => store().undo(),
  rehacer: () => store().redo(),
  'ir a imprimir y volver': () => { store().setLayout('print'); store().setLayout('assembly'); },
  escalar: (r, piece, mine) => {
    const k = r.between(0.7, 1.3);
    store().setObjectTransforms(new Map([piece, ...mine].map((id) => [byId(id)!, { scale: byId(id)!.scale.map((v) => v * k) as Vec3 }])));
  },
};

/** Apilar: cada copia queda encima de otra pieza y su hueco cruza las dos. */
const STACKS: Record<string, Step> = {
  apilar: (r, piece, mine) => {
    const others = pieces().filter((p) => p.id !== piece);
    if (others.length === 0) return;
    const [to, from] = [r.pick(others).position, byId(piece)!.position];
    shift([piece, ...mine], [to[0] - from[0], to[1] + 24 - from[1], to[2] - from[2]]);
  },
  'patrón y apilar': async (r, piece, mine, note) => {
    if (!room(10)) return;
    const had = new Set(store().objects.map((o) => o.id));
    await run('pattern_linear', { ids: [piece, ...mine], count: 2, axis: 'x', distanceMm: 65 });
    note();
    // Por id: agrupar reordena la lista.
    const added = store().objects.filter((o) => !had.has(o.id)).map((o) => o.id);
    if (added.length > 0) shift(added, [-65, 24, 0]);
  },
  'borrar pieza y huecos': (_r, piece, mine) => pieces().length > 1 && store().deleteObjects([piece, ...mine]),
};

/** Un arrastre como el del manipulador: cada cuadro escribe la pose completa de lo que lleva, uno por uno, desde el inicio. */
function drag(r: Random, ids: readonly string[], back: boolean) {
  const from = ids.map((id) => byId(id)!);
  const frames = Array.from({ length: 3 }, (): [Vec3, number] => [[r.between(-60, 60), 0, r.between(-60, 60)], r.chance(0.3) ? r.between(-1, 1) : 0]);
  // De vuelta justo donde empezó, para soltar ahí o para seguir de largo.
  frames.splice(back ? frames.length : 1, 0, [[0, 0, 0], 0]);
  for (const [d, turn] of frames) {
    for (const o of from) {
      store().setObjectTransform(o.id, { position: o.position.map((v, i) => v + d[i]) as Vec3, rotation: [o.rotation[0], o.rotation[1] + turn, o.rotation[2]] });
    }
  }
  store().commitTransformSnapshot();
}

const DRAGS: Record<string, Step> = {
  'arrastrar la pieza': (r, piece) => drag(r, [piece], false),
  'arrastrar la pieza y volver': (r, piece) => drag(r, [piece], true),
  'arrastrar el hueco y volver': (r) => holes().length && drag(r, [r.pick(holes()).id], true),
};

/** Un hueco agrupado con una pieza que no es la suya, y las dos piezas que se juntan. */
const mixed = (r: Random, piece: string, mine: readonly string[]) => {
  const others = pieces().filter((p) => p.id !== piece);
  if (others.length > 0 && mine.length > 0) store().groupObjects([mine[0], r.pick(others).id]);
};
const GROUPS: Record<string, Step> = {
  'agrupar el hueco con otra': (r, piece, mine) => mixed(r, piece, mine),
  'agruparlo en imprimir': (r, piece, mine) => { store().setLayout('print'); mixed(r, piece, mine); store().setLayout('assembly'); },
  'juntar otra': (r, piece) => {
    const others = pieces().filter((p) => p.id !== piece);
    if (others.length === 0) return;
    const [other, to] = [r.pick(others), byId(piece)!.position];
    shift([other.id], [to[0] - other.position[0], to[1] + 24 - other.position[1], to[2] - other.position[2]]);
  },
};

/** Huecos que quedan lejos de su pieza, o donde está otra, con las piezas repartidas en dos placas. */
const FAR: Record<string, Step> = {
  'alejar el hueco': (r) => holes().length && shift([r.pick(holes()).id], [r.between(-200, 200), 0, r.between(-200, 200)]),
  'hueco hacia otra pieza': (r) => {
    if (holes().length === 0) return;
    const [hole, to] = [r.pick(holes()), r.pick(pieces()).position];
    shift([hole.id], [to[0] + r.between(-30, 30) - hole.position[0], 0, to[2] + r.between(-30, 30) - hole.position[2]]);
  },
  'alejarlo en imprimir': (r) => {
    store().setLayout('print');
    if (holes().length > 0) shift([r.pick(holes()).id], [r.between(-200, 200), 0, r.between(-200, 200)]);
    store().setLayout('assembly');
  },
  'a otra placa': async (r, piece, mine) => { await store().moveToPlate(r.pick(['A', 'B']), r.chance(0.5) ? [piece] : [piece, ...mine]); },
};

const HISTORY = new Set(['deshacer', 'rehacer']);
const { 'ir a imprimir y volver': _visit, ...PRINT } = BASE;
const OPERATIONS: Record<SequenceMode, Record<string, Step>> = { base: BASE, stacks: { ...BASE, ...STACKS }, drags: { ...BASE, ...DRAGS }, groups: { ...BASE, ...GROUPS }, far: { ...BASE, ...FAR }, print: { ...PRINT, ...STACKS } };

/** Corre las secuencias `from`..`to` (cinco pasos sobre dos cajas con su hueco) y mide cada una. */
export async function runSequences(from: number, to: number, mode: SequenceMode, { reopen = false } = {}): Promise<SequenceResult[]> {
  await resetStore();
  const make = (role: 'solid' | 'negative', width: number, height: number) =>
    store().createPrimitive('box', { width, height, depth: width }, { position: [0, 0, 0], role });
  // Sin lo que la app haya anotado al crearlos: cada escena parte como la de un archivo.
  const bare = (o: SceneObject | null) => Object.fromEntries(Object.entries(o!).filter(([key]) => key !== 'holeOf')) as unknown as SceneObject;
  const [solid, hole] = [bare(await make('solid', 40, 24)), bare(await make('negative', 8, 60))];
  const operations = OPERATIONS[mode];
  const out: SequenceResult[] = [];

  for (let seed = from; seed <= to; seed++) {
    const r = randomFrom(20000 + seed * 7919);
    const objects = [0, 1].flatMap((n): SceneObject[] => [
      { ...solid, id: `P${n}`, position: [n * 80, 0, 0], rotation: [0, r.pick([0, 0.4]), 0] },
      { ...hole, id: `H${n}`, position: [n * 80 + r.between(-10, 10), -10, r.between(-10, 10)] },
    ]);
    useKuraStore.setState({ objects, groups: [], plates: [], activePlateId: null, selectedIds: [], past: [], future: [], layout: 'print' });
    if (mode === 'far') useKuraStore.setState({ plates: [{ id: 'A', name: 'A', origin: [0, 0] }, { id: 'B', name: 'B', origin: [300, 0] }], activePlateId: 'A' });
    if (mode !== 'print') store().setLayout('assembly');

    const owners = new Owners();
    owners.note();
    const steps: string[] = [];
    const seen = [seenNow()];
    const whoNow = numbering(owners);
    const who = [whoNow()];
    const printed: Printed[] = [];
    for (let n = 0; n < 5; n++) {
      const piece = r.pick(pieces()).id;
      const mine = holes().filter((h) => cutBy(h).includes(piece)).map((h) => h.id);
      const own = n === 1 ? { stacks: STACKS, drags: DRAGS, groups: GROUPS, far: FAR, base: null, print: null }[mode] : n === 2 && mode === 'groups' ? GROUPS : n === 2 && mode === 'far' ? FAR : null;
      const step = n === 0 ? 'juntos' : r.pick(Object.keys(own ?? operations));
      await operations[step](r, piece, mine, () => owners.note());
      owners.note(HISTORY.has(step));
      steps.push(step);
      seen.push(seenNow());
      who.push(whoNow());
      if (mode === 'print') continue;
      // Se mira y se deja todo como estaba: la secuencia sigue en armado.
      const before = useKuraStore.getState();
      printed.push(await printNow(owners, mode));
      useKuraStore.setState(before, true);
    }

    const saved = poses(decodeProject(encodeProjectImage(captureProject(store()))).objects) === poses(store().objects);
    const reopened = reopen ? await reopenLosses() : undefined;
    out.push({ seed, steps, seen, who, saved, printed, ...(reopened ? { reopened } : {}), ...await printNow(owners, mode) });
  }
  return out;
}
