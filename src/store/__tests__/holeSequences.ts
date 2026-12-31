/**
 * @file src/store/__tests__/holeSequences.ts
 * @description Secuencias al azar (con semilla fija) de operaciones sobre piezas con huecos sueltos, para comparar dos
 * versiones de Kongroth. Devuelve, tras cada paso, qué se ve en armado y, si ahí se volviera a imprimir, qué perfora cada hueco, el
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
import { DEFAULT_PRINTER_PROFILES, type SceneObject } from '../../types/kura';
import { captureProject } from '../projectDocument';
import { useKuraStore } from '../useKuraStore';
import { reopenLosses, type ReopenLoss } from './holeReopen';
import { cutBy, FORCED, HISTORY, holes, matrixOf, OPERATIONS, pieces, randomFrom, type Probe, type SequenceMode } from './holeSequenceSteps';
import { byId, resetStore, store } from './storeTestUtils';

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
  /** Está en el mismo lugar en los dos modos. */
  still: boolean;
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

const placeOn = (piece: SceneObject, hole: SceneObject) => matrixOf(piece).invert().multiply(matrixOf(hole)).elements;
const near = (a: readonly number[], b: readonly number[]) => a.every((v, i) => Math.abs(v - b[i]) < 2e-3);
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

/** Un número por malla: rehacerla (espejo, medidas) también es cambiar. */
const meshIds = new WeakMap<object, number>();
let meshes = 0;
const meshId = (mesh: object) => meshIds.get(mesh) ?? (meshIds.set(mesh, ++meshes), meshes);
/** Forma y lugar de un objeto. */
const lookOf = (o: SceneObject) => JSON.stringify([o.role, meshId(o.mesh), ...[...o.position, ...o.rotation, ...o.scale].map((v) => round(v))]);

/** De quién es cada hueco, llevado aparte de la app. */
class Owners {
  private now = new Map<string, string[]>();
  private readonly known = new Map<string, Map<string, string[]>>();
  private ids = new Set<string>();
  private last = new Map<string, string>();

  of(hole: string): string[] {
    return (this.now.get(hole) ?? []).filter((p) => byId(p)?.role === 'solid');
  }

  /** El paso se hizo en imprimir y ahí ya se decidió: cambiar de modo no es editar. */
  /** Las piezas que perforaba cada hueco la última vez que se miró. */
  private crossed = new Map<string, string[]>();
  private decided = false;
  private source: string | undefined;

  /** Se mira cómo está todo en imprimir antes de tocarlo. */
  view(): void {
    // Podía ser de varias: es de la que la app haya elegido para imprimirlo.
    if (store().layout === 'print') {
      for (const h of holes()) {
        const printed = this.of(h.id).filter((p) => this.crossed.get(h.id)?.includes(p) && cutBy(h).includes(p));
        if (printed.length > 0) this.now.set(h.id, printed);
      }
    }
    this.last = new Map(store().objects.map((o) => [o.id, lookOf(o)]));
  }

  inPrint(): void {
    this.note();
    this.decided = true;
  }

  replaced(from: string, to: string): void {
    for (const [hole, own] of this.now) this.now.set(hole, own.map((p) => (p === from ? to : p)));
  }

  copied(hole: string): void {
    this.source = hole;
  }

  /** Mira la escena tras un cambio. Al moverse por el historial vuelve lo que se sabía de esa misma escena. */
  note(restored = false): void {
    const key = JSON.stringify(store().objects.map((o) => [o.id, o.position.map((v) => round(v)), o.rotation.map((v) => round(v)), o.scale.map((v) => round(v))]));
    const before = restored ? this.known.get(key) : undefined;
    if (before) this.now = new Map(before);
    else if (!this.decided) {
      const fresh = pieces().filter((p) => !this.ids.has(p.id)).map((p) => p.id);
      for (const h of holes()) this.now.set(h.id, this.ownersOf(h, fresh));
    }
    this.decided = false;
    this.known.set(key, new Map(this.now));
    this.crossed = new Map(holes().map((h) => [h.id, cutBy(h)]));
    this.source = undefined;
    this.view();
    this.ids = new Set(store().objects.map((o) => o.id));
  }

  /** Cambió de forma o de lugar desde la última vez. */
  private changed(o: SceneObject): boolean {
    return this.last.get(o.id) !== lookOf(o);
  }

  private ownersOf(hole: SceneObject, fresh: readonly string[]): string[] {
    const mine = this.of(hole.id);
    const still = !this.changed(hole) && mine.length === (this.now.get(hole.id)?.length ?? 0) && !mine.some((p) => this.changed(byId(p)!));
    // Si él y la suya siguen igual, solo puede ser de una que recién llega.
    const cuts = cutBy(hole).filter((p) => !still || mine.includes(p) || this.changed(byId(p)!));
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
    // Copia de un hueco que no perfora nada donde quedó: sigue siendo de la pieza del que se copió.
    if (!this.ids.has(hole.id) && this.source) return this.of(this.source);
    // Podía ser de varias y en imprimir se apartó de todas: ya no se sabe de cuál es.
    return mine.length > 1 && store().layout === 'print' && this.changed(hole) ? [] : mine;
  }
}

/** Pasa a imprimir y mide lo que sale. Deja la escena en imprimir. */
async function printNow(owners: Owners, mode: SequenceMode): Promise<Printed> {
  const at = new Map(store().objects.map((o, i) => [o.id, i]));
  const inAssembly = holes().map((h) => ({ id: h.id, at: matrixOf(h).elements, cuts: cutBy(h), own: owners.of(h.id).map((p) => ({ p, place: placeOn(byId(p)!, h) })) }));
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
    holes: inAssembly.map(({ id, at: place, cuts, own }) => ({
      still: near(place, matrixOf(byId(id)!).elements),
      hole: at.get(id)!, own: own.map(({ p }) => at.get(p)!), assembly: cuts.map((p) => at.get(p)!),
      print: cutBy(byId(id)!).map((p) => at.get(p)!), kept: own.some(({ p, place: was }) => near(was, placeOn(byId(p)!, byId(id)!))),
    })),
  };
}

/** Numera cada pieza y cada hueco la primera vez que aparece en la secuencia. */
function numbering(owners: Owners) {
  const numbers = new Map<string, number>();
  // Lo que cambia de rol se numera de nuevo: piezas y huecos se cuentan aparte.
  const key = (id: string, role = byId(id)?.role) => `${role === 'solid' ? 'solid' : 'negative'} ${id}`;
  const count = { solid: 0, negative: 0 };
  let before: string[] = [];
  return (): Who[] => {
    const fresh = pieces().filter((p) => !numbers.has(key(p.id)));
    const replaced = before.filter((id) => !byId(id)).map((id) => numbers.get(key(id, 'solid'))!);
    if (fresh.length === 1 && replaced.length > 0) numbers.set(key(fresh[0].id), Math.min(...replaced));
    for (const o of store().objects) if (!numbers.has(key(o.id))) numbers.set(key(o.id), count[o.role === 'solid' ? 'solid' : 'negative']++);
    before = pieces().map((p) => p.id);
    return store().objects.map((o) => [numbers.get(key(o.id))!, ...(o.role === 'solid' ? [] : owners.of(o.id).map((p) => numbers.get(key(p))!))]);
  };
}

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
    if (mode === 'far' || (mode === 'edits' && r.chance(0.5))) useKuraStore.setState({ plates: [{ id: 'A', name: 'A', origin: [0, 0] }, { id: 'B', name: 'B', origin: [300, 0] }], activePlateId: 'A' });
    if (mode === 'edits') store().setPrinterProfile(DEFAULT_PRINTER_PROFILES[0].id);
    if (mode !== 'print') store().setLayout('assembly');

    const owners = new Owners();
    owners.note();
    const probe: Probe = { note: () => owners.note(), view: () => owners.view(), inPrint: () => owners.inPrint(), replaced: (from, to) => owners.replaced(from, to), copied: (hole) => owners.copied(hole) };
    const steps: string[] = [];
    const seen = [seenNow()];
    const whoNow = numbering(owners);
    const who = [whoNow()];
    const printed: Printed[] = [];
    for (let n = 0; n < 5; n++) {
      const piece = r.pick(pieces()).id;
      const mine = holes().filter((h) => cutBy(h).includes(piece)).map((h) => h.id);
      const own = FORCED[mode][n];
      const step = n === 0 ? 'juntos' : r.pick(Object.keys(own ?? operations));
      await operations[step](r, piece, mine, probe);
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
