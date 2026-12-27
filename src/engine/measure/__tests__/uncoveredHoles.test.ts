/**
 * @file src/engine/measure/__tests__/uncoveredHoles.test.ts
 * @description Volumen real de modelos con partes al revés (`../closedParts.ts`, `../realVolume.ts`): enteros al revés,
 * que dan lo mismo que al derecho; huecos que se salen de su parte y partes al revés sueltas, que restan donde no hay
 * material y van marcados como aproximados; y la comprobación de cáscaras (`../shellWinding.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { ManifoldToplevel } from 'manifold-3d';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../types/kura';
import { initManifoldEngine } from '../../manifoldKernel';
import { closedParts } from '../closedParts';
import { realVolumeWith } from '../realVolume';
import { MAX_WINDING_CHECKS, ShellWinding } from '../shellWinding';
import { boxTriangles, cubesAt, insideOut, looseMesh, shuffled, weldedMesh, type Box } from './sharedCubesFixtures';

let w: ManifoldToplevel;
beforeAll(async () => {
  w = await initManifoldEngine();
});

const CUBE: Box = [[0, 0, 0], [40, 40, 40]];
const hole = (min: Vec3, side = 20): Vec3[][] => insideOut(boxTriangles([[min, [side, side, side]]]));

describe('Modelo entero al revés', () => {
  const CROSSED = boxTriangles(cubesAt([[0, 0, 0], [10, 0, 0]], 20));

  it('dos cubos de 20 mm encimados 10: 12 000, igual que con las normales bien', () => {
    for (const mesh of [weldedMesh, looseMesh]) {
      const right = realVolumeWith(w, mesh(CROSSED));
      expect(right).toMatchObject({ kind: 'united', count: 2, realMm3: expect.closeTo(12_000, 3), sumMm3: expect.closeTo(16_000, 3) });
      expect(realVolumeWith(w, mesh(insideOut(CROSSED)))).toEqual(right);
    }
  });

  it('un cubo con su hueco, o dos cubos separados: la suma, sin aviso', () => {
    for (const tris of [[...boxTriangles([CUBE]), ...hole([10, 10, 10])], boxTriangles(cubesAt([[0, 0, 0], [60, 0, 0]]))]) {
      const right = realVolumeWith(w, weldedMesh(tris));
      expect(right.kind).toBe('none');
      expect(realVolumeWith(w, weldedMesh(insideOut(tris)))).toEqual(right);
    }
  });
});

describe('Huecos que restan donde no hay material', () => {
  const uncovered: Array<[string, Vec3[][]]> = [
    ['un hueco que se sale 5 mm de su parte (56 000; son 58 000)', hole([25, 10, 10])],
    ['un hueco que atraviesa la parte de lado a lado', insideOut(boxTriangles([[[-5, 10, 10], [50, 20, 20]]]))],
    ['un hueco del ancho de la parte, con sus paredes en común, que se sale por arriba', insideOut(boxTriangles([[[0, 0, 20], [40, 40, 25]]]))],
    ['una parte al revés suelta', hole([80, 0, 0])],
  ];
  for (const [tag, inner] of uncovered) {
    it(`${tag}: aproximado con su motivo`, () => {
      const tris = [...boxTriangles([CUBE]), ...inner];
      for (const mesh of [weldedMesh(tris), looseMesh(shuffled(tris))]) expect(realVolumeWith(w, mesh).kind).toBe('uncovered');
    });
  }

  it('con otras partes que solo comparten caja, también', () => {
    // Dos barras inclinadas, una al lado de la otra: sus cajas se cruzan, ellas no.
    const slanted = (dy: number) => boxTriangles([[[0, 0, 0], [40, 5, 5]]]).map((t) => t.map(([x, y, z]): Vec3 => [x + 100, y + x + dy, z]));
    expect(realVolumeWith(w, weldedMesh([...boxTriangles([CUBE]), ...slanted(0), ...slanted(10), ...hole([25, 10, 10])])).kind).toBe('uncovered');
  });

  const covered: Array<[string, Vec3[][]]> = [
    ['un hueco adentro', hole([10, 10, 10])],
    ['un hueco apoyado por dentro en una cara de la parte', hole([20, 10, 10])],
    ['dos huecos que se tocan por una cara', [...hole([5, 5, 5], 10), ...hole([15, 5, 5], 10)]],
    ['un hueco y una migaja al revés, suelta', [...hole([10, 10, 10]), ...hole([80, 0, 0], 0.05)]],
    ['un hueco y un pasador que apenas entra en su pared (0,2 mm³)', [...hole([10, 10, 10]), ...boxTriangles([[[9.8, 15, 15], [5, 1, 1]]])]],
    ['un hueco que pasa por la cara común de dos partes pegadas', [...boxTriangles([[[40, 0, 0], [40, 40, 40]]]), ...hole([30, 10, 10])]],
    ['un hueco con un cubo dentro', [...hole([5, 5, 5], 30), ...boxTriangles([[[10, 10, 10], [10, 10, 10]]])]],
  ];
  for (const [tag, inner] of covered) {
    it(`${tag}: la suma, sin aviso`, () => {
      expect(realVolumeWith(w, looseMesh([...boxTriangles([CUBE]), ...inner])).kind).toBe('none');
    });
  }
});

describe('Un hueco en un modelo de cubitos, contra la cuenta de celdas', () => {
  type Cell = (x: number, y: number, z: number) => boolean;
  const N = 8;
  const inBox = ([min, size]: Box): Cell => (...at) => at.every((x, d) => x >= min[d] && x < min[d] + size[d]);
  /** Superficie del modelo, con dos triángulos por cara de celda. */
  const surface = (isFull: Cell): Vec3[][] => {
    const out: Vec3[][] = [];
    const isSolid = (at: Vec3): boolean => at.every((x) => x >= 0 && x < N) && isFull(...at);
    for (let c = 0; c < N ** 3; c++) {
      const at: Vec3 = [c % N, Math.floor(c / N) % N, Math.floor(c / N ** 2)];
      if (!isSolid(at)) continue;
      const cube = boxTriangles([[at, [1, 1, 1]]]);
      for (let d = 0; d < 3; d++) for (const side of [0, 1]) {
        const next = at.map((x, k) => (k === d ? x + 2 * side - 1 : x)) as Vec3;
        if (!isSolid(next)) out.push(...cube.filter((t) => t.every((p) => p[d] === at[d] + side)));
      }
    }
    return out;
  };

  it('con un bolsillo al azar, el volumen es el de las celdas o va marcado, y un hueco que cabe no se marca', () => {
    let seed = 11;
    const rnd = (n: number): number => (seed = (seed * 16807) % 2147483647) % n;
    const box = (max: number): Box => {
      const min: Vec3 = [rnd(N - 1), rnd(N - 1), rnd(N - 1)];
      return [min, min.map((x) => 1 + rnd(Math.min(max, N - x))) as Vec3];
    };
    const seen = { fits: 0, pokes: 0 };
    for (let k = 0; k < 150; k++) {
      const pocket = box(4), cavity = box(5);
      const [isPocket, isCavity] = [inBox(pocket), inBox(cavity)];
      let left = 0, missing = 0;
      for (let c = 0; c < N ** 3; c++) {
        const at: Vec3 = [c % N, Math.floor(c / N) % N, Math.floor(c / N ** 2)];
        if (!isPocket(...at) && !isCavity(...at)) left++;
        if (isPocket(...at) && isCavity(...at)) missing++;
      }
      const r = realVolumeWith(w, looseMesh([...surface((...at) => !isPocket(...at)), ...insideOut(boxTriangles([cavity]))]));
      const tag = JSON.stringify({ pocket, cavity });
      // Si el bolsillo queda encerrado es otro hueco, y el motivo puede ser que se cruzan.
      expect(r.kind === 'none', `${tag}: ${r.kind}`).toBe(missing === 0);
      if (missing === 0) expect(r.sumMm3, tag).toBeCloseTo(left, 2);
      seen[missing > 0 ? 'pokes' : 'fits']++;
    }
    expect(Math.min(seen.fits, seen.pokes)).toBeGreaterThan(15);
  });
});

describe('Piezas huecas de pared fina', () => {
  const facesOf = (g: THREE.BufferGeometry): Vec3[][] => {
    const p = g.rotateX(0.5).rotateY(0.65).toNonIndexed().getAttribute('position');
    return Array.from({ length: p.count / 3 }, (_, t) => [0, 1, 2].map((k): Vec3 => [p.getX(3 * t + k), p.getY(3 * t + k), p.getZ(3 * t + k)]));
  };
  const tube = (sides: number) => looseMesh([
    ...facesOf(new THREE.CylinderGeometry(20, 20, 60, sides)), ...insideOut(facesOf(new THREE.CylinderGeometry(18, 18, 56, sides))),
  ]);

  it('un tubo cerrado de 600 lados e inclinado: la suma, sin aviso', () => {
    expect(realVolumeWith(w, tube(600)).kind).toBe('none');
  });

  it('una esfera de 124 000 triángulos con pared de 0,5 mm, en una décima parte del tope', () => {
    const mesh = looseMesh([...facesOf(new THREE.SphereGeometry(20, 250, 125)), ...insideOut(facesOf(new THREE.SphereGeometry(19.5, 250, 125)))]);
    expect(closedParts(mesh, { maxChecks: MAX_WINDING_CHECKS / 10 }).verdict).toBe('apart');
  });

  it('un hueco apoyado en la tapa: se mide con sólidos, y sin aviso', () => {
    const resting = looseMesh([
      ...facesOf(new THREE.CylinderGeometry(20, 20, 60, 100)), ...insideOut(facesOf(new THREE.CylinderGeometry(18, 18, 58, 100).translate(0, 1, 0))),
    ]);
    expect(closedParts(resting)).toMatchObject({ verdict: 'check', check: 'holes' });
    expect(realVolumeWith(w, resting).kind).toBe('none');
  });

  it('con un tope menor no se sabe, y no dice que sea el reparto', () => {
    const r = closedParts(tube(200), { maxChecks: 100 });
    expect(r.verdict).toBe('unchecked');
    expect(r.undecided).toBeUndefined();
  });
});

describe('ShellWinding', () => {
  const winding = (tris: Vec3[][], maxChecks = MAX_WINDING_CHECKS) => {
    const { positions, indices } = looseMesh(tris);
    return new ShellWinding(positions, indices, Uint32Array.from(tris.keys()), 1e-4, { left: maxChecks });
  };
  const crosses = (a: Box, b: Box, maxChecks?: number) => winding(boxTriangles([a, b]), maxChecks).crosses((i, j) => i < 12 !== j < 12);

  it('dos cajas se cruzan; las que comparten una cara, están una dentro de otra o lejos, no', () => {
    expect(crosses(CUBE, [[20, 10, 10], [40, 20, 20]])).toBe(true);
    expect(crosses(CUBE, [[40, 0, 0], [40, 40, 40]])).toBe(false);
    expect(crosses(CUBE, [[40, 10, 10], [20, 20, 20]])).toBe(false);
    expect(crosses(CUBE, [[10, 10, 10], [20, 20, 20]])).toBe(false);
    expect(crosses(CUBE, [[100, 0, 0], [40, 40, 40]])).toBe(false);
  });

  it('a los lados de cada cara de un cubo: dentro 1 y fuera 0; al revés, −1 y 0', () => {
    for (const [tris, inside] of [[boxTriangles([CUBE]), 1], [insideOut(boxTriangles([CUBE])), -1]] as const) {
      const w0 = winding(tris);
      for (let i = 0; i < 12; i++) expect([...w0.aroundFace(i, () => true)!].sort()).toEqual([0, inside].sort());
    }
  });

  it('sobre el tope de comparaciones no se sabe: null', () => {
    expect(crosses(CUBE, [[20, 10, 10], [40, 20, 20]], 0)).toBeNull();
    expect(winding(boxTriangles([CUBE]), 0).aroundFace(0, () => true)).toBeNull();
  });
});
