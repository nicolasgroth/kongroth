/**
 * @file src/store/holeKeeper.ts
 * @description Mantiene en el store las reglas de los huecos sueltos (`core/scene/holeOwner.ts`): tras cada escritura, cada
 * hueco queda con su pieza y en su lugar. Durante un arrastre los huecos acompañan a su pieza desde donde empezó y de quién es
 * cada uno se decide al soltar. Lo que repone una escena ya resuelta (deshacer, rehacer, cancelar un arrastre, abrir) no pasa
 * por aquí: `restore` lo escribe tal cual.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { recoverOwners, settleHoles } from '../core/scene/holeOwner';
import { DEFAULT_LAYOUT } from '../core/scene/layoutPoses';
import type { SceneObject } from '../types/kura';
import { shareSceneRevision } from './projectDocument';
import { layoutContextOf } from './sceneLayout';
import type { KuraStoreState, SceneSnapshot } from './storeTypes';

/** Lo que hace falta de una escena para saber de quién es cada hueco. */
type HoleScene = Pick<KuraStoreState, 'objects' | 'layout' | 'printerProfile' | 'customBedDimensions' | 'plates' | 'activePlateId'>;

export interface HoleKeeper {
  /** Tras pasar de `prev` a `state`: los objetos ya resueltos, o null si no hay nada que cambiar. */
  after: (prev: KuraStoreState, state: KuraStoreState) => SceneObject[] | null;
  /** Al soltar un arrastre que empezó en `start`: decide de quién es cada hueco donde quedó. */
  drop: (start: readonly SceneObject[], state: KuraStoreState) => SceneObject[];
  /** Corre `write` sin tocar los huecos: la escena que escribe ya está resuelta. */
  restore: <T>(write: () => T) => T;
}

const layoutOf = (scene: { layout?: KuraStoreState['layout'] }) => scene.layout ?? DEFAULT_LAYOUT;

export function createHoleKeeper(dragStart: () => SceneSnapshot | null): HoleKeeper {
  let restoring = false;

  return {
    after: (prev, state) => {
      // Cambiar de modo no es editar: las poses de los huecos ya vienen de su pieza (`switchLayoutPatches`).
      if (restoring || state.objects === prev.objects || layoutOf(state) !== layoutOf(prev) || !state.printerProfile) return null;
      const start = dragStart();
      const rule = { layout: layoutOf(state), ctx: layoutContextOf(state) };
      const next = start
        ? settleHoles(start.objects, state.objects, { ...rule, lastFrame: prev.objects })
        : settleHoles(prev.objects, state.objects, rule);
      return next === state.objects ? null : next;
    },

    drop: (start, state) => {
      if (!state.printerProfile) return state.objects;
      // Los huecos que iban con su pieza ya se movieron: aquí solo se decide y se calcula su lugar.
      return settleHoles(start, state.objects, { layout: layoutOf(state), ctx: layoutContextOf(state) });
    },

    restore: (write) => {
      const outer = restoring;
      restoring = true;
      try {
        return write();
      } finally {
        restoring = outer;
      }
    },
  };
}

/**
 * Los objetos de una escena que viene de un archivo, con la pieza de cada hueco; los mismos si ya se sabía. Es la misma
 * escena guardada: recuperarla no la da por modificada.
 */
export function withHoleOwners(scene: HoleScene): SceneObject[] {
  const owned = recoverOwners(scene.objects, layoutOf(scene), layoutContextOf(scene));
  if (owned !== scene.objects) shareSceneRevision(scene.objects, owned);
  return owned;
}
