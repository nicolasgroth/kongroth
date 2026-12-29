/**
 * @file src/engine/simplify/convexPiece.ts
 * @description Trozos planos y convexos de una cara (coordenadas x, y, z seguidas): centro, radio, área y corte por un
 * plano. Son las piezas en que `SurfaceCover` parte una cara para comprobarla entera.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

/** Esquinas del trozo, en orden: x0, y0, z0, x1, y1, z1… */
export type Piece = number[];

export type Point = [x: number, y: number, z: number];

/** Promedio de las esquinas: está dentro del trozo. */
export function centerOf(piece: Piece): Point {
  const n = piece.length / 3;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < piece.length; i += 3) { x += piece[i]; y += piece[i + 1]; z += piece[i + 2]; }
  return [x / n, y / n, z / n];
}

/** Distancia de `p` a la esquina más lejana: el trozo entero está a esa distancia o menos. */
export function radiusFrom(p: Point, piece: Piece): number {
  let far = 0;
  for (let i = 0; i < piece.length; i += 3) far = Math.max(far, Math.hypot(piece[i] - p[0], piece[i + 1] - p[1], piece[i + 2] - p[2]));
  return far;
}

export function areaOf(piece: Piece): number {
  const [ox, oy, oz] = piece;
  let x = 0, y = 0, z = 0;
  for (let i = 3; i + 3 < piece.length; i += 3) {
    const ax = piece[i] - ox, ay = piece[i + 1] - oy, az = piece[i + 2] - oz;
    const bx = piece[i + 3] - ox, by = piece[i + 4] - oy, bz = piece[i + 5] - oz;
    x += ay * bz - az * by; y += az * bx - ax * bz; z += ax * by - ay * bx;
  }
  return Math.sqrt(x * x + y * y + z * z) / 2;
}

/**
 * Parte el trozo por el plano n·p = k: lo que queda a cada lado, o null si el plano no lo cruza. Exige una esquina
 * estrictamente a cada lado: un trozo sin área que solo toca el plano se partiría en sí mismo para siempre.
 */
export function cutPiece(piece: Piece, nx: number, ny: number, nz: number, k: number): { below: Piece; above: Piece } | null {
  const below: Piece = [], above: Piece = [];
  let isBelow = false, isAbove = false;
  const last = piece.length - 3;
  let px = piece[last], py = piece[last + 1], pz = piece[last + 2];
  let before = nx * px + ny * py + nz * pz - k;
  for (let i = 0; i < piece.length; i += 3) {
    const x = piece[i], y = piece[i + 1], z = piece[i + 2];
    const side = nx * x + ny * y + nz * z - k;
    if ((before < 0 && side > 0) || (before > 0 && side < 0)) {
      const s = before / (before - side);
      const cx = px + s * (x - px), cy = py + s * (y - py), cz = pz + s * (z - pz);
      below.push(cx, cy, cz);
      above.push(cx, cy, cz);
    }
    if (side <= 0) below.push(x, y, z);
    if (side >= 0) above.push(x, y, z);
    if (side < 0) isBelow = true; else if (side > 0) isAbove = true;
    px = x; py = y; pz = z; before = side;
  }
  return isBelow && isAbove ? { below, above } : null;
}

/** ¿De qué lado queda entero un trozo que el plano no cruza? true si ninguna esquina pasa de n·p = k. */
export function liesBelow(piece: Piece, nx: number, ny: number, nz: number, k: number): boolean {
  for (let i = 0; i < piece.length; i += 3) if (nx * piece[i] + ny * piece[i + 1] + nz * piece[i + 2] > k) return false;
  return true;
}

/**
 * El trozo en dos, por su centro y a través de su diagonal o lado más largo. Nada si el plano no lo cruza: solo pasa cuando
 * mide menos que el redondeo de sus coordenadas, y su centro ya se midió.
 */
export function halvePiece(piece: Piece, [cx, cy, cz]: Point): Piece[] {
  let far = 0, nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < piece.length; i += 3) {
    for (let j = i + 3; j < piece.length; j += 3) {
      const x = piece[j] - piece[i], y = piece[j + 1] - piece[i + 1], z = piece[j + 2] - piece[i + 2];
      const length = x * x + y * y + z * z;
      if (length > far) { far = length; nx = x; ny = y; nz = z; }
    }
  }
  const halves = cutPiece(piece, nx, ny, nz, nx * cx + ny * cy + nz * cz);
  return halves ? [halves.below, halves.above] : [];
}
