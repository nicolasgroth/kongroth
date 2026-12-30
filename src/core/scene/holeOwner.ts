/**
 * @file src/core/scene/holeOwner.ts
 * @description De qué pieza es cada hueco (`holeOf`) y dónde queda al imprimir (`docs/diseno/HUECO_SUELTO.md`). La pieza se
 * elige una vez, cuando la respuesta es clara, y se conserva; el lugar del hueco en el otro modo no se decide: se calcula
 * desde esa pieza. Las siete reglas:
 * 1. Es de la primera que perfora al crearlo, moverlo o convertir algo en hueco. Si perfora varias, la que está con él en los
 *    dos modos; si no se distingue, la de su grupo.
 * 2. La conserva mientras la perfore. Cambia solo si deja de perforarla y perfora otra.
 * 3. En armado, al mover la pieza su hueco va con ella si la está perforando. En imprimir, no.
 * 4. Su lugar respecto de la pieza es el mismo en los dos modos. Sin pieza, está en el mismo lugar en ambos, salvo una pieza
 *    convertida en hueco: conserva los dos lugares que ya tenía hasta que sea de alguna.
 * 5. La copia de un hueco es de la copia de su pieza (`remapAddonHosts`, en `addonFollow.ts`).
 * 6. Si la pieza desaparece, pasa al resultado que la reemplaza o a otra que perfore; si no hay, queda sin pieza.
 * 7. Ocultar, bloquear, agrupar, cambiar de modo o deshacer no cambian de quién es.
 *
 * `holeOf` casi nunca se guarda: al abrir se recupera de los dos lugares de cada objeto (`recoverOwners`). El archivo lo lleva
 * solo si el hueco perfora dos piezas o más y así se leería otra (`unclearHoles`). Uno que no toca ninguna no lo lleva y puede
 * quedar con otra. Funciones puras, las mismas en la app y en el MCP sin interfaz.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import type { SceneObject } from '../../types/kura';
import type { RestPose, SceneLayout } from '../../types/plates';
import { TRANSFORM_LIMITS } from '../../engine/operationLimits';
import { ownTarget, posedObjects, type LayoutContext } from './layoutPoses';
import { isNegative, isSolid } from './objectRole';
import { overlapFinder } from './overlap';
import { carriedPose } from './rigidFollow';
import { CONTACT_MAX_TRIANGLES, subtractContact } from './subtractContact';

/** Hueco que sigue estas reglas: los agregados (imanes, torretas) y las piezas de Dividir tienen su propio seguimiento. */
export const isPlainHole = (o: Pick<SceneObject, 'role' | 'metadata'>): boolean => isNegative(o) && !o.metadata?.addon && !o.metadata?.split;
/** Pieza que puede tener huecos. */
export const isPiece = <T extends Pick<SceneObject, 'role' | 'metadata'>>(o: T | undefined): o is T => !!o && isSolid(o) && !o.metadata?.addon;

const sameNumbers = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i]);
const exactPose = (a: RestPose, b: RestPose) => sameNumbers(a.position, b.position) && sameNumbers(a.rotation, b.rotation);
const sameRest = (a: SceneObject, b: SceneObject) => a.restPose === b.restPose || (!!a.restPose && !!b.restPose && exactPose(a.restPose, b.restPose));
/** Sigue igual para un contacto: misma forma, rol y lugar (nombre, color, candado, ojo o grupo no cuentan). */
const isUnchanged = (a: SceneObject, b: SceneObject) =>
  a === b || (a.mesh === b.mesh && a.role === b.role && exactPose(a, b) && sameNumbers(a.scale, b.scale));
/** Se movió o giró, sin cambiar de tamaño ni de forma. */
const isJustMoved = (a: SceneObject, b: SceneObject) => a.mesh === b.mesh && sameNumbers(a.scale, b.scale) && !exactPose(a, b);
/**
 * La operación no lo incluyó: nadie escribió su lugar, su giro ni su escala. Se mira la referencia y no el valor porque lo
 * incluido puede quedar donde estaba (alinear una pieza con un hueco que ya estaba en el borde).
 */
const isUntouched = (a: SceneObject, b: SceneObject) => a.position === b.position && a.rotation === b.rotation && a.scale === b.scale;

const turnOf = (p: RestPose) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rotation));
/** Mismo lugar salvo el redondeo de componer y descomponer matrices. */
const samePlace = (a: RestPose, b: RestPose) =>
  a.position.every((v, i) => Math.abs(v - b.position[i]) < 1e-6) && Math.abs(turnOf(a).dot(turnOf(b))) > 1 - 1e-12;

const otherLayout = (layout: SceneLayout): SceneLayout => (layout === 'print' ? 'assembly' : 'print');
const isDense = (o: SceneObject) => o.mesh.indices.length / 3 > CONTACT_MAX_TRIANGLES;
/** La perfora, o sus cajas se cruzan y la malla es muy densa para revisarla: ahí un «quizás» no dice que solo la roza. */
function drills(piece: SceneObject, hole: SceneObject): boolean {
  const contact = subtractContact(piece, hole);
  return contact === 'cuts' || (contact === 'maybe' && (isDense(piece) || isDense(hole)));
}

/** Con `rest` como lugar en el otro modo; sin él (o si ningún proyecto podría guardarlo) está en el mismo en los dos. */
function withRest(o: SceneObject, rest: RestPose | null): SceneObject {
  if (rest && rest.position.every((v) => Math.abs(v) <= TRANSFORM_LIMITS.maxAbsCoordinate)) return { ...o, restPose: rest };
  if (!o.restPose) return o;
  const { restPose: _drop, ...bare } = o;
  return bare;
}

function withoutOwner(o: SceneObject): SceneObject {
  if (o.holeOf === undefined) return o;
  const { holeOf: _drop, ...bare } = o;
  return bare;
}

export interface SettleHoles {
  layout: SceneLayout;
  ctx: LayoutContext;
  /**
   * Durante un arrastre, la escena del cuadro anterior (`before` es la de cuando empezó): los huecos van con su pieza y de
   * quién son se decide al soltar.
   */
  lastFrame?: readonly SceneObject[];
}

/** Las piezas de una lista y cómo buscar entre ellas las que se cruzan por cajas con un hueco. */
interface Pieces {
  list: readonly SceneObject[];
  near: (hole: SceneObject) => SceneObject[];
}
const piecesOf = (list: readonly SceneObject[]): Pieces => ({ list, near: overlapFinder(list) });

/** El cambio que se está resolviendo, para todos los huecos. */
interface Change extends SettleHoles {
  was: ReadonlyMap<string, SceneObject>;
  /** `lastFrame`, por id. */
  last?: ReadonlyMap<string, SceneObject>;
  now: ReadonlyMap<string, SceneObject>;
  pieces: Pieces;
  /** Piezas nuevas o que cambiaron de forma o de lugar: las únicas que pueden llegar a un hueco que no se movió. */
  arrived: Pieces;
  born: Pieces;
}

/** Un hueco en ese cambio: cómo estaban él y su pieza, y qué se movió. */
interface HoleStep {
  h0?: SceneObject;
  p0?: SceneObject;
  /** La pieza que tenía, si sigue en la escena. */
  kept?: SceneObject;
  holeMoved: boolean;
  ownerMoved: boolean;
}

const byIdOf = (objects: readonly SceneObject[]): ReadonlyMap<string, SceneObject> => new Map(objects.map((o) => [o.id, o]));
const pieceIn = (scene: ReadonlyMap<string, SceneObject>, id: string | null | undefined) => {
  const p = id ? scene.get(id) : undefined;
  return isPiece(p) ? p : undefined;
};
/** Lugar de `p` en el otro modo. */
const otherPoseOf = (p: SceneObject, change: SettleHoles) => ownTarget(p, otherLayout(change.layout), change.ctx);

/**
 * Deja cada hueco de `after` con su pieza y en su lugar, tras el cambio `before` → `after` en un mismo modo. Devuelve la
 * misma lista si no hay nada que hacer. Lo que el cambio no escribió debe conservar sus arreglos (`isUntouched`).
 */
export function settleHoles(before: readonly SceneObject[], after: SceneObject[], opt: SettleHoles): SceneObject[] {
  if (!after.some((o) => isPlainHole(o) || o.holeOf !== undefined)) return after;
  const was = byIdOf(before);
  const pieces = after.filter(isPiece);
  const change: Change = {
    ...opt, was,
    last: opt.lastFrame && byIdOf(opt.lastFrame),
    now: byIdOf(after),
    pieces: piecesOf(pieces),
    arrived: piecesOf(pieces.filter((p) => { const p0 = was.get(p.id); return !p0 || !isUnchanged(p0, p); })),
    born: piecesOf(pieces.filter((p) => !was.has(p.id))),
  };
  const next = after.map((o) => (isPlainHole(o) ? settleHole(o, change) : withoutOwner(o)));
  return next.some((o, i) => o !== after[i]) ? next : after;
}

function settleHole(o: SceneObject, change: Change): SceneObject {
  const h0 = change.was.get(o.id);
  const p0 = o.holeOf ? change.was.get(o.holeOf) : undefined;
  const kept = pieceIn(change.now, o.holeOf);
  const hole = followed(o, { h0, p0, kept }, change);
  const step: HoleStep = {
    h0, p0, kept,
    holeMoved: !h0 || !isUnchanged(h0, hole),
    ownerMoved: !!kept && (!p0 || !isUnchanged(p0, kept)),
  };
  const owned = change.lastFrame ? hole : withOwner(hole, step, change);
  return isPlaceStale(o, owned, step) ? placedWithOwner(owned, step, change) : owned;
}

/** Cambió algo de lo que depende su lugar en el otro modo: él, su pieza, de quién es o el lugar guardado de uno de los dos. */
const isPlaceStale = (o: SceneObject, owned: SceneObject, { h0, p0, kept, holeMoved, ownerMoved }: HoleStep) =>
  holeMoved || ownerMoved || owned.holeOf !== o.holeOf || !sameRest(h0!, o) || (!!kept && !!p0 && !sameRest(p0, kept));

/** Regla 3: va con su pieza si la perforaba y la operación no lo incluyó. Un arrastre mueve igual todo lo que lleva. */
function followed(o: SceneObject, { h0, p0, kept }: Pick<HoleStep, 'h0' | 'p0' | 'kept'>, change: Change): SceneObject {
  if (change.layout !== 'assembly' || !h0 || !p0 || !kept) return o;
  const isBack = cameBack(p0, kept, change);
  if (!isBack && !isJustMoved(p0, kept)) return o;
  if (!change.lastFrame && !isUntouched(h0, o)) return o;
  if (subtractContact(p0, h0) === 'none') return o;
  // De vuelta donde empezó, el hueco también, tal cual: no queda donde lo dejó el cuadro anterior.
  if (isBack) return withRest({ ...o, position: h0.position, rotation: h0.rotation }, h0.restPose ?? null);
  return { ...o, ...carriedPose(h0, p0, kept) };
}

/** En este cuadro del arrastre la pieza volvió justo a donde empezó. Si ya estaba ahí, lo que se mueve es el hueco. */
function cameBack(p0: SceneObject, kept: SceneObject, change: Change): boolean {
  const last = change.last?.get(kept.id);
  return !!last && isUnchanged(p0, kept) && !isUnchanged(last, kept);
}

/** Reglas 1, 2, 5 y 6: anota de qué pieza es, si algo pudo cambiarlo. */
function withOwner(hole: SceneObject, { h0, kept, holeMoved, ownerMoved }: HoleStep, change: Change): SceneObject {
  const lost = !!hole.holeOf && !kept;
  const unsure = hole.holeOf === undefined || holeMoved || ownerMoved || lost;
  if (!unsure && change.arrived.list.length === 0) return hole;
  // Regla 6: sin su pieza, queda donde se ve en los dos modos; si otra lo recibe, su lugar sale de ella.
  const o = lost ? withRest(hole, null) : hole;
  // Copiado sin su pieza, pero junto a otras: es de la copia que perfora (reglas 1 y 5).
  const adopters = !h0 && kept && !change.born.list.includes(kept) ? change.born.near(o).filter((p) => subtractContact(p, o) === 'cuts') : [];
  const owner = adopters.length > 0
    ? ownerOf(o, undefined, adopters, [], change)
    : ownerOf(o, kept, (unsure ? change.pieces : change.arrived).near(o), lost ? change.born.list : [], change);
  const id = owner?.id ?? null;
  return id === o.holeOf ? o : { ...o, holeOf: id };
}

/** Regla 4: su lugar en el otro modo sale del de su pieza. */
function placedWithOwner(hole: SceneObject, { h0, p0, holeMoved }: HoleStep, change: Change): SceneObject {
  const owner = pieceIn(change.now, hole.holeOf);
  if (!owner) return hole;
  // De un proyecto viejo: al imprimir perfora su pieza y en armado está lejos de ella. Sigue igual hasta que se junten.
  const apart = !holeMoved && !!h0?.restPose && !!p0 && owner.id === p0.id && change.layout === 'assembly'
    && !samePlace(h0.restPose, carriedPose(h0, p0, otherPoseOf(p0, change)));
  if (apart && !drills(owner, hole)) return hole;
  // Una pieza de Dividir que nunca se armó deriva su pose, y su hueco también (`layoutPoses.ts`).
  if (change.layout === 'print' && !owner.restPose) return withRest(hole, null);
  const rest = carriedPose(hole, owner, otherPoseOf(owner, change));
  // En armado queda anotado aunque sea el mismo: del archivo, sin su pieza, se leería el de su grupo.
  if (change.layout === 'print' && samePlace(rest, hole)) return withRest(hole, null);
  return hole.restPose && samePlace(rest, hole.restPose) ? hole : withRest(hole, rest);
}

/**
 * En armado, los huecos que van con las piezas `ids` sin estar entre ellas (regla 3), para lo que cambia una pieza de lugar
 * rehaciendo su malla: el espejo sin conservar la original.
 */
export function carriedHoles(objects: readonly SceneObject[], ids: ReadonlySet<string>, layout: SceneLayout | undefined): SceneObject[] {
  if (layout !== 'assembly') return [];
  const byId = new Map(objects.map((o) => [o.id, o]));
  return objects.filter((o) => {
    const owner = isPlainHole(o) && !ids.has(o.id) && o.holeOf && ids.has(o.holeOf) ? byId.get(o.holeOf) : undefined;
    return !!owner && subtractContact(owner, o) !== 'none';
  });
}

/** Reglas 1, 2 y 6: la pieza de `hole` entre las cercanas, o la que ya tenía. `replaced`: las que reemplazan a la que perdió. */
function ownerOf(
  hole: SceneObject, owner: SceneObject | undefined, near: readonly SceneObject[], replaced: readonly SceneObject[], change: SettleHoles,
): SceneObject | undefined {
  if (owner && drills(owner, hole)) return owner;
  const touched = near.filter((p) => subtractContact(p, hole) !== 'none');
  const drilled = touched.filter((p) => subtractContact(p, hole) === 'cuts');
  // Si solo roza la suya, la deja únicamente por una que sí perfore.
  if (owner && drilled.length === 0 && subtractContact(owner, hole) === 'maybe') return owner;
  const list = drilled.length > 0 ? drilled : touched;
  const together = (p: SceneObject) => samePlace(carriedPose(hole, p, otherPoseOf(p, change)), hole.restPose ?? hole);
  const sameGroup = (p: SceneObject) => p.groupRef !== undefined && p.groupRef === hole.groupRef;
  const from = list.some((p) => replaced.includes(p)) ? list.filter((p) => replaced.includes(p)) : list;
  return from.find(together) ?? from.find(sameGroup) ?? from[0] ?? (replaced.length === 1 ? replaced[0] : owner);
}

/**
 * De quién es cada hueco que aún no se sabe, según los dos lugares que trae cada objeto: al abrir un proyecto y al deshacer
 * hasta un paso que venía en el archivo. Si al imprimir ya perfora una pieza es de esa y no se mueve nada. Si no perfora
 * ninguna y la escena está en armado, es de la que perfora ahí y al imprimir vuelve con ella.
 */
export function recoverOwners(objects: SceneObject[], layout: SceneLayout, ctx: LayoutContext): SceneObject[] {
  const unknown = (o: SceneObject) => isPlainHole(o) && o.holeOf === undefined;
  if (!objects.some(unknown)) return objects;
  const printed = posedObjects(objects, layout, 'print', ctx);
  const live = objects.filter(isPiece);
  const byId = new Map(live.map((o) => [o.id, o]));
  const nearLive = overlapFinder(live);
  const nearPrinted = overlapFinder(printed.filter(isPiece));
  const kept = objects.map((o, i) => {
    if (!unknown(o)) return o;
    const { position, rotation } = printed[i];
    const spot = { position, rotation };
    /** Dónde quedaría al imprimir en su lugar de `p`. */
    const onPiece = (p: SceneObject) => carriedPose(o, p, otherPoseOf(p, { layout, ctx }));
    const together = (p: SceneObject) => samePlace(onPiece(p), layout === 'print' ? o.restPose ?? o : spot);
    const cut = nearPrinted(printed[i]).filter((p) => drills(p, printed[i])).map((p) => byId.get(p.id)!);
    const seen = cut.filter((p) => drills(p, o));
    const owner = seen.find(together) ?? seen[0] ?? cut[0];
    // El lugar que ya tenía al imprimir, propio o por su grupo, queda anotado tal cual.
    const apart = !samePlace(spot, o) || (!!owner && !together(owner));
    const hole = layout === 'assembly' && apart ? withRest(o, spot) : o;
    if (owner) return { ...hole, holeOf: owner.id };
    // Apartado de su pieza: la que está igual de lejos en los dos modos.
    const away = hole.restPose && !nearLive(o).some((p) => drills(p, o)) ? live.find(together) : undefined;
    return away ? { ...hole, holeOf: away.id } : o;
  });
  return settleHoles(kept, kept, { layout, ctx });
}

/**
 * Los huecos que perforan dos piezas o más y que, leídos sin `holeOf`, quedarían con otra que la suya: los únicos que lo
 * llevan en el archivo.
 */
export function unclearHoles(objects: readonly SceneObject[], layout: SceneLayout, ctx: LayoutContext): ReadonlySet<string> {
  const pieces = objects.filter(isPiece);
  const ids = new Set(pieces.map((p) => p.id));
  const near = overlapFinder(pieces);
  const asked = new Set(objects.filter((o) =>
    isPlainHole(o) && !!o.holeOf && ids.has(o.holeOf) && near(o).filter((p) => drills(p, o)).length > 1));
  if (asked.size === 0) return new Set();
  const read = recoverOwners(objects.map((o) => (asked.has(o) ? withoutOwner(o) : o)), layout, ctx);
  return new Set(objects.filter((o, i) => asked.has(o) && read[i].holeOf !== o.holeOf).map((o) => o.id));
}
