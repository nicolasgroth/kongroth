/**
 * @file src/components/viewport/__tests__/viewportRest.test.ts
 * @description Cuándo descansa el visor: medio segundo después del último cambio, tras al menos dos dibujos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { expect, it } from 'vitest';
import { AWAKE_MS, ViewportRest } from '../viewportRest';

/** Dibuja cada `step` ms mientras el visor lo pida; devuelve las horas de cada dibujo. */
function run(rest: ViewportRest, from: number, step: number): number[] {
  const draws: number[] = [];
  let now = from;
  do {
    draws.push(now);
    if (!rest.drawing(now)) return draws;
    now += step;
  } while (draws.length < 1000);
  throw new Error('no descansó');
}

it('con tarjeta sigue medio segundo y el último dibujo cae después de ese plazo', () => {
  const rest = new ViewportRest();
  rest.wake(1000);
  const draws = run(rest, 1000, 16);
  expect(draws.at(-1)).toBeGreaterThanOrEqual(1000 + AWAKE_MS);
  expect(draws.at(-1)).toBeLessThan(1000 + AWAKE_MS + 16);
});

it('sin tarjeta, con dibujos de 1,8 s, hace dos y descansa', () => {
  const rest = new ViewportRest();
  rest.wake(0);
  expect(run(rest, 0, 1800)).toHaveLength(2);
});

it('un cambio mientras dibuja vuelve a contar desde ahí', () => {
  const rest = new ViewportRest();
  rest.wake(0);
  expect(rest.drawing(0)).toBe(true);
  rest.wake(490);
  expect(rest.drawing(900)).toBe(true);
  expect(rest.drawing(990)).toBe(false);
});

it('un dibujo que pidió otro cuenta como actividad: la escena cambió', () => {
  const rest = new ViewportRest();
  rest.wake(0);
  run(rest, 0, 16);
  const draws = run(rest, 5000, 16);
  expect(draws.at(-1)).toBeGreaterThanOrEqual(5000 + AWAKE_MS);
});

it('sigue descansando hasta el primer dibujo, aunque ya lo hayan despertado', () => {
  const rest = new ViewportRest();
  rest.wake(0);
  expect(rest.resting).toBe(true);
  rest.drawing(0);
  expect(rest.resting).toBe(false);
  run(rest, 10, 16);
  expect(rest.resting).toBe(true);
});
