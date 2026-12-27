/**
 * @file src/engine/separateBodies.ts
 * @description «Separar cuerpos»: cada cuerpo suelto de un modelo, como pieza cerrada. Dos cuerpos que comparten una
 * arista llegan con los vértices fundidos y Manifold puede mezclar sus caras según el orden de los triángulos (las piezas
 * salen con otro volumen), así que cada uno recibe antes sus propios vértices (`io/pinchedShells.ts`). Las piezas se
 * comprueban contra el original: si no suman su volumen se prueba de la otra forma (con la malla tal cual o repartiendo
 * los vértices), y si tampoco, o si sumar costó dejar dos cuerpos en una pieza, se informa.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { MeshData, SceneObject, Vec3 } from '../types/kura';
import { withOwnVertices } from './io/pinchedShells';
import { createColorRegistry, initManifoldEngine, manifoldToMeshData, meshDataToManifold } from './manifoldKernel';
import { surfaceArea } from './measure/measureGeometry';
import { bodiesWithCavities } from './meshCavities';
import { signedVolumeMm3 } from './meshOrientation';
import { extractPositionAndNormalize } from './operations';
import { applyTransformToMesh } from './primitives';

export interface SeparatedBodies {
  /** Piezas normalizadas a la cama, con su posición mundial. */
  parts: Array<{ mesh: MeshData; position: Vec3 }>;
  /** Si las piezas suman el volumen del modelo (`addUpToleranceMm3`) y no quedaron dos cuerpos en una. */
  decided: boolean;
}

/**
 * Diferencia (mm³) que explica el redondeo. Cada coordenada se redondea a 32 bits al entrar a Manifold, al salir y al
 * centrar la pieza: a lo más medio paso de 32 bits cada vez, o sea la superficie desplazada menos de dos pasos.
 */
export function addUpToleranceMm3(mesh: MeshData): number {
  let far = 0;
  for (const x of mesh.positions) far = Math.max(far, Math.abs(x));
  return surfaceArea(mesh) * 2 * far * 2 ** -23;
}

function separate(wasm: ManifoldToplevel, mesh: MeshData, color: string): SeparatedBodies['parts'] {
  const registry = mesh.faceColors?.length ? createColorRegistry(wasm, [{ color, faceColors: mesh.faceColors }]) : null;
  let manifold: Manifold | null = null;
  let bodies: Manifold[] = [];
  try {
    manifold = meshDataToManifold(wasm, mesh, registry?.colorToId, color);
    const live: Manifold[] = [];
    for (const p of manifold.decompose()) {
      if (!p.isEmpty() && p.numTri() > 0) live.push(p);
      else p.delete();
    }
    // Cada cuerpo con las cavidades cerradas que encierra (no salen como piezas sueltas ni se rellenan). Consume `live`.
    bodies = bodiesWithCavities(wasm, live, 0, { keepLooseCavities: true });
    return bodies.map((b) => extractPositionAndNormalize(manifoldToMeshData(b, registry?.idToColor, true)));
  } finally {
    for (const b of bodies) b.delete();
    manifold?.delete();
  }
}

/**
 * Separa los cuerpos sueltos de `obj` con `manifold.decompose()`. Una cavidad cerrada no es un cuerpo: queda en el que la
 * encierra (`bodiesWithCavities`); un casco invertido suelto sí sale como pieza. Si el modelo tenía colores por cara, cada
 * pieza trae sus `faceColors` (aunque sea de un solo color).
 */
export async function separateBodies(obj: SceneObject): Promise<SeparatedBodies> {
  const wasm = await initManifoldEngine();
  const mesh = applyTransformToMesh(obj.mesh, obj.position, obj.rotation, obj.scale);
  const volume = Math.abs(signedVolumeMm3(mesh));
  const attempt = (m: MeshData): SeparatedBodies => {
    const parts = separate(wasm, m, obj.color);
    // Sin signo, como se muestra: una pieza que quedó al revés no se compensa con el resto.
    const sum = parts.reduce((total, p) => total + Math.abs(signedVolumeMm3(p.mesh)), 0);
    return { parts, decided: Math.abs(sum - volume) <= addUpToleranceMm3(mesh) };
  };
  // Con dos caras por arista Manifold no tiene qué mezclar: la malla va tal cual, sin el costo de repartir los vértices.
  const first = obj.stats.isManifold ? mesh : withOwnVertices(mesh);
  const separated = attempt(first);
  if (separated.decided) return separated;
  const second = first === mesh ? withOwnVertices(mesh) : mesh;
  if (second === first) return separated;
  const retried = attempt(second);
  if (!retried.decided) return separated;
  // Suma, pero con menos piezas que el primer intento: hay cuerpos que siguen juntos.
  return { ...retried, decided: retried.parts.length >= separated.parts.length };
}

/** Las piezas de `separateBodies`. */
export async function splitDisconnectedParts(obj: SceneObject): Promise<SeparatedBodies['parts']> {
  return (await separateBodies(obj)).parts;
}
