/**
 * @file src/store/__tests__/holeReopen.ts
 * @description Guarda la escena actual y la abre, desde armado y desde imprimir, y compara lo que sigue con la escena sin
 * cerrar: cómo se ve en los dos modos, dónde queda todo al imprimir después de mover cada pieza en armado, y después de
 * deshacer; y que cada hueco vuelva con la misma pieza, en la escena y en cada paso del historial. Es la parte de `holeSequences.ts` que cubre los caminos en que se pierde de quién es un hueco.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { subtractContact } from '../../core/scene/subtractContact';
import { encodeProjectImage } from '../../project/projectCodec';
import type { Vec3 } from '../../types/kura';
import type { SceneLayout } from '../../types/plates';
import { captureProject, hasProjectChanged } from '../projectDocument';
import { useKuraStore } from '../useKuraStore';
import { store } from './storeTestUtils';

/** Lo que cambió por cerrar y abrir. `verlo` e `imprimirlo`: sin tocar nada más. */
export interface ReopenLoss {
  savedIn: SceneLayout;
  what: 'verlo' | 'imprimirlo' | 'mover una pieza e imprimir' | 'deshacer e imprimir' | 'rehacer e imprimir' | 'queda modificado' | 'otra pieza';
  /** Objetos que quedan en otro lugar. */
  at: number[];
  /** Piezas que quedaban perforadas y ya no. */
  whole: number[];
}

type Poses = number[][];
/** Dónde queda cada objeto y qué piezas están perforadas. */
interface End { poses: Poses; drilled: number[] }
const MOVED: Vec3 = [0, 0, 37];
const poses = (): Poses => store().objects.map((o) => [...o.position, ...o.rotation, ...o.scale]);
const drilled = () => {
  const { objects } = store();
  const holes = objects.filter((o) => o.role === 'negative');
  return objects.flatMap((p, i) => (p.role === 'solid' && holes.some((h) => subtractContact(p, h) === 'cuts') ? [i] : []));
};
const differ = (a: Poses, b: Poses) => (a.length !== b.length ? [-1] : a.flatMap((o, i) => (o.some((v, k) => Math.abs(v - b[i][k]) > 2e-3) ? [i] : [])));

function sceneNow() {
  const { objects, groups, plates, activePlateId, layout, selectedIds, past, future } = store();
  return { objects, groups, plates, activePlateId, layout, selectedIds, past, future };
}
type Scene = ReturnType<typeof sceneNow>;

/** De qué pieza es cada hueco, en la escena y en cada paso del historial. */
const ownersIn = ({ objects, past, future }: Scene) =>
  [{ objects }, ...past, ...future].map((s) => ('objects' in s ? s.objects.map((o) => [o.id, o.holeOf]) : []));

/** Qué pasa con `scene` según lo que se haga con ella. */
function futures(scene: Scene): Record<Exclude<ReopenLoss['what'], 'queda modificado' | 'otra pieza'>, End[]> {
  const from = (act: () => void): End => {
    useKuraStore.setState(scene);
    act();
    return { poses: poses(), drilled: drilled() };
  };
  const pieces = scene.objects.filter((o) => o.role === 'solid');
  return {
    verlo: [from(() => { store().setLayout('assembly'); })],
    imprimirlo: [from(() => { store().setLayout('print'); })],
    'mover una pieza e imprimir': pieces.map(({ id }) => from(() => {
      store().setLayout('assembly');
      const o = store().objects.find((x) => x.id === id)!;
      store().setObjectTransforms(new Map([[o, { position: o.position.map((v, i) => v + MOVED[i]) as Vec3 }]]));
      store().setLayout('print');
    })),
    'deshacer e imprimir': [from(() => { store().undo(); store().setLayout('print'); })],
    'rehacer e imprimir': [from(() => { store().redo(); store().setLayout('print'); })],
  };
}

/** Lo que se pierde al guardar y abrir la escena actual en cada modo. Deja la escena como estaba. */
export async function reopenLosses(): Promise<ReopenLoss[]> {
  const live = sceneNow();
  const out: ReopenLoss[] = [];
  for (const savedIn of ['assembly', 'print'] as const) {
    useKuraStore.setState(live);
    store().setLayout(savedIn);
    const kept = sceneNow();
    const bytes = encodeProjectImage(captureProject(store()));
    const expected = futures(kept);
    if (!(await store().openProject(async () => ({ name: 'x.kongroth', bytes })))) throw new Error('no abre');
    if (hasProjectChanged(store().savedProject!, store())) out.push({ savedIn, what: 'queda modificado', at: [], whole: [] });
    const opened = sceneNow();
    const [was, is] = [ownersIn(kept), ownersIn(opened)];
    const other = was.flatMap((step, i) => (JSON.stringify(step) === JSON.stringify(is[i]) ? [] : [i]));
    if (other.length > 0) out.push({ savedIn, what: 'otra pieza', at: other, whole: [] });
    const found = futures(opened);
    for (const what of Object.keys(expected) as (keyof typeof expected)[]) {
      const at = [...new Set(expected[what].flatMap((p, i) => differ(p.poses, found[what][i]?.poses ?? [])))];
      const whole = [...new Set(expected[what].flatMap((p, i) => p.drilled.filter((k) => !found[what][i]?.drilled.includes(k))))];
      if (at.length > 0) out.push({ savedIn, what, at, whole });
    }
  }
  useKuraStore.setState(live);
  return out;
}
