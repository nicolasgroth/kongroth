/**
 * @file src/core/scene/__tests__/holeOwner.perf.test.ts
 * @description Tiempo de dejar cada hueco con su pieza, que corre en el hilo principal tras cada edición: 300 piezas con su
 * hueco movidas a la vez o traídas de un archivo, 300 huecos que no tocan nada y una pieza de 1 millón de triángulos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { SceneObject } from '../../../types/kura';
import { recoverOwners, settleHoles } from '../holeOwner';
import { cube } from './copyFixtures';

const rule = { layout: 'assembly' as const, ctx: { bed: { widthMm: 220, depthMm: 200 } } };
const PAIRS = 300;

/** 300 cubos en cuadrícula, cada uno con un hueco a la altura `y`. */
const pairs = (y: number): SceneObject[] => Array.from({ length: PAIRS }, (_, i) => {
  const [x, z] = [(i % 20) * 30, Math.floor(i / 20) * 30];
  return [cube(`p${i}`, 20, [x, 0, z]), cube(`h${i}`, 5, [x + 3, y, z], { role: 'negative' })];
}).flat();
const shifted = (o: SceneObject, by: number): SceneObject => ({ ...o, position: [o.position[0] + by, o.position[1], o.position[2]] });
const timed = <T,>(label: string, run: () => T) => {
  const t0 = performance.now();
  const value = run();
  const ms = performance.now() - t0;
  console.info(`[perf] ${label}: ${ms.toFixed(1)} ms`);
  return { value, ms };
};

describe('huecos sueltos (perf)', () => {
  it(`mover ${PAIRS} piezas con su hueco en menos de 30 ms, y recuperar de cuál es cada uno en menos de 60 ms`, () => {
    const scene = pairs(10);
    // La primera vez prepara 600 mallas distintas; después, solo se decide (deshacer en un proyecto reabierto).
    timed('recuperar por primera vez', () => recoverOwners(scene, 'assembly', rule.ctx));
    const opened = timed('recuperar', () => recoverOwners(scene, 'assembly', rule.ctx));
    expect(opened.value.filter((o) => o.holeOf)).toHaveLength(PAIRS);
    expect(opened.ms).toBeLessThan(60);
    const all = timed('mover todo', () => settleHoles(opened.value, opened.value.map((o) => shifted(o, 7)), rule));
    expect(all.ms).toBeLessThan(30);
    const only = timed('mover solo las piezas', () => settleHoles(opened.value, opened.value.map((o) => (o.holeOf ? o : shifted(o, 7))), rule));
    expect(only.value[1].position[0]).toBeCloseTo(10, 6);
    expect(only.ms).toBeLessThan(30);
  });

  it(`mover ${PAIRS} piezas y ${PAIRS} huecos en el aire en menos de 30 ms`, () => {
    const scene = settleHoles([], pairs(500), rule);
    const { value, ms } = timed('huecos en el aire', () => settleHoles(scene, scene.map((o) => shifted(o, 7)), rule));
    expect(value[1].holeOf).toBeNull();
    expect(ms).toBeLessThan(30);
  });

  it('el primer movimiento de una pieza de 1 millón de triángulos con su hueco en menos de 20 ms', () => {
    const piece = cube('p', 40, [0, 0, 0]);
    const copies = Math.ceil(1_000_000 / (piece.mesh.indices.length / 3));
    const indices = new Uint32Array(copies * piece.mesh.indices.length);
    for (let i = 0; i < copies; i++) indices.set(piece.mesh.indices, i * piece.mesh.indices.length);
    const dense = { ...piece, mesh: { ...piece.mesh, indices } };
    const scene = settleHoles([], [dense, cube('h', 5, [3, 10, 0], { role: 'negative' })], rule);
    expect(scene[1].holeOf).toBe('p');
    const { value, ms } = timed('1 millón de triángulos', () => settleHoles(scene, [shifted(scene[0], 7), scene[1]], rule));
    expect(value[1].position[0]).toBeCloseTo(10, 6);
    expect(ms).toBeLessThan(20);
  });
});
