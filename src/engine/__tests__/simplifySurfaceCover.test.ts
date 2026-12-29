/**
 * @file src/engine/__tests__/simplifySurfaceCover.test.ts
 * @description El tope garantizado de la desviación (`SurfaceCover`) y sus piezas: distancia a un triángulo, trozos convexos
 * y su corte, contra una referencia que no usa este código (`referenceBound`). Cada prueba nombra la parte que cuida y
 * falla si se quita: recorte frente al triángulo, corte por altura, holgura de coma flotante, partir a la mitad, máximo de
 * consultas, triángulos sin área. Las cantidades de consultas son deterministas: acotan el trabajo sin medir tiempo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { Triangle, Vector3 } from 'three';
import type { ManifoldToplevel } from 'manifold-3d';
import { afterEach, describe, expect, it } from 'vitest';
import type { MeshData } from '../../types/kura';
import { bvhOf } from '../simplify';
import { areaOf, ballOf, cutPiece, halvePiece, type Piece } from '../simplify/convexPiece';
import { DENSE_NEGLIGIBLE_MM, denseDeviation, denseExceeds, fitToLimit } from '../simplify/simplifyDenseDeviation';
import { CoverLimit, SURFACE_COVER, SurfaceCover } from '../simplify/simplifySurfaceCover';
import { distanceSqToTriangle } from '../simplify/triangleDistance';
import { meshFrom, turned } from './simplifyBattery/pieces';
import { referenceBound } from './simplifyBattery/referenceBound';
import { seededRandom } from './simplifyReference';

type Shape = Pick<MeshData, 'positions' | 'indices'>;

const deviation = (a: MeshData, b: MeshData) => denseDeviation(a, bvhOf(a), b, bvhOf(b));
const exceeds = (a: MeshData, b: MeshData, limit: number) => denseExceeds(a, bvhOf(a), b, bvhOf(b), limit);

/** Recorre `from` contra `to` midiendo; devuelve el tope y las consultas de cada pasada. */
function measure(from: MeshData, to: MeshData) {
  const limit = CoverLimit.measuring(DENSE_NEGLIGIBLE_MM);
  const cover = new SurfaceCover(from, bvhOf(to), limit);
  cover.points();
  const points = limit.queries;
  cover.pieces();
  return { mm: Math.max(limit.farthest, limit.assured), points, pieces: limit.queries - points };
}

/** La cifra no queda bajo la real ni la pasa en más de 1 %. */
function expectTight(a: MeshData, b: MeshData, mm: number) {
  const real = referenceBound(a, b);
  expect(real.closed).toBe(true);
  expect(mm).toBeGreaterThanOrEqual(real.lower - 1e-6);
  expect(mm).toBeLessThanOrEqual(real.upper * 1.01 + DENSE_NEGLIGIBLE_MM);
}

/** Cubo de 10 mm con sus caras partidas en `n` × `n` × 2, o enteras. */
const cube = (n = 1) => meshFrom((w) => (n > 1 ? w.Manifold.cube([10, 10, 10]).refine(n) : w.Manifold.cube([10, 10, 10])));

const sheet = (w: ManifoldToplevel) => w.Manifold.cube([20, 20, 0.3], true);
/** Lámina de 0,3 mm con un agujero de 0,1 mm de radio, y la misma sin él: lo más lejano es la mitad de la pared, a 0,15 mm. */
const pinhole = async (): Promise<[MeshData, MeshData]> => [
  await meshFrom((w) => sheet(w).subtract(w.Manifold.cylinder(1, 0.1, 0.1, 16, true).translate([3, 2, 0]))), await meshFrom(sheet),
];

describe('distancia a un triángulo', () => {
  const random = seededRandom(7);
  const near = () => random() * 4 - 2;

  it('da la misma distancia que three en todas las regiones', () => {
    for (let i = 0; i < 4000; i++) {
      const q = Array.from({ length: 9 }, near);
      const p = new Vector3(near(), near(), near());
      const triangle = new Triangle(...[0, 3, 6].map((k) => new Vector3(q[k], q[k + 1], q[k + 2])) as [Vector3, Vector3, Vector3]);
      const real = triangle.closestPointToPoint(p, new Vector3()).distanceTo(p);
      expect(Math.sqrt(distanceSqToTriangle(p.x, p.y, p.z, { positions: q, indices: [0, 1, 2] }, 0))).toBeCloseTo(real, 9);
    }
  });

  it('con un triángulo sin área no da menos que la distancia real a sus lados', () => {
    for (let i = 0; i < 2000; i++) {
      const a = new Vector3(near(), near(), near()), b = new Vector3(near(), near(), near());
      const c = i % 3 === 0 ? a.clone() : a.clone().lerp(b, random() * 3 - 1);
      const p = new Vector3(near(), near(), near());
      const got = Math.sqrt(distanceSqToTriangle(p.x, p.y, p.z, { positions: [...a, ...b, ...c], indices: [0, 1, 2] }, 0));
      let real = Infinity;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const along = v.clone().sub(u);
        const s = along.lengthSq() > 0 ? Math.min(1, Math.max(0, p.clone().sub(u).dot(along) / along.lengthSq())) : 0;
        real = Math.min(real, u.clone().addScaledVector(along, s).distanceTo(p));
      }
      expect(got).toBeGreaterThanOrEqual(real - 1e-9);
      expect(Number.isFinite(got)).toBe(true);
    }
  });
});

describe('trozos convexos', () => {
  const square: Piece = [0, 0, 0, 4, 0, 0, 4, 2, 0, 0, 2, 0];

  it('cortar reparte el área y no pierde nada', () => {
    const cut = cutPiece(square, 1, 0, 0, 1)!;
    expect(areaOf(cut.below)).toBeCloseTo(2, 12);
    expect(areaOf(cut.above)).toBeCloseTo(6, 12);
  });

  it('no corta un trozo que el plano solo toca, tampoco uno sin área que cae entero en él', () => {
    expect(cutPiece(square, 1, 0, 0, 4)).toBeNull();
    expect(cutPiece(square, 0, 0, 1, 0)).toBeNull();
    expect(cutPiece([0, 0, 0, 1, 0, 0, 2, 0, 0], 0, 1, 0, 0)).toBeNull();
  });

  it('partir a la mitad achica la bola aunque el trozo no tenga área', () => {
    for (const piece of [square, [0, 0, 0, 1, 0, 0, 2, 0, 0]]) {
      const ball = ballOf(piece);
      const halves = halvePiece(piece, ball);
      expect(halves).toHaveLength(2);
      expect(halves.reduce((sum, half) => sum + areaOf(half), 0)).toBeCloseTo(areaOf(piece), 12);
      for (const half of halves) expect(ballOf(half).radius).toBeLessThan(ball.radius * 0.95);
    }
  });
});

describe('tope garantizado: la cifra', () => {
  it('no queda bajo la real ni la pasa en más de 1 %, derecha y girada', async () => {
    const pairs: Array<[MeshData, MeshData]> = [
      [await meshFrom((w) => w.Manifold.sphere(10, 48)), await meshFrom((w) => w.Manifold.sphere(10, 12))],
      [await meshFrom((w) => w.Manifold.cylinder(20, 8, 3, 40)), await meshFrom((w) => w.Manifold.cylinder(20, 8, 3, 7))],
      [await meshFrom((w) => w.Manifold.cube([30, 20, 2]).subtract(w.Manifold.cylinder(9, 3, 3, 32, true).translate([9, 9, 0]))), await meshFrom((w) => w.Manifold.cube([30, 20, 2]))],
      await pinhole(),
    ];
    for (const [a, b] of pairs) {
      expectTight(a, b, deviation(a, b).maxMm);
      expectTight(a, b, deviation(b, a).maxMm);
      const [ta, tb] = [await turned(a), await turned(b)];
      expectTight(ta, tb, deviation(ta, tb).maxMm);
    }
  }, 60_000);

  it('un hilo entre dos puntas: lo que no queda frente a ningún triángulo se parte a la mitad', async () => {
    const tips = (w: ManifoldToplevel) => w.Manifold.cylinder(5, 3, 0.02, 12).add(w.Manifold.cylinder(5, 0.02, 3, 12).translate([0, 0, 6]));
    const joined = await meshFrom((w) => tips(w).add(w.Manifold.cylinder(1.2, 0.001, 0.001, 4).translate([0, 0, 4.9])));
    const { mm, pieces } = measure(joined, await meshFrom(tips));
    // Lo más lejano es la mitad del hilo; el centro de sus caras (un tercio) queda a 0,33 mm.
    expect(mm).toBeGreaterThanOrEqual(0.5);
    expect(mm).toBeLessThanOrEqual(0.505);
    // Quitar primero lo que cubren los triángulos de sus vértices ahorra más de la mitad de las consultas (sin eso, 35).
    expect(pieces).toBeLessThan(20);
  });

  it('triángulos sin área en cualquiera de las dos mallas: termina y la cifra es la misma', async () => {
    const a = await meshFrom((w) => w.Manifold.sphere(10, 32)), b = await meshFrom((w) => w.Manifold.sphere(10, 10));
    /** Agrega caras en línea (un lado de otra cara, ida y vuelta) y caras de un solo punto. */
    const withSlivers = (m: Shape): MeshData => {
      const extra: number[] = [];
      for (let t = 0; t < m.indices.length; t += 3) extra.push(m.indices[t], m.indices[t + 1], m.indices[t], m.indices[t], m.indices[t], m.indices[t]);
      return { positions: m.positions.slice(), indices: Uint32Array.from([...extra, ...m.indices]) };
    };
    const clean = deviation(a, b).maxMm;
    expect(deviation(withSlivers(a), withSlivers(b)).maxMm).toBeCloseTo(clean, 6);
    expect(exceeds(withSlivers(a), withSlivers(b), clean * 1.001)).toBe(false);
  });
});

describe('tope garantizado: decidir', () => {
  it('un agujero cuya pared queda justo en el límite cabe en él (corte por altura y holgura de coma flotante)', async () => {
    const [open, closed] = await pinhole();
    // La lámina guarda ±0,15000000596 mm: sin la holgura, cerrarle el agujero pasaría de 0,15 por el redondeo.
    expect(open.positions.some((x) => x > 0.15 && x < 0.1500001)).toBe(true);
    expect(exceeds(open, closed, 0.15)).toBe(false);
    expect(exceeds(open, closed, 0.1499)).toBe(true);
  });

  it('una cifra que pasa del tope solo por lo que puede sobrar baja al tope; si no cabe, queda igual', () => {
    const never = () => { throw new Error('no hacía falta decidir'); };
    expect(fitToLimit(1.007, 1, () => true)).toBe(1);
    expect(fitToLimit(1.007, 1, () => false)).toBe(1.007);
    expect(fitToLimit(1.02, 1, never)).toBe(1.02);
    expect(fitToLimit(0.9, 1, never)).toBe(0.9);
  });

  it('halla los vértices que se pasan, y las caras que se pasan sin que se pase un vértice suyo', async () => {
    const [open, closed] = await pinhole();
    // Al tapar el agujero ningún vértice queda lejos: lo que se aleja está a media altura de sus 32 caras de pared.
    const wall = new SurfaceCover(open, bvhOf(closed), CoverLimit.fixed(0.14, 10));
    expect(wall.farVertices(10).size).toBe(0);
    const faces = new Set<number>();
    expect(wall.eachFarFace(new Set(), (face) => { faces.add(face); return true; })).toBe(true);
    expect(faces.size).toBe(32);
    let calls = 0;
    expect(wall.eachFarFace(new Set(), () => ++calls < 3)).toBe(false);
    expect(calls).toBe(3);

    const [ball, core] = [await meshFrom((w) => w.Manifold.sphere(10, 24)), await meshFrom((w) => w.Manifold.sphere(9, 24))];
    const shell = () => new SurfaceCover(ball, bvhOf(core), CoverLimit.fixed(0.5, 10));
    const all = shell().farVertices(Infinity);
    expect(all.size).toBe(ball.positions.length / 3);
    expect(shell().farVertices(4).size).toBe(5);
    expect(shell().eachFarFace(all, () => false)).toBe(true);
  });
});

describe('tope garantizado: el trabajo', () => {
  it('una cara cubierta por un solo triángulo no gasta más consultas que las de sus vértices', async () => {
    const fine = await cube(8);
    const { mm, points, pieces } = measure(fine, await cube());
    expect(mm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM);
    expect(points).toBeLessThanOrEqual(fine.positions.length / 3);
    expect(pieces).toBe(0);
  });

  it('una cara grande frente a muchos triángulos chicos se recorta triángulo por triángulo', async () => {
    const fine = await cube(8);
    const { mm, pieces } = measure(await cube(), fine);
    expect(mm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM);
    // Una consulta por triángulo de la otra malla alcanza; partir a la mitad hasta 0,0001 mm serían millones.
    expect(pieces).toBeLessThan((fine.indices.length / 3) * 1.5);
  });

  describe('con el máximo de consultas agotado', () => {
    const { queriesBase, queriesPerFace } = SURFACE_COVER;
    const setMost = (base: number, perFace: number) => Object.assign(SURFACE_COVER, { queriesBase: base, queriesPerFace: perFace });
    afterEach(() => { setMost(queriesBase, queriesPerFace); });

    it('medir termina y la cifra puede sobrar, pero no faltar; decidir no da por bueno lo que no alcanzó a comprobar', async () => {
      const a = await meshFrom((w) => w.Manifold.sphere(10, 48)), b = await meshFrom((w) => w.Manifold.sphere(10, 12));
      const full = deviation(a, b);
      setMost(5, 0);
      const short = deviation(a, b);
      expect(short.samples).toBeLessThan(full.samples);
      expect(short.maxMm).toBeGreaterThan(full.maxMm);
      expect(exceeds(a, b, full.maxMm * 1.02)).toBe(true);
      setMost(queriesBase, queriesPerFace);
      expect(exceeds(a, b, full.maxMm * 1.02)).toBe(false);
    });
  });
});
