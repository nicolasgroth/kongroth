/**
 * @file src/components/__tests__/shortcutFields.test.tsx
 * @description Atajos con el foco en un campo, sobre los paneles reales: X apaga la Vista de corte desde su orientación,
 * su deslizador y su casilla, y ninguna otra tecla se cuela; F8 cambia la disposición una vez desde los campos de número
 * de un grupo, de Comprobar encaje y de Orientar, sin aplicar nada ni perder lo escrito, y no desde un nombre.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocoLayout } from '../../store/focoLayout';
import { resolveShortcut } from '../../store/keyboardShortcuts';
import { useKuraStore } from '../../store/useKuraStore';
import { fakeBox } from '../../test/fakeObjects';
import { SectionViewControl } from '../modules/sectionView/SectionViewControl';
import { RightInspector } from '../RightInspector';
import { dispatchShortcut, readShortcutContext } from '../shell/dispatchShortcut';

const store = () => useKuraStore.getState();
/** Como `App`: resuelve y despacha cada tecla que llega a la ventana. */
const onKey = (e: KeyboardEvent) => {
  const { action, preventDefault } = resolveShortcut(e, readShortcutContext(e.target));
  if (preventDefault) e.preventDefault();
  if (action) dispatchShortcut(action, e, { revealRightSheet: () => undefined, requestPrecision: () => undefined });
};
/** Pulsa `key` en el campo enfocado; `true` si el navegador puede seguir con la suya. */
const press = (el: Element, key: string, over: KeyboardEventInit = {}) => {
  act(() => (el as HTMLElement).focus());
  return fireEvent.keyDown(el, { key, ...over });
};
const switches = vi.fn();
let stop = () => {};

beforeEach(() => {
  useKuraStore.setState({
    language: 'es', objects: [fakeBox('a', 'A'), { ...fakeBox('b', 'B'), position: [40, 0, 0] }], selectedIds: ['a'], groups: [], past: [], future: [],
    activeAction: null, activeDialog: null, commandPaletteOpen: false, rightCollapsed: false, layout: 'print',
  } as never);
  useFocoLayout.setState({ enabled: false });
  switches.mockClear();
  stop = useFocoLayout.subscribe((now, before) => { if (now.enabled !== before.enabled) switches(); });
  window.addEventListener('keydown', onKey);
});
afterEach(() => {
  window.removeEventListener('keydown', onKey);
  stop();
  cleanup();
  useFocoLayout.setState(useFocoLayout.getInitialState());
  useKuraStore.setState(useKuraStore.getInitialState());
});

describe('X con el foco en el panel de la Vista de corte', () => {
  const open = () => {
    render(<><SectionViewControl language="es" /><input aria-label="Nombre" /><input aria-label="Otro" type="range" /></>);
    act(() => screen.getByRole('button', { name: /corte/i }).click());
    expect(store().sectionPlane.enabled).toBe(true);
  };
  const fields = {
    'una orientación': () => document.querySelector('input[name="kura-section-orientation"]')!,
    'el deslizador del panel': () => screen.getByTestId('section-position-slider'),
    'el deslizador de la barra': () => document.querySelector('.kura-viewbar-range input')!,
    'la casilla de relleno': () => screen.getByTestId('section-fill'),
  };

  it.each(Object.entries(fields))('desde %s la apaga y deja el foco en su botón', (_name, field) => {
    open();
    press(field(), 'x');
    expect(store().sectionPlane.enabled).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /corte/i }));
  });

  it.each(Object.entries(fields))('desde %s, las flechas, Espacio y las demás letras siguen siendo del control', (_name, field) => {
    open();
    const { objects, past } = store();
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' ', 'Tab', 'm', 'b', 'Delete']) expect(press(field(), key)).toBe(true);
    for (const over of [{ ctrlKey: true }, { altKey: true }, { shiftKey: true }]) press(field(), 'x', over);
    expect(store().sectionPlane.enabled).toBe(true);
    expect(store().objects).toBe(objects);
    expect(store().past).toBe(past);
  });

  it('no desde un campo de texto, otro deslizador, ni con un diálogo o la paleta abiertos', () => {
    open();
    press(screen.getByLabelText('Nombre'), 'x');
    press(screen.getByLabelText('Otro'), 'x');
    for (const blocked of [{ activeDialog: 'shortcuts' }, { commandPaletteOpen: true }]) {
      act(() => useKuraStore.setState(blocked as never));
      press(fields['la casilla de relleno'](), 'x');
      act(() => useKuraStore.setState({ activeDialog: null, commandPaletteOpen: false }));
    }
    expect(store().sectionPlane.enabled).toBe(true);
  });

  it('desde el visor la apaga sin mover el foco', () => {
    open();
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    fireEvent.keyDown(document.body, { key: 'x' });
    expect(store().sectionPlane.enabled).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('F8 desde un campo de número', () => {
  const group = ['Mover (mm) X', 'Mover (mm) Y', 'Mover (mm) Z', /Girar|Rotar/, /Escala/] as const;
  const showGroup = () => {
    act(() => useKuraStore.setState({ selectedIds: ['a', 'b'] }));
    render(<RightInspector />);
  };
  const field = (name: string | RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });

  /** Escribe un número, pulsa F8 dos veces y comprueba que solo cambió la disposición. */
  const check = (find: () => HTMLInputElement, text = '12,5') => {
    const { objects, past, selectedIds } = store();
    fireEvent.change(find(), { target: { value: text } });
    press(find(), 'x');
    expect(switches).not.toHaveBeenCalled();
    press(find(), 'F8');
    press(document.body, 'F8', { repeat: true });
    expect(switches).toHaveBeenCalledTimes(1);
    expect(useFocoLayout.getState().enabled).toBe(true);
    fireEvent.keyDown(document.body, { key: 'F8' });
    expect(switches).toHaveBeenCalledTimes(2);
    expect(find().value).toBe(text);
    expect(store().objects).toBe(objects);
    expect(store().past).toBe(past);
    expect(store().selectedIds).toEqual(selectedIds);
  };

  it.each(group)('grupo, «%s»: cambia una vez, sin aplicar y sin perder lo escrito', (name) => {
    showGroup();
    check(() => field(name));
  });

  it('holgura de Comprobar encaje', () => {
    const checkFit = vi.fn();
    act(() => useKuraStore.setState({ selectedIds: ['a', 'b'], activeAction: 'fitCheck', checkFit } as never));
    render(<RightInspector />);
    check(() => field(/holgura/i));
    expect(checkFit).not.toHaveBeenCalled();
  });

  it('ángulo de Orientar: se confirma como al salir del campo, una sola vez', () => {
    const analyzeOrient = vi.fn(async () => null);
    act(() => useKuraStore.setState({ activeAction: 'orient', analyzeOrient } as never));
    render(<RightInspector />);
    analyzeOrient.mockClear();
    check(() => screen.getByTestId<HTMLInputElement>('orient-angle'), '52,5');
    expect(analyzeOrient.mock.calls).toEqual([['a', 52.5]]);
  });

  it('desde el nombre de un grupo no hace nada', () => {
    act(() => useKuraStore.setState((s) => ({ groups: [{ id: 'g', name: 'Caja', visible: true, locked: false, collapsed: false }], objects: s.objects.map((o) => ({ ...o, groupRef: 'g' })) })));
    showGroup();
    press(field(/nombre/i), 'F8');
    expect(switches).not.toHaveBeenCalled();
  });
});
