/**
 * @file src/components/useToastBarRoom.ts
 * @description Despeje entre la pila de avisos del visor y la barra flotante de acciones del objeto seleccionado: la
 * que se mueve es la pila, nunca la barra. Si en su lugar habitual la tapa, primero se compacta y baja hasta el
 * Consejo (`data-bar-room="low"`); si aun así no cabe (textos de varias líneas), sube por encima de la barra
 * (`"high"`). Los estilos de ambos lugares están en `toastZone.css`. En Foco la pila tiene además un alto máximo y se
 * desplaza por dentro: medirla de nuevo conserva lo desplazado.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { useEffect, type RefObject } from 'react';

/** Holgura entre la pila compacta y el Consejo, y entre la pila subida y la barra (px). */
export const BAR_ROOM_GAP_PX = 6;
/** Separación mínima para dar por libre la barra (px). */
const CLEAR_PX = 2;
const BAR_SELECTOR = '.kura-floating-bar';
const TIP_SELECTOR = '.kura-protip-wrap';
const TOP_SELECTOR = '.kura-hud-top-stack';

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

const touches = (a: Box, b: Box) =>
  a.left < b.right + CLEAR_PX && a.right > b.left - CLEAR_PX && a.top < b.bottom + CLEAR_PX && a.bottom > b.top - CLEAR_PX;

/** La barra oculta (arrastrando, fuera de vista o sin colocar) no se puede tapar. */
const barIsShown = (bar: HTMLElement) =>
  bar.dataset.placed === 'true' && bar.dataset.busy !== 'true' && bar.dataset.offscreen !== 'true';

/** Lo que la barra tiene escrito y decide el lugar de la pila. */
const barState = ({ style, dataset }: HTMLElement) => [style.transform, dataset.placed, dataset.busy, dataset.offscreen].join('|');

/** Prueba los lugares de la pila en orden de preferencia y deja puesto el primero que no toca la barra. */
export function placeStackAroundBar(stack: HTMLElement, zone: HTMLElement): void {
  // Para medirla se le quita el alto máximo; si así cabe entera, el navegador la devuelve al inicio.
  const { scrollTop } = stack;
  findPlace(stack, zone);
  if (stack.scrollTop !== scrollTop) stack.scrollTop = scrollTop;
}

function findPlace(stack: HTMLElement, zone: HTMLElement): void {
  delete stack.dataset.barRoom;
  stack.style.removeProperty('--kura-toast-bar-bottom');
  stack.style.removeProperty('--foco-toast-height');
  const bar = zone.querySelector<HTMLElement>(BAR_SELECTOR);
  if (!bar || !barIsShown(bar)) return;
  const barBox = bar.getBoundingClientRect();
  const normal = stack.getBoundingClientRect();
  if (!touches(normal, barBox)) return;

  const viewport = zone.getBoundingClientRect();
  const floor = viewport.bottom;
  const place = (room: 'low' | 'high', bottom: number | null) => {
    stack.dataset.barRoom = room;
    if (bottom === null) stack.style.removeProperty('--kura-toast-bar-bottom');
    else stack.style.setProperty('--kura-toast-bar-bottom', `${Math.ceil(bottom)}px`);
    return stack.getBoundingClientRect();
  };
  const tip = zone.querySelector(TIP_SELECTOR)?.getBoundingClientRect();
  const low = tip && tip.height > 0 ? floor - tip.top + BAR_ROOM_GAP_PX : null;
  const ceiling = zone.querySelector(TOP_SELECTOR)?.getBoundingClientRect().bottom ?? 0;
  if (zone.closest('[data-foco]')) {
    // En Foco la pila puede desplazarse por dentro. Si no cabe entera entre
    // la barra y el Consejo, reservamos el mayor de los dos huecos reales.
    const top = Math.max(viewport.top, ceiling) + BAR_ROOM_GAP_PX;
    const bottom = low === null ? normal.bottom : floor - low;
    const above = Math.min(bottom, barBox.top - BAR_ROOM_GAP_PX) - top;
    const below = bottom - Math.max(top, barBox.bottom + BAR_ROOM_GAP_PX);
    const useAbove = below < normal.height && above > below;
    const height = Math.max(0, Math.floor(useAbove ? above : below));
    stack.style.setProperty('--foco-toast-height', height + 'px');
    place(useAbove ? 'high' : 'low', floor - (useAbove ? top + above : bottom));
    return;
  }
  if (!touches(place('low', low), barBox)) return;
  // Sin sitio en ningún lado se queda abajo: es donde menos tapa.
  if (place('high', floor - barBox.top + BAR_ROOM_GAP_PX).top < ceiling) place('low', low);
}

export function useToastBarRoom(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const stack = ref.current;
    const zone = stack?.closest<HTMLElement>('.kura-viewport-wrap');
    if (!active || !stack || !zone) return undefined;
    let frame = 0;
    const schedule = () => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        placeStackAroundBar(stack, zone);
      });
    };
    placeStackAroundBar(stack, zone);
    // La barra se mueve sin React (`style.transform` y `data-*`), y aparece o se va con la selección.
    // El seguidor de la barra reescribe los mismos valores en cada cuadro que dibuja el visor: eso no es moverse, y volver
    // a medir entonces cortaría el desplazamiento de la rueda.
    let watched: HTMLElement | null = null;
    let seen = '';
    const barMoves = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
      const now = watched ? barState(watched) : '';
      if (now === seen) return;
      seen = now;
      schedule();
    });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    const watchBar = () => {
      const bar = zone.querySelector<HTMLElement>(BAR_SELECTOR);
      if (bar === watched) return;
      barMoves?.disconnect();
      if (watched) resize?.unobserve(watched);
      watched = bar;
      seen = bar ? barState(bar) : '';
      if (bar) barMoves?.observe(bar, { attributes: true, attributeFilter: ['style', 'data-busy', 'data-offscreen', 'data-placed'] });
      if (bar) resize?.observe(bar);
      schedule();
    };
    watchBar();
    const tree = typeof MutationObserver === 'undefined' ? null : new MutationObserver(watchBar);
    tree?.observe(zone, { childList: true, subtree: true });
    resize?.observe(stack);
    resize?.observe(zone);
    // F8 puede cambiar de disposición sin desmontar los avisos. El Consejo y
    // el pie pueden cambiar de altura aunque el tamaño del visor sea el mismo.
    zone.querySelectorAll(TOP_SELECTOR + ', ' + TIP_SELECTOR + ', .kura-hud-bottom')
      .forEach(element => resize?.observe(element));
    // La entrada del aviso es animada: se vuelve a medir en su posición final.
    stack.addEventListener('animationend', schedule);
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      barMoves?.disconnect();
      tree?.disconnect();
      resize?.disconnect();
      stack.removeEventListener('animationend', schedule);
      delete stack.dataset.barRoom;
      stack.style.removeProperty('--kura-toast-bar-bottom');
      stack.style.removeProperty('--foco-toast-height');
    };
  }, [ref, active]);
}
