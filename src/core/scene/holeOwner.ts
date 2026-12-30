/**
 * @file src/core/scene/holeOwner.ts
 * @description De qué pieza es cada hueco (`holeOf`) y dónde queda al imprimir (`docs/diseno/HUECO_SUELTO.md`). La pieza se
 * elige una vez, cuando la respuesta es clara, y se conserva; el lugar del hueco en el otro modo no se decide: se calcula
 * desde esa pieza. Las siete reglas:
 * 1. Es de la primera que perfora al crearlo, moverlo o convertir algo en hueco. Si perfora varias, la que está con él en los
 *    dos modos; si no se distingue, la de su grupo.
 * 2. La conserva mientras la perfore. Cambia solo si deja de perforarla y perfora otra.
 * 3. En armado, al mover la pieza su hueco va con ella si la está perforando. En imprimir, no.
 * 4. Su lugar respecto de la pieza es el mismo en los dos modos. Sin pieza, está en el mismo lugar en ambos.
 * 5. La copia de un hueco es de la copia de su pieza (`remapAddonHosts`, en `addonFollow.ts`).
 * 6. Si la pieza desaparece, pasa al resultado que la reemplaza o a otra que perfore; si no hay, queda sin pieza.
 * 7. Ocultar, bloquear, agrupar, cambiar de modo o deshacer no cambian de quién es.
 *
 * `holeOf` vive solo en la escena abierta: no se guarda en el `.kura`, y al abrir se recupera de los dos lugares de cada
 * objeto (`recoverOwners`). Funciones puras, las mismas en la app y en el MCP sin interfaz.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import type { SceneObject } from '../../types/kura';
import type { RestPose, SceneLayout } from '../../types/plates';
import { ownTarget, posedObjects, type LayoutContext } from './layoutPoses';
import { isNegative, isSolid } from './objectRole';
import { carriedPose } from './rigidFollow';
import { CONTACT_MAX_TRIANGLES, subtractContact } from './subtractContact';

/** Hueco que sigue estas reglas: los agregados (imanes, torretas) y las piezas de Dividir tienen su propio seguimiento. */
const isPlainHole = (o: SceneObject): boolean => isNegative(o) && !o.metadata?.addon && !o.metadata?.split;
/** Pieza que puede tener huecos. */
const isPiece = (o: SceneObject | undefined): o is SceneObject => !!o && isSolid(o) && !o.metadata?.addon;

const sameNumbers = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i]);
const samePose = (a: RestPose, b: RestPose) => sameNumbers(a.position, b.position) && sameNumbers(a.rotation, b.rotation);
const sameRest = (a: SceneObject, b: SceneObject) => a.restPose === b.restPose || (!!a.restPose && !!b.restPose && samePose(a.restPose, b.restPose));
const sameTransform = (a: SceneObject, b: SceneObject) => a === b || (samePose(a, b) && sameNumbers(a.scale, b.scale));
/** Lo que decide un contacto no cambió (nombre, color, candado, ojo o grupo no cuentan). */
const sameShape = (a: SceneObject, b: SceneObject) =>
  a === b || (a.mesh === b.mesh && a.role === b.role && sameTransform(a, b));
/** Se movió o giró, sin cambiar de tamaño ni de forma. */
const isJustMoved = (a: SceneObject, b: SceneObject) => a.mesh === b.mesh && sameNumbers(a.scale, b.scale) && !samePose(a, b);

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

function withRest(o: SceneObject, rest: RestPose | null): SceneObject {
  if (rest) return { ...o, restPose: rest };
  if (!o.restPose) return o;
  const { restPose: _drop, ...bare } = o;
  return bare;
}

export interface SettleHoles {
  layout: SceneLayout;
  ctx: LayoutContext;
  /** Durante un arrastre (`before` es la escena de cuando empezó) los huecos van con su pieza; de quién son se decide al soltar. */
  dragging?: boolean;
  /** Solo decidir de quién es cada uno: los que iban con su pieza ya se movieron (al soltar un arrastre, al abrir). */
  still?: boolean;
}

/**
 * Deja cada hueco de `after` con su pieza y en su lugar, tras el cambio `before` → `after` en un mismo modo. Devuelve la
 * misma lista si no hay nada que hacer.
 */
export function settleHoles(before: readonly SceneObject[], after: SceneObject[], opt: SettleHoles): SceneObject[] {
  if (!after.some((o) => isPlainHole(o) || o.holeOf !== undefined)) return after;
  const was = new Map(before.map((o) => [o.id, o]));
  const now = new Map(after.map((o) => [o.id, o]));
  const other = otherLayout(opt.layout);
  const pieces = after.filter(isPiece);
  /** Piezas nuevas o que cambiaron de forma o de lugar: las únicas que pueden llegar a un hueco que no se movió. */
  const arrived = pieces.filter((p) => { const p0 = was.get(p.id); return !p0 || !sameShape(p0, p); });
  const born = pieces.filter((p) => !was.has(p.id));
  let changed = false;

  const next = after.map((o) => {
    if (!isPlainHole(o)) {
      if (o.holeOf === undefined) return o;
      changed = true;
      const { holeOf: _drop, ...bare } = o;
      return bare as SceneObject;
    }
    const h0 = was.get(o.id);
    const p0 = o.holeOf ? was.get(o.holeOf) : undefined;
    const p1 = o.holeOf ? now.get(o.holeOf) : undefined;
    let owner = isPiece(p1) ? p1 : undefined;
    let hole = o;

    // Regla 3: va con su pieza si la perforaba y nadie más lo movió. Un arrastre mueve igual todo lo que lleva.
    const follows = !opt.still && (opt.dragging || (!!h0 && sameTransform(h0, o)));
    if (opt.layout === 'assembly' && follows && h0 && p0 && owner && isJustMoved(p0, owner) && subtractContact(p0, h0) !== 'none') {
      hole = { ...hole, ...carriedPose(h0, p0, owner) };
    }

    const holeMoved = !h0 || !sameShape(h0, hole);
    const ownerMoved = !!owner && (!p0 || !sameShape(p0, owner));
    if (!opt.dragging) {
      const lost = !!o.holeOf && !owner;
      if (o.holeOf === undefined || holeMoved || ownerMoved || lost || arrived.length > 0) {
        const pool = o.holeOf === undefined || holeMoved || ownerMoved || lost ? pieces : arrived;
        // Regla 6: sin su pieza, queda donde se ve en los dos modos; si otra lo recibe, su lugar sale de ella.
        if (lost) hole = withRest(hole, null);
        // Copiado sin su pieza, pero junto a otras: es de la copia que perfora (reglas 1 y 5).
        const adopted = !h0 && owner && !born.includes(owner) ? born.filter((p) => subtractContact(p, hole) === 'cuts') : [];
        const otherPose = (p: SceneObject) => ownTarget(p, other, opt.ctx);
        const found = adopted.length > 0
          ? ownerOf(hole, undefined, adopted, { replaced: [], otherPose })
          : ownerOf(hole, owner, pool, { replaced: lost ? born : [], otherPose });
        owner = found;
        const id = owner?.id ?? null;
        if (id !== hole.holeOf) hole = { ...hole, holeOf: id };
      }
    }

    // Regla 4. Una pieza de Dividir que nunca se armó deriva su pose, y su hueco también (`layoutPoses.ts`).
    const moved = holeMoved || ownerMoved || hole.holeOf !== o.holeOf || !h0 || !sameRest(h0, o) || (!!owner && !!p0 && !sameRest(p0, owner));
    // De un proyecto viejo: al imprimir perfora su pieza y en armado está lejos de ella. Sigue igual hasta que se junten.
    const settled = !holeMoved && !!h0 && !!p0 && owner?.id === p0.id && opt.layout === 'assembly' && !!h0.restPose
      && !samePlace(h0.restPose, carriedPose(h0, p0, ownTarget(p0, other, opt.ctx))) && !drills(owner, hole);
    if (owner && moved && !settled) {
      const derived = opt.layout === 'print' && !owner.restPose;
      const rest = derived ? null : carriedPose(hole, owner, ownTarget(owner, other, opt.ctx));
      if (!rest || samePlace(rest, hole)) hole = withRest(hole, null);
      else if (!hole.restPose || !samePlace(rest, hole.restPose)) hole = withRest(hole, rest);
    }
    if (hole !== o) changed = true;
    return hole;
  });
  return changed ? next : after;
}

/** Reglas 1, 2 y 6: la pieza de `hole` entre las de `pool`, o la que ya tenía. */
function ownerOf(
  hole: SceneObject, owner: SceneObject | undefined, pool: readonly SceneObject[],
  { replaced, otherPose }: { replaced: readonly SceneObject[]; otherPose: (p: SceneObject) => RestPose },
): SceneObject | undefined {
  if (owner && drills(owner, hole)) return owner;
  const touched = pool.filter((p) => subtractContact(p, hole) !== 'none');
  const drilled = touched.filter((p) => subtractContact(p, hole) === 'cuts');
  // Si solo roza la suya, la deja únicamente por una que sí perfore.
  if (owner && drilled.length === 0 && subtractContact(owner, hole) === 'maybe') return owner;
  const list = drilled.length > 0 ? drilled : touched;
  const together = (p: SceneObject) => samePlace(carriedPose(hole, p, otherPose(p)), hole.restPose ?? hole);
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
  const inPrint = new Map(printed.map((o) => [o.id, o]));
  const other = otherLayout(layout);
  const kept = objects.map((o, i) => {
    if (!unknown(o)) return o;
    const { position, rotation } = printed[i];
    const spot = { position, rotation };
    /** Dónde quedaría al imprimir en su lugar de `p`. */
    const onPiece = (p: SceneObject) => carriedPose(o, p, ownTarget(p, other, ctx));
    const together = (p: SceneObject) => samePlace(onPiece(p), layout === 'print' ? o.restPose ?? o : spot);
    const cut = live.filter((p) => drills(inPrint.get(p.id)!, printed[i]));
    const seen = cut.filter((p) => drills(p, o));
    const owner = seen.find(together) ?? seen[0] ?? cut[0];
    // El lugar que ya tenía al imprimir, propio o por su grupo, queda anotado tal cual.
    const apart = !samePlace(spot, o) || (!!owner && !together(owner));
    const hole = layout === 'assembly' && apart ? withRest(o, spot) : o;
    if (owner) return { ...hole, holeOf: owner.id };
    // Apartado de su pieza: la que está igual de lejos en los dos modos.
    const away = hole.restPose && !live.some((p) => drills(p, o)) ? live.find(together) : undefined;
    return away ? { ...hole, holeOf: away.id } : o;
  });
  return settleHoles(kept, kept, { layout, ctx, still: true });
}
