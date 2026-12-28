/**
 * @file src/components/__tests__/toastPrintOnlyAction.test.tsx
 * @description «Enderezar» solo sirve en la vista Imprimir: en Armado, el aviso a la vista y Mensajes lo muestran apagado
 * con el mismo motivo, pulsarlo no gasta el aviso, y al volver a Imprimir funciona. Con todo ya girado a mano también se
 * apaga, con el motivo que ya daba Mensajes.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ImportedPart } from '../../engine';
import { t, type TranslationKey } from '../../i18n';
import { reportImportSummary } from '../../store/importResultNotices';
import { useKuraStore } from '../../store/useKuraStore';
import { fakeBox } from '../../test/fakeObjects';
import { ToastCenter } from '../ToastCenter';
import { ToastStack } from '../ToastStack';

const PRINT_ONLY = t('es', 'viewMode.reason.printOnly');
const STALE = t('es', 'ux7.toast.stale');
const store = () => useKuraStore.getState();
const rotations = () => store().objects.map((o) => o.rotation[0]);

const inToast = () => within(document.querySelector<HTMLElement>('.kura-toast')!).getByRole('button', { name: 'Enderezar' });
const inMessages = () => within(document.querySelector<HTMLElement>('.kura-toast-center-panel')!).getByRole('button', { name: 'Enderezar' });
const reasonOf = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent;
const view = (layout: 'print' | 'assembly') => act(() => useKuraStore.setState({ layout }));

beforeEach(() => {
  const object = fakeBox('a', 'torre');
  useKuraStore.setState({ objects: [object], past: [], future: [], layout: 'print', language: 'es', toastHistory: [], toasts: [], busyOperation: null } as never);
  const part = {} as ImportedPart;
  const deps = { tr: (key: TranslationKey, params?: Record<string, string | number>) => t('es', key, params), language: 'es' as const, addToast: store().addToast, straighten: store().straightenImported };
  reportImportSummary([{ object, part, fileName: 'torre.obj' }], [{ fileName: 'torre.obj', assumedUpAxis: 'y', parts: [part] }], deps, null);
  render(<><ToastStack /><ToastCenter /></>);
  act(() => document.querySelector<HTMLElement>('[data-bucket="info"]')!.click());
});
afterEach(cleanup);

describe('«Enderezar» fuera de la vista Imprimir', () => {
  it('en Imprimir está encendido, sin motivo, en el aviso y en Mensajes', () => {
    for (const button of [inToast(), inMessages()]) {
      expect(button.getAttribute('aria-disabled')).toBeNull();
      expect(button).toHaveProperty('disabled', false);
    }
    expect(screen.queryByText(PRINT_ONLY)).toBeNull();
  });

  it.each([['el aviso', inToast], ['Mensajes', inMessages]])('en Armado, %s lo apaga con su motivo a la vista; pulsarlo no gasta nada y en Imprimir endereza', (_where, button) => {
    view('assembly');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(reasonOf(button())).toBe(PRINT_ONLY);
    // Conserva el foco: con el teclado se llega a él y se lee por qué está apagado.
    button().focus();
    expect(document.activeElement).toBe(button());

    const { toasts, toastHistory } = store();
    fireEvent.click(button());
    expect(store().toasts).toBe(toasts);
    expect(store().toastHistory).toBe(toastHistory);
    expect(rotations()).toEqual([0]);

    view('print');
    expect(button().getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(button());
    expect(rotations()[0]).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('con todo ya girado a mano, el aviso y Mensajes lo apagan con el mismo motivo', () => {
    act(() => useKuraStore.setState((s) => ({ objects: s.objects.map((o) => ({ ...o, rotation: [1, 0, 0] as typeof o.rotation })) })));
    for (const button of [inToast(), inMessages()]) {
      expect(button).toHaveProperty('disabled', true);
      expect(reasonOf(button)).toBe(STALE);
    }
  });
});
