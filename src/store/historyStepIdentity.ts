/**
 * @file src/store/historyStepIdentity.ts
 * @description Identidad de un paso del historial. Deshacer y rehacer cambian la instantánea que lo guarda, así que ni la
 * referencia ni la cantidad de pasos dicen si «este paso» sigue aplicado: la identidad acompaña al paso en ese cambio
 * y recuerda si está deshecho. La usan el «Deshacer» de los avisos y los paneles que muestran un resultado aplicado. Vive solo en
 * memoria (muere con el paso, sin retener la escena) y no entra en el `.kongroth`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { HistoryStep } from './historySteps';

export interface StepIdentity {
  /**
   * El paso se deshizo y no se ha rehecho. Uno que salió del historial por el tope de memoria sigue aplicado: su
   * cambio está en la escena aunque ya no se pueda deshacer.
   */
  readonly undone: boolean;
}

const identities = new WeakMap<HistoryStep, { undone: boolean }>();

function identityOf(step: HistoryStep): { undone: boolean } {
  let identity = identities.get(step);
  if (!identity) {
    identity = { undone: false };
    identities.set(step, identity);
  }
  return identity;
}

export const stepIdentity = (step: HistoryStep): StepIdentity => identityOf(step);

/** Al deshacer o rehacer, `to` guarda el mismo paso que `from` (con un trazo de pintura son el mismo objeto). */
export function carryStepIdentity(from: HistoryStep, to: HistoryStep, undone: boolean): void {
  const identity = identityOf(from);
  identity.undone = undone;
  identities.set(to, identity);
}

/** El paso es el último del historial: deshacer lo revierte a él y a ningún otro. */
export function isLastStep(past: readonly HistoryStep[], identity: StepIdentity): boolean {
  const last = past.at(-1);
  return last !== undefined && identities.get(last) === identity;
}

/** El paso sigue en el historial, aplicado o deshecho: todavía se puede deshacer o rehacer. */
export function isStepKept({ past, future }: { past: readonly HistoryStep[]; future: readonly HistoryStep[] }, identity: StepIdentity): boolean {
  const same = (step: HistoryStep) => identities.get(step) === identity;
  return past.some(same) || future.some(same);
}

/** Quien llama a una operación que registra un paso puede recibirlo, para atar a él su aviso o su panel. */
export interface StepListener {
  onStep?: (step: HistoryStep) => void;
}

/** Oyente que guarda el paso que registre la operación a la que se le pasa (`null` si no registró ninguno). */
export function catchStep(): Required<StepListener> & { readonly step: HistoryStep | null } {
  let step: HistoryStep | null = null;
  return {
    get step() {
      return step;
    },
    onStep: (made) => {
      step = made;
    },
  };
}
