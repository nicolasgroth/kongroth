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
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MeshData } from '../../types/kura';
import { bvhOf } from '../simplify';
import { areaOf, centerOf, cutPiece, halvePiece, radiusFrom, type Piece } from '../simplify/convexPiece';
import { collectFar } from '../simplify/simplifyCandidates';
import { DENSE_NEGLIGIBLE_MM, denseDeviation, denseExceeds, fitToLimit } from '../simplify/simplifyDenseDeviation';
import { CoverLimit, SURFACE_COVER, SurfaceCover } from '../simplify/simplifySurfaceCover';
import { distanceSqToTriangle } from '../simplify/triangleDistance';
import { meshFrom, turned } from './simplifyBattery/pieces';
import { referenceBound } from './simplifyBattery/referenceBound';
import { seededRandom } from './simplifyReference';
import { threadedCubes } from './simplifyThinMeshes';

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

  it('partir a la mitad achica el trozo aunque no tenga área', () => {
    for (const piece of [square, [0, 0, 0, 1, 0, 0, 2, 0, 0]]) {
      const center = centerOf(piece), radius = radiusFrom(center, piece);
      const halves = halvePiece(piece, center);
      expect(halves).toHaveLength(2);
      expect(halves.reduce((sum, half) => sum + areaOf(half), 0)).toBeCloseTo(areaOf(piece), 12);
      for (const half of halves) expect(radiusFrom(centerOf(half), half)).toBeLessThan(radius * 0.95);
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

describe('vértices que fija el reintento', () => {
  const far = (original: MeshData, result: MeshData, above: number, withFaces: boolean) =>
    collectFar(original, bvhOf(original), result, bvhOf(result), above, withFaces);

  it('un hilo que se quitó: solo con las caras, porque ningún vértice se aleja', async () => {
    const [joined, apart] = [await threadedCubes(0.6, 0.001), await meshFrom((w) => w.Manifold.cube([10, 10, 10]).add(w.Manifold.cube([10, 10, 10]).translate([10.6, 0, 0])))];
    expect(far(joined, apart, 0.2, false).size).toBe(0);
    const locked = far(joined, apart, 0.2, true);
    // Los 8 vértices del hilo, y nada de los cubos.
    expect([...locked].map((v) => Math.abs(joined.positions[v * 3 + 1] - 5) < 0.001)).toEqual(Array(8).fill(true));
    // Al revés, lo que se aleja está solo en el resultado: se fija la cara original que le queda más cerca.
    expect(far(apart, joined, 0.2, false).size).toBe(0);
    expect(far(apart, joined, 0.2, true).size).toBeGreaterThan(0);
  });

  it('demasiados vértices lejanos: ninguno, el nivel es demasiado agresivo', async () => {
    const [big, small] = [await meshFrom((w) => w.Manifold.sphere(10, 24)), await meshFrom((w) => w.Manifold.sphere(9, 24))];
    expect(far(big, small, 0.5, false).size).toBe(0);
    expect(far(big, small, 0.5, true).size).toBe(0);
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

  it('los triángulos ya hallados cerca evitan buscar de nuevo en toda la malla', async () => {
    const fine = await cube(8), bvh = bvhOf(await cube());
    const search = vi.spyOn(bvh, 'closestPointToPoint');
    const limit = CoverLimit.measuring(DENSE_NEGLIGIBLE_MM);
    expect(new SurfaceCover(fine, bvh, limit).points()).toBe(true);
    // Cada cara del cubo son dos triángulos: hallados esos, los demás vértices no buscan (sin eso, 378).
    expect(limit.queries).toBeGreaterThan(300);
    expect(search.mock.calls.length).toBeLessThan(100);
  });

  it('desde un triángulo ya hallado se llega al más cercano por sus vecinos, sin buscar en toda la malla', async () => {
    const bvh = bvhOf(await cube(8)), search = vi.spyOn(bvh, 'closestPointToPoint');
    const limit = CoverLimit.measuring(DENSE_NEGLIGIBLE_MM), cover = new SurfaceCover(await cube(), bvh, limit);
    expect(cover.points() && cover.pieces()).toBe(true);
    expect(limit.queries).toBeGreaterThan(700);
    expect(search.mock.calls.length).toBeLessThan(100);
  });

  it('el máximo de consultas crece con la otra malla: pocas caras grandes pueden tener enfrente muchos triángulos', async () => {
    const { queriesBase } = SURFACE_COVER;
    try {
      Object.assign(SURFACE_COVER, { queriesBase: 0 });
      expect(measure(await cube(), await cube(8)).mm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM);
    } finally {
      Object.assign(SURFACE_COVER, { queriesBase });
    }
  });

  it('las caras que están tal cual en las dos mallas no se consultan', async () => {
    const plain = await cube(12);
    const bump: MeshData = { positions: plain.positions.slice(), indices: plain.indices.slice() };
    const top = Array.from({ length: bump.positions.length / 3 }, (_, v) => v)
      .find((v) => bump.positions[v * 3 + 2] === 10 && Math.hypot(bump.positions[v * 3] - 5, bump.positions[v * 3 + 1] - 5) < 0.1)!;
    bump.positions[top * 3 + 2] = 10.5;
    const { mm, points, pieces } = measure(bump, plain);
    expect(mm).toBeGreaterThanOrEqual(0.5);
    expect(mm).toBeLessThanOrEqual(0.505);
    // Solo cambian las 6 caras que tocan ese vértice, de 1728.
    expect(points + pieces).toBeLessThan(40);
  });

  it('una cara grande frente a muchos triángulos chicos se recorta triángulo por triángulo', async () => {
    const fine = await cube(8);
    const { mm, pieces } = measure(await cube(), fine);
    expect(mm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM);
    // Una consulta por triángulo de la otra malla alcanza; partir a la mitad hasta 0,0001 mm serían millones.
    expect(pieces).toBeLessThan((fine.indices.length / 3) * 1.5);
    // También con triángulos muy agudos, donde el recorte con margen no sirve.
    const long = (m: MeshData): MeshData => ({ ...m, positions: m.positions.map((x, i) => (i % 3 === 0 ? x * 12 : x)) });
    const acute = measure(long(await cube()), long(fine));
    expect(acute.mm).toBeLessThanOrEqual(DENSE_NEGLIGIBLE_MM);
    expect(acute.pieces).toBeLessThan((fine.indices.length / 3) * 1.5);
  });

  it('lo que se recorta frente a un triángulo muy agudo se comprueba igual: cerca de su punta queda más lejos que el límite', () => {
    // Con el margen, las bandas de los lados se cruzan lejos de la punta. Un punto de la cara está a 4,06 mm.
    const face = { positions: new Float32Array([1, 8, 2, 9, 7, 0, 9, 0, 4]), indices: new Uint32Array([0, 1, 2]) };
    const sharp: MeshData = {
      positions: new Float32Array([0, 0, 0, 0, 6, 1, 0, 0, 1, 9, 9, 1, 7, 5, 1, 8, 0, 1]), indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
    };
    const cover = new SurfaceCover(face, bvhOf(sharp), CoverLimit.fixed(4, 10));
    expect(cover.points() && cover.pieces()).toBe(false);
  });

  it('un trozo casi sin ancho sobre el borde del margen no se parte a lo largo una y otra vez', () => {
    // Una pared plana en cuadros de 8/13 × 6/13 mm y una cara sobre ella con esquinas en tres de sus vértices. Aparece en
    // unas 5 de cada 100 mil: cada recorte devolvía el mismo trozo hasta gastar el máximo de consultas.
    const n = 13, corner = (i: number, j: number) => [0, (i * 8) / n, (j * 6) / n];
    const wall: MeshData = {
      positions: new Float32Array(Array.from({ length: (n + 1) ** 2 }, (_, v) => corner(Math.floor(v / (n + 1)), v % (n + 1))).flat()),
      indices: new Uint32Array(Array.from({ length: n * n }, (_, k) => {
        const a = Math.floor(k / n) * (n + 1) + (k % n);
        return [a, a + n + 1, a + n + 2, a, a + n + 2, a + 1];
      }).flat()),
    };
    const face = { positions: new Float32Array([corner(2, 4), corner(4, 9), corner(8, 10)].flat()), indices: [0, 1, 2] };
    const limit = CoverLimit.fixed(0.03, 0), cover = new SurfaceCover(face, bvhOf(wall), limit);
    expect(cover.points() && cover.pieces()).toBe(true);
    expect(limit.queries).toBeLessThan(100);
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
