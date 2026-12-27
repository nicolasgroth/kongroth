/**
 * @file src/core/scene/patternPrintPoses.ts
 * @description Pose de impresión de lo que crea un Patrón hecho en armado (fila, rejilla, circular o espejo con copia).
 * Cada copia recibe la de su original, corrida lo mismo que en armado si así queda libre y dentro de la cama de su
 * placa, o en un hueco libre (`copySpots.ts`). La orientación es la de impresión del original, no la de armado; la copia
 * reflejada recibe la reflexión de esa pose, así que se apoya igual. La comparten el store y el MCP sin interfaz.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import * as THREE from 'three';
import type { FootprintXZ } from '../../engine/io/importPlacement';
import type { SceneObject, Vec3 } from '../../types/kura';
import type { RestPose } from '../../types/plates';
import { copyFootprint, settleCopies, type CopyBed, type CopyToSettle } from './copySpots';
import { shiftedXZ } from './footprints';
import { posedObjects, type LayoutContext } from './layoutPoses';
import { isReference, isSolid } from './objectRole';

/** Plano del espejo con copia (mundo interno); null si las copias comparten la malla de su original. */
export type CopyMirror = { index: 0 | 1 | 2; coord: number } | null;

const matrixOf = (o: Pick<SceneObject, 'position' | 'rotation' | 'scale'>) => new THREE.Matrix4().compose(
  new THREE.Vector3(...o.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rotation)), new THREE.Vector3(...o.scale));

/** Reflexión del mundo respecto del plano `coord` del eje `index`. */
function reflection(index: 0 | 1 | 2, coord: number): THREE.Matrix4 {
  const scale: Vec3 = [1, 1, 1];
  const shift: Vec3 = [0, 0, 0];
  scale[index] = -1;
  shift[index] = 2 * coord;
  return new THREE.Matrix4().makeTranslation(...shift).scale(new THREE.Vector3(...scale));
}

/**
 * Pose de impresión de la copia reflejada: la pieza en su pose de impresión, reflejada de lado (en X, para que siga
 * apoyada). La malla de la copia ya trae la reflexión de armado horneada; dos reflexiones dan un giro, sin deformar.
 */
function mirroredPrintPose(live: SceneObject, printed: SceneObject, copy: SceneObject, plane: NonNullable<CopyMirror>): RestPose {
  const move = reflection(0, 0).multiply(matrixOf(printed)).multiply(matrixOf(live).invert())
    .multiply(reflection(plane.index, plane.coord)).multiply(new THREE.Matrix4().makeTranslation(...copy.position));
  const position = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  move.decompose(position, turn, new THREE.Vector3());
  const euler = new THREE.Euler().setFromQuaternion(turn);
  return { position: [position.x, position.y, position.z], rotation: [euler.x, euler.y, euler.z] };
}

const centerOf = (b: FootprintXZ): [number, number] => [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
/** Huella reflejada de lado, como la pose de impresión de la copia de un espejo. */
const mirroredBox = (b: FootprintXZ): FootprintXZ => ({ ...b, minX: -b.maxX, maxX: -b.minX });
const posesDiffer = (a: RestPose, b: RestPose) =>
  a.position.some((v, i) => v !== b.position[i]) || a.rotation.some((v, i) => v !== b.rotation[i]);

/**
 * Pose de impresión por id para un patrón aplicado en armado. `cells[0]` son las originales y las demás celdas, sus copias
 * en el mismo orden (con sus ids definitivos). Incluye las originales que no son sólidos y derivaban su pose de la de su
 * grupo: al agruparse con las copias dejarían de seguirla. Sin ningún sólido no hay nada que imprimir: mapa vacío.
 */
export function patternPrintPoses(
  scene: readonly SceneObject[], cells: readonly (readonly SceneObject[])[], mirror: CopyMirror,
  bedFor: (plateRef: string | undefined) => CopyBed, ctx: LayoutContext,
): Map<string, RestPose> {
  const poses = new Map<string, RestPose>();
  const [sources, ...copied] = cells;
  const lead = sources.findIndex(isSolid);
  if (lead < 0) return poses;
  const printScene = posedObjects([...scene], 'assembly', 'print', ctx);
  const printById = new Map(printScene.map((o) => [o.id, o]));
  const printed = sources.map((s) => printById.get(s.id) ?? s);

  sources.forEach((s, i) => {
    if (!s.restPose && !isSolid(s) && posesDiffer(s, printed[i])) poses.set(s.id, { position: printed[i].position, rotation: printed[i].rotation });
  });

  const items: CopyToSettle[] = [];
  const from = centerOf(copyFootprint(sources[lead]));
  const printAt = centerOf(copyFootprint(printed[lead]));
  // La malla reflejada trae horneado el giro de armado: su caja girada de nuevo sale más grande que la pieza. Se usa la
  // huella del original en impresión, que es la misma.
  const boxes = printed.map((p) => (mirror ? mirroredBox(copyFootprint(p)) : copyFootprint(p)));
  copied.forEach((row, cell) => {
    const wanted = row.map((copy, i): RestPose => (mirror
      ? mirroredPrintPose(sources[i], printed[i], copy, mirror)
      : { position: printed[i].position, rotation: printed[i].rotation }));
    // La copia entera se corre lo mismo que en armado, medido en su primera pieza sólida: sus partes no se separan.
    const to = centerOf(copyFootprint(row[lead]));
    const at = centerOf(boxes[lead]);
    const move: [number, number] = [printAt[0] + to[0] - from[0] - at[0], printAt[1] + to[1] - from[1] - at[1]];
    row.forEach((copy, i) => {
      if (isReference(copy)) return;
      const { position: p, rotation } = wanted[i];
      items.push({ copy, cell, pose: { position: [p[0] + move[0], p[1], p[2] + move[1]], rotation }, box: shiftedXZ(boxes[i], move) });
    });
  });

  settleCopies(printScene, items, bedFor).forEach((pose, id) => poses.set(id, pose));
  return poses;
}

/** Objetos con la pose de impresión de `poses` guardada (los demás, la misma referencia). */
export function withPrintPoses<T extends SceneObject>(objects: readonly T[], poses: ReadonlyMap<string, RestPose>): T[] {
  return objects.map((o) => (poses.has(o.id) ? { ...o, restPose: poses.get(o.id) } : o));
}
