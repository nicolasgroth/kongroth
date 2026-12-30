/**
 * @file src/store/__tests__/holeSequenceSteps.ts
 * @description Las operaciones que recorren las secuencias al azar de `holeSequences.ts`, por modo. Cada paso recibe el azar de
 * su semilla, una pieza y los huecos que la perforan. No usan nada que no exista en versiones anteriores.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import { subtractContact } from '../../core/scene/subtractContact';
import { DEFAULT_PRINTER_PROFILES, type SceneObject, type Vec3 } from '../../types/kura';
import { byId, store } from './storeTestUtils';

/** `base`: operaciones sueltas; `stacks`: además apila copias; `print`: solo en imprimir, sin pasar por armado; `drags`: además arrastra cuadro a cuadro;
 * `groups`: además agrupa huecos con piezas que no son la suya y las junta; `far`: con dos placas, deja huecos lejos de su pieza;
 * `edits`: además divide, corta, cambia placas, cama e impresora y todo lo demás que mueve, rehace o convierte piezas y huecos. */
export type SequenceMode = 'base' | 'stacks' | 'print' | 'drags' | 'groups' | 'far' | 'edits';

export const matrixOf = (o: SceneObject) => new THREE.Matrix4().compose(
  new THREE.Vector3(...o.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rotation)), new THREE.Vector3(...o.scale));
export const pieces = () => store().objects.filter((o) => o.role === 'solid');
export const holes = () => store().objects.filter((o) => o.role === 'negative');
export const cutBy = (hole: SceneObject) => pieces().filter((p) => subtractContact(p, hole) === 'cuts').map((p) => p.id);

/** Azar repetible (Lehmer). */
export function randomFrom(start: number) {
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

/** Lo que un paso le avisa a la sonda para que sepa de quién es cada hueco. */
export interface Probe {
  /** Mira la escena como está. */
  note: () => void;
  /** La escena acaba de pasar a imprimir. */
  view: () => void;
  /** Lo hecho se hizo en imprimir, donde está ahora: volver a armado no cambia de quién es cada hueco. */
  inPrint: () => void;
  /** `to` ocupa el lugar de `from`, que pasó a ser la copia. */
  replaced: (from: string, to: string) => void;
  /** Lo que nace en este paso es copia de ese hueco. */
  copied: (hole: string) => void;
}
type Step = (r: Random, piece: string, mine: string[], probe: Probe) => unknown;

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
  'patrón y apilar': async (r, piece, mine, { note }) => {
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
  'alejarlo en imprimir': (r, _piece, _mine, { view, inPrint }) => {
    store().setLayout('print');
    view();
    if (holes().length > 0) shift([r.pick(holes()).id], [r.between(-200, 200), 0, r.between(-200, 200)]);
    inPrint();
    store().setLayout('assembly');
  },
  'a otra placa': async (r, piece, mine) => { await store().moveToPlate(r.pick(['A', 'B']), r.chance(0.5) ? [piece] : [piece, ...mine]); },
};

/** Cada operación donde está la escena o, a veces, en imprimir: ahí se decide de quién es cada hueco, y se vuelve a armado. */
const anywhere = (steps: Record<string, Step>): Record<string, Step> => Object.fromEntries(Object.entries(steps).map(([name, act]) => [name, async (r, piece, mine, probe) => {
  if (!r.chance(0.3)) { await act(r, piece, mine, probe); return; }
  store().setLayout('print');
  probe.view();
  await act(r, piece, mine, probe);
  probe.inPrint();
  store().setLayout('assembly');
}]));
const bedOf = (size: number) => ({ name: 'x', widthMm: size, depthMm: size, heightMm: 200 });
const onPlate = (r: Random, act: (id: string) => unknown) => { const { plates } = store(); return plates.length > 0 && act(r.pick(plates).id); };

/** Dividir y cortar: las partes nacen con su propia forma de pasar de armado a imprimir. */
const DIVIDE: Record<string, Step> = anywhere({
  dividir: (r, piece) => room(10) && store().splitObjectForBed(piece, { bed: { widthMm: 35, depthMm: r.pick([35, 100]), heightMm: 100 }, plan: {}, execute: {}, dryRun: false }),
  cortar: (r, piece) => room(10) && store().planeCutObject(piece, { axis: r.pick(['x', 'z']), offset: r.between(-8, 8), connectorType: 'none', connectorSize: 4, connectorDepth: 4, tolerance: 0.2, connectorCount: 1, keepMode: 'both' }),
  'separar cuerpos': (r, piece) => store().separateBodies(piece),
  'hueco nuevo en una pieza': (r, piece) => {
    if (!room(14)) return;
    const [x, y, z] = byId(piece)!.position;
    return store().createPrimitive('box', { width: 6, height: 60, depth: 6 }, { position: [x + r.between(-6, 6), y - 10, z + r.between(-6, 6)], role: 'negative' });
  },
  'ordenar lo dividido': (r, piece) => store().arrangeSplitGroup(piece, r.pick(['print', 'assembly'])),
});

/** Lo que cambia las placas o la cama. */
const PLATES: Record<string, Step> = anywhere({
  'crear placa': (r) => store().plates.length < 5 && store().createPlate(r.chance(0.5) ? {} : { bed: bedOf(150) }),
  'borrar placa': (r) => onPlate(r, (id) => store().deletePlate(id, r.chance(0.3) ? null : undefined)),
  'quitar placa con sus piezas': (r) => onPlate(r, (id) => store().removePlate(id)),
  'cama de una placa': (r) => onPlate(r, (id) => store().setPlateBed(id, r.chance(0.3) ? null : bedOf(r.pick([150, 320])))),
  'a una placa': (r, piece, mine) => onPlate(r, (id) => store().moveToPlate(r.chance(0.2) ? null : id, r.chance(0.5) ? [piece] : [piece, ...mine])),
  'asignar a una placa': (r, piece) => onPlate(r, (id) => store().assignToPlate(id, [piece])),
  'una placa por pieza': (r) => pieces().length <= 6 && store().spreadOnePlatePerObject(pieces().map((p) => p.id), { keepPartsTogether: r.chance(0.5) }),
  repartir: (r) => store().arrangeOnPlatesApply({}, { quiet: true }),
  'grupos en placas': () => store().convertGroupsToPlates(store().groups.map((g) => g.id)),
  'otra impresora': (r) => store().setPrinterProfile(r.pick(DEFAULT_PRINTER_PROFILES).id),
});

/** Lo demás que cambia el lugar, la forma, el rol o la existencia de una pieza o un hueco. */
const OTHERS: Record<string, Step> = anywhere({
  'cambiar de rol': (r) => {
    const o = r.pick(store().objects);
    const toHole = o.role === 'solid';
    if (!toHole || pieces().length > 1) store().setObjectsRole([o.id], toHole ? 'negative' : 'solid');
  },
  ahuecar: (r, piece) => run('hollow_object', { id: piece, wallThickness: 3 }),
  'espejo sin conservar': (r, piece) => store().mirrorObject(piece, r.pick(['x', 'z'])),
  alinear: (r, piece) => pieces().length > 1 && run('align_objects', { ids: [piece, r.pick(store().objects.filter((o) => o.id !== piece)).id], mode: r.pick(['minX', 'centerX', 'centerZ']) }),
  centrar: (r, piece, mine) => store().centerSelectionOnBed(r.chance(0.5) ? [piece] : [piece, ...mine]),
  'apoyar en la cama': (r) => store().dropObjectsToBed([r.pick(store().objects).id]),
  'quitar el giro': (r, piece) => store().resetObjectsRotation([piece]),
  orientar: (r, piece) => { const a = r.pick([Math.PI / 4, Math.PI / 2]) / 2; return store().applyOrientQuaternion(piece, [Math.sin(a), 0, 0, Math.cos(a)], r.chance(0.5)); },
  reescalar: (r, piece, mine) => store().rescaleObjects(r.chance(0.5) ? [piece] : [piece, ...mine], r.pick([0.8, 1.25])),
  'cambiar medidas': (r) => {
    const o = r.pick(store().objects);
    const width = r.between(10, 50);
    return store().updatePrimitiveParams(o.id, { kind: 'primitive', params: { width, height: 30, depth: width } });
  },
  'restar todos': (r) => store().applyHolesOnSolids(),
  'borrar un hueco': (r) => holes().length > 1 && store().deleteObjects([r.pick(holes()).id]),
  'duplicar un hueco': (r, _piece, _mine, { copied }) => {
    if (!room(14) || holes().length === 0) return;
    const { id } = r.pick(holes());
    copied(id);
    store().duplicateObjects([id]);
  },
  'duplicar solo la pieza': (r, piece) => room(14) && store().duplicateObjects([piece]),
  'mover como bloque': (r, piece, mine) => {
    store().setSelection([piece, ...mine]);
    store().transformSelectionRigid({ translate: [r.between(-60, 60), 0, r.between(-60, 60)] });
    store().commitTransformSnapshot();
  },
  'copiar arrastrando': (r, piece, _mine, { replaced }) => {
    if (!room(14)) return;
    const had = new Set(store().objects.map((o) => o.id));
    const [copy, [x, y, z]] = [store().altCloneForDrag(piece), byId(piece)!.position];
    // La que se arrastra es la copia; una nueva queda en el lugar de la pieza.
    replaced(piece, store().objects.find((o) => !had.has(o.id))!.id);
    if (copy) store().setObjectTransform(copy.id, { position: [x + r.between(-60, 60), y, z + r.between(45, 90)] });
    store().commitTransformSnapshot();
  },
});

export const HISTORY = new Set(['deshacer', 'rehacer']);
const { 'ir a imprimir y volver': _visit, ...PRINT } = BASE;
export const OPERATIONS: Record<SequenceMode, Record<string, Step>> = { base: BASE, stacks: { ...BASE, ...STACKS }, drags: { ...BASE, ...DRAGS }, groups: { ...BASE, ...GROUPS }, far: { ...BASE, ...FAR }, edits: { ...BASE, ...FAR, ...DIVIDE, ...PLATES, ...OTHERS }, print: { ...PRINT, ...STACKS } };

/** Las del segundo y el tercer paso, para que cada modo pase seguro por lo suyo; el resto se elige entre todas. */
export const FORCED: Record<SequenceMode, readonly (Record<string, Step> | undefined)[]> = {
  base: [], print: [], stacks: [, STACKS], drags: [, DRAGS], groups: [, GROUPS, GROUPS], far: [, FAR, FAR], edits: [, DIVIDE, PLATES],
};
