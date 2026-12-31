/**
 * @file src/components/__tests__/toastBarRoom.test.tsx
 * @description La pila de avisos no tapa la barra flotante: conserva su lugar si no la toca, baja compacta hasta el
 * Consejo si ahí cabe y, si no, sube sobre la barra. En Foco respeta también el alto disponible.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BAR_ROOM_GAP_PX, placeStackAroundBar, useToastBarRoom } from '../useToastBarRoom';

const rect = (left: number, top: number, right: number, bottom: number) =>
  ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

/** Medidas reales a 1280×720: visor de y 52 a 647, Consejo desde 526, pila a 148 px del fondo. */
function escena({ barTop, normal, compact, foco = false }: { barTop: number; normal: number; compact: number; foco?: boolean }) {
  document.body.innerHTML = `<div ${foco ? 'data-foco' : ''}><main class="kura-viewport-wrap"><div class="kura-hud-top-stack"></div>
    <div class="kura-floating-bar" data-placed="true" data-busy="false" data-offscreen="false"></div>
    <div class="kura-protip-wrap"></div><div class="kura-toast-stack"></div></main></div>`;
  const q = (s: string) => document.querySelector<HTMLElement>(s)!;
  const zone = q('.kura-viewport-wrap');
  const stack = q('.kura-toast-stack');
  const bar = q('.kura-floating-bar');
  zone.getBoundingClientRect = () => rect(344, 52, 984, 647);
  q('.kura-hud-top-stack').getBoundingClientRect = () => rect(356, 64, 972, 106);
  q('.kura-protip-wrap').getBoundingClientRect = () => rect(356, 526, 972, 560);
  bar.getBoundingClientRect = () => rect(559, barTop, 769, barTop + 40);
  stack.getBoundingClientRect = () => {
    const bottom = 647 - (parseFloat(stack.style.getPropertyValue('--kura-toast-bar-bottom')) || 148);
    return rect(356, bottom - (stack.dataset.barRoom ? compact : normal), 684, bottom);
  };
  return { zone, stack, bar };
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('placeStackAroundBar', () => {
  it('sin tocar la barra conserva su lugar', () => {
    const { stack, zone } = escena({ barTop: 181, normal: 88, compact: 72 });
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBeUndefined();
  });

  it('dos avisos de una línea bajan compactos entre la barra y el Consejo', () => {
    const { stack, zone } = escena({ barTop: 400, normal: 88, compact: 72 });
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBe('low');
    expect(stack.getBoundingClientRect().bottom).toBe(526 - BAR_ROOM_GAP_PX);
    expect(stack.getBoundingClientRect().top).toBeGreaterThan(440);
  });

  it('si no caben abajo suben sobre la barra, y vuelven a su lugar cuando la barra se va', () => {
    const { stack, zone, bar } = escena({ barTop: 400, normal: 150, compact: 130 });
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBe('high');
    expect(stack.getBoundingClientRect().bottom).toBe(400 - BAR_ROOM_GAP_PX);
    bar.dataset.busy = 'true';
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBeUndefined();
    expect(stack.style.getPropertyValue('--kura-toast-bar-bottom')).toBe('');
  });

  it('sin sitio arriba ni abajo se queda abajo', () => {
    const { stack, zone } = escena({ barTop: 200, normal: 330, compact: 300 });
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBe('low');
  });

  it('en Foco sube cuando la barra queda junto al Consejo y limpia las medidas al ocultarse', () => {
    const { stack, zone, bar } = escena({ barTop: 400, normal: 142, compact: 130, foco: true });
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBe('high');
    expect(stack.getBoundingClientRect().bottom).toBe(400 - BAR_ROOM_GAP_PX);
    expect(stack.style.getPropertyValue('--foco-toast-height')).toBe('282px');
    bar.dataset.offscreen = 'true';
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBeUndefined();
    expect(stack.style.getPropertyValue('--foco-toast-height')).toBe('');
    expect(stack.style.getPropertyValue('--kura-toast-bar-bottom')).toBe('');
  });

  it('en Foco limita la pila al hueco inferior si es el mayor', () => {
    const { stack, zone } = escena({ barTop: 200, normal: 330, compact: 300, foco: true });
    placeStackAroundBar(stack, zone);
    expect(stack.dataset.barRoom).toBe('low');
    expect(stack.style.getPropertyValue('--foco-toast-height')).toBe('274px');
    expect(stack.getBoundingClientRect().bottom).toBe(526 - BAR_ROOM_GAP_PX);
  });

  it('en Foco volver a medir los mismos avisos conserva el desplazamiento de la pila', () => {
    const { stack, zone } = escena({ barTop: 200, normal: 330, compact: 300, foco: true });
    placeStackAroundBar(stack, zone);
    // Como el navegador: sin altura reservada la pila cabe entera y el desplazamiento se pierde.
    let scrolled = 0;
    const room = () => Math.max(0, 300 - (parseFloat(stack.style.getPropertyValue('--foco-toast-height')) || 300));
    Object.defineProperty(stack, 'scrollTop', {
      get: () => (scrolled = Math.min(scrolled, room())),
      set: (value: number) => { scrolled = Math.min(value, room()); },
    });
    const measure = stack.getBoundingClientRect.bind(stack);
    stack.getBoundingClientRect = () => { void stack.scrollTop; return measure(); };
    stack.scrollTop = 20;
    placeStackAroundBar(stack, zone);
    expect(stack.scrollTop).toBe(20);
  });
});

describe('useToastBarRoom', () => {
  const frame = () => new Promise((r) => setTimeout(r, 60));

  it('vuelve a medir si la barra se mueve o cambia de estado, no si reescribe los mismos valores', async () => {
    const { stack, bar } = escena({ barTop: 400, normal: 88, compact: 72 });
    bar.style.transform = 'translate(10px, 20px)';
    let measures = 0;
    const measure = stack.getBoundingClientRect.bind(stack);
    stack.getBoundingClientRect = () => { measures += 1; return measure(); };
    renderHook(() => useToastBarRoom({ current: stack }, true));
    await frame();
    measures = 0;
    // Lo que hace el seguidor de la barra en cada cuadro que dibuja el visor.
    bar.style.transform = 'translate(10px, 20px)';
    bar.dataset.offscreen = 'false';
    await frame();
    expect(measures).toBe(0);
    bar.style.transform = 'translate(12px, 20px)';
    await frame();
    expect(measures).toBeGreaterThan(0);
    bar.dataset.busy = 'true';
    await frame();
    expect(stack.dataset.barRoom).toBeUndefined();
  });
});
