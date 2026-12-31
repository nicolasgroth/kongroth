/**
 * @file src/store/__tests__/mensajesPorPaso.store.test.ts
 * @description Repetir una operación conserva en Mensajes el mensaje de cada paso que sigue en el historial, con su
 * «Deshacer», que se enciende cuando el paso vuelve a ser el último. Los repetidos sin un paso propio siguen subiendo
 * sin duplicarse, y el tope del histórico se respeta.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { addBox, resetStore, store } from './storeTestUtils';
import { t } from '../../i18n';
import { indexObjects, toastActionBlock } from '../toastActionState';
import { TOAST_HISTORY_MAX } from '../toastCenter';

const MIRRORED = t('es', 'toast.mirrored', { axis: 'X' });
const mirrored = () => store().toastHistory.filter((x) => x.text === MIRRORED);
/** Estado del «Deshacer» de cada espejado, del más antiguo al más nuevo (`null` = se puede usar). */
const undoStates = () => mirrored().map((x) => toastActionBlock(x.actions![0], Boolean(x.applied), indexObjects(store().objects)));
const undoFrom = (index: number) => {
  const entry = mirrored()[index];
  store().runToastAction(entry.id, entry.actions![0]);
};

let id = '';
beforeEach(async () => {
  await resetStore();
  store().resetMessages();
  id = (await addBox(10, [0, 0, 0], { name: 'A' })).id;
});

describe('un mensaje por paso', () => {
  it('Espejar X dos veces y deshacer desde el aviso: el primero sigue y su «Deshacer» se enciende', () => {
    store().mirrorObject(id, 'x');
    const steps = store().past.length;
    store().mirrorObject(id, 'x');
    expect(undoStates()).toEqual(['stale', null]);
    undoFrom(1);
    expect(undoStates()).toEqual([null, 'applied']);
    undoFrom(0);
    expect(store().past).toHaveLength(steps - 1);
    expect(undoStates()).toEqual(['applied', 'applied']);
  });

  it('un paso que sale del historial al hacer otro igual no deja su mensaje repetido', () => {
    store().mirrorObject(id, 'x');
    store().mirrorObject(id, 'x');
    store().undo();
    store().mirrorObject(id, 'x');
    expect(undoStates()).toEqual(['stale', null]);
  });

  it('el mismo paso avisado dos veces deja un solo mensaje', () => {
    store().mirrorObject(id, 'x');
    store().addResultToast(MIRRORED, store().past.at(-1)!);
    expect(undoStates()).toEqual([null]);
  });

  it('un mensaje repetido sin un paso propio sube sin duplicarse', () => {
    store().addToast('Repetido', 'info');
    store().addToast('Otro', 'info');
    store().addToast('Repetido', 'info');
    expect(store().toastHistory.slice(-2).map((x) => x.text)).toEqual(['Otro', 'Repetido']);
    expect(store().toastHistory.filter((x) => x.text === 'Repetido')).toHaveLength(1);
  });

  it('el tope del histórico se respeta', () => {
    for (let i = 0; i < TOAST_HISTORY_MAX + 5; i += 1) store().mirrorObject(id, 'x');
    expect(store().toastHistory).toHaveLength(TOAST_HISTORY_MAX);
    expect(undoStates().at(-1)).toBeNull();
  });
});
