/**
 * @file src/components/__tests__/helpTooltipEscape.test.tsx
 * @description QA28-5 (Historial): un tooltip cuyo control ya perdió el foco o el cursor (cierre pendiente) o que ya no
 * está en el documento se oculta sin consumir el Escape, que llega al menú o lista que lo necesita; un tooltip vigente
 * lo sigue consumiendo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useKuraStore } from '../../store/useKuraStore';
import { HelpTooltipLayer } from '../shell/HelpTooltipLayer';

afterEach(() => { cleanup(); vi.useRealTimers(); });
beforeEach(() => useKuraStore.setState({ language: 'es' } as never));

const ui = (conBoton: boolean) => (
  <>
    <HelpTooltipLayer />
    {conBoton && <button type="button" data-help-note="Nota del botón" data-help-heading="Botón">Botón</button>}
    {conBoton && <button type="button" data-help-note="Nota del otro" data-help-heading="Otro">Otro</button>}
    <ul role="listbox" aria-label="Lista" tabIndex={0}><li role="option" aria-selected="true">Uno</li></ul>
  </>
);
const mount = () => render(ui(true));
const tip = () => document.getElementById('kura-help-tooltip');
const escapeSeenByList = () => {
  const seen = vi.fn();
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') seen(); };
  document.addEventListener('keydown', onKey);
  const list = screen.getByRole('listbox');
  const ev = fireEvent.keyDown(list, { key: 'Escape' });
  document.removeEventListener('keydown', onKey);
  return { reached: seen.mock.calls.length === 1, notPrevented: ev };
};

async function showTooltip(button: HTMLElement) {
  fireEvent.pointerOver(button, { pointerType: 'mouse' });
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  expect(tip()).not.toBeNull();
}

describe('Escape y tooltip (QA28-5)', () => {
  it('con el cierre del tooltip pendiente (el control ya perdió el cursor) el Escape llega a la lista', async () => {
    mount();
    const button = screen.getByRole('button', { name: 'Botón' });
    await showTooltip(button);
    fireEvent.pointerOut(button, { pointerType: 'mouse', relatedTarget: document.body });
    // Menos de 120 ms después, el tooltip sigue «mostrado» pero ya no tiene dueño vigente.
    const r = escapeSeenByList();
    expect(r.reached).toBe(true);
    expect(r.notPrevented).toBe(true);
    expect(tip()).toBeNull();
  });

  it('con el control desmontado (p. ej. al cambiar de idioma) el Escape llega a la lista', async () => {
    const view = mount();
    const button = screen.getByRole('button', { name: 'Botón' });
    await showTooltip(button);
    view.rerender(ui(false));
    const r = escapeSeenByList();
    expect(r.reached).toBe(true);
    expect(r.notPrevented).toBe(true);
  });

  it('un tooltip vigente sigue consumiendo el Escape', async () => {
    mount();
    await showTooltip(screen.getByRole('button', { name: 'Botón' }));
    const r = escapeSeenByList();
    expect(r.reached).toBe(false);
    expect(r.notPrevented).toBe(false);
    expect(tip()).toBeNull();
  });
});

describe('ayuda bajo el cursor quieto tras un Escape', () => {
  /** jsdom no tiene `PointerEvent`: se arma con un evento de ratón, que sí lleva las coordenadas. */
  const pointer = (type: string, target: Element, x: number, y: number) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerType', { value: 'mouse' });
    act(() => void target.dispatchEvent(event));
  };
  const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  /** jsdom no resuelve `:focus-visible`: el control responde que sí. */
  const tabTo = (button: HTMLElement) => {
    fireEvent.keyDown(document, { key: 'Tab' });
    const matches = button.matches.bind(button);
    vi.spyOn(button, 'matches').mockImplementation(((selector: string) => selector === ':focus-visible' || matches(selector)) as never);
    act(() => button.focus());
  };

  it('un control que aparece bajo el cursor no abre su ayuda, y el siguiente Escape llega a su destino', async () => {
    mount();
    const list = screen.getByRole('listbox');
    pointer('pointermove', list, 50, 50);
    expect(escapeSeenByList().reached).toBe(true);
    pointer('pointerover', screen.getByRole('button', { name: 'Botón' }), 50, 50);
    await wait();
    expect(tip()).toBeNull();
    expect(escapeSeenByList().reached).toBe(true);
  });

  it('al mover el puntero dentro del control la ayuda aparece, y Escape la cierra como siempre', async () => {
    mount();
    const button = screen.getByRole('button', { name: 'Botón' });
    pointer('pointermove', screen.getByRole('listbox'), 50, 50);
    escapeSeenByList();
    pointer('pointerover', button, 50, 50);
    // El navegador repite el movimiento con las mismas coordenadas al cambiar la pantalla: no cuenta.
    pointer('pointermove', button, 50, 50);
    await wait();
    expect(tip()).toBeNull();
    pointer('pointermove', button, 52, 50);
    await wait();
    expect(tip()).not.toBeNull();
    expect(escapeSeenByList().reached).toBe(false);
    expect(tip()).toBeNull();
    // Cerrada a propósito: moverse dentro del mismo control no la vuelve a abrir.
    pointer('pointermove', button, 54, 50);
    await wait();
    expect(tip()).toBeNull();
  });

  it('un Escape antes de que salga la ayuda la deja pendiente del próximo movimiento', async () => {
    mount();
    const button = screen.getByRole('button', { name: 'Botón' });
    pointer('pointermove', button, 50, 50);
    pointer('pointerover', button, 50, 50);
    expect(escapeSeenByList().reached).toBe(true);
    await wait();
    expect(tip()).toBeNull();
    pointer('pointermove', button, 51, 50);
    await wait();
    expect(tip()).not.toBeNull();
  });

  it('con el cursor quieto, Tab sigue abriendo la ayuda', async () => {
    mount();
    const button = screen.getByRole('button', { name: 'Botón' });
    pointer('pointermove', screen.getByRole('listbox'), 50, 50);
    escapeSeenByList();
    tabTo(button);
    await wait();
    expect(tip()).not.toBeNull();
  });

  it('que otro control pierda el foco no borra la espera: al mover el puntero la ayuda aparece', async () => {
    mount();
    const other = screen.getByRole('button', { name: 'Otro' });
    const button = screen.getByRole('button', { name: 'Botón' });
    act(() => other.focus());
    pointer('pointermove', screen.getByRole('listbox'), 50, 50);
    escapeSeenByList();
    pointer('pointerover', button, 50, 50);
    act(() => other.blur());
    pointer('pointermove', button, 52, 50);
    await wait();
    expect(tip()?.textContent).toContain('Nota del botón');
  });

  it('un control que aparece bajo el cursor quieto no deja pegada la ayuda de otro que ya perdió el foco', async () => {
    mount();
    const other = screen.getByRole('button', { name: 'Otro' });
    pointer('pointermove', screen.getByRole('listbox'), 50, 50);
    escapeSeenByList();
    tabTo(other);
    await wait();
    expect(tip()?.textContent).toContain('Nota del otro');
    act(() => other.blur());
    pointer('pointerover', screen.getByRole('button', { name: 'Botón' }), 50, 50);
    await wait();
    expect(tip()).toBeNull();
    expect(escapeSeenByList().reached).toBe(true);
  });
});
