/**
 * @file src/components/__tests__/toastStackScroll.test.tsx
 * @description La pila de avisos desplazada vuelve al inicio solo cuando llega un aviso nuevo, no al cerrar uno ni cuando
 * caduca.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { useKuraStore } from '../../store/useKuraStore';
import { ToastStack } from '../ToastStack';

const ui = () => useKuraStore.getState();
const stack = () => document.querySelector<HTMLElement>('.kura-toast-stack')!;

beforeEach(() => {
  useKuraStore.setState({ language: 'es', toasts: [], toastHistory: [], objects: [], past: [], future: [] } as never);
  render(<ToastStack />);
  act(() => { ui().addToast('Primero', 'error'); ui().addToast('Segundo', 'error'); });
  expect(ui().toasts).toHaveLength(2);
  stack().scrollTop = 40;
});
afterEach(cleanup);

it.each(['dismissToast', 'expireToast'] as const)('con %s sobre el más nuevo conserva el lugar', (close) => {
  act(() => ui()[close](ui().toasts.at(-1)!.id));
  expect(ui().toasts.map((x) => x.text)).toEqual(['Primero']);
  expect(stack().scrollTop).toBe(40);
});

it('con un aviso nuevo vuelve al inicio, donde sale', () => {
  act(() => ui().addToast('Tercero', 'error'));
  expect(stack().scrollTop).toBe(0);
});
