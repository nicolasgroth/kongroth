/**
 * @file src/engine/split/splitJointPlace.ts
 * @description Qué conector lleva una unión de "dividir para imprimir" y dónde: prueba tamaños y cantidades de mayor a
 * menor sobre la cara de unión (`splitJointFace.ts`), exige la pared mínima al exterior y a los conectores de otras
 * uniones (`splitConnectorRoom.ts`) y mide con rayos el fondo de las dos piezas. Si no cabe ninguno, dice por qué
 * (`Unplaced`): es el motivo que llega al usuario.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Vec3 } from '../../types/kura';
import { CONNECTOR_MIN_WALL_MM } from '../cutConnectorChecks';
import { connectorFootprintRadius, layoutForCut } from '../cutConnectorLayout';
import { engineWarning, type EngineWarning } from '../engineErrors';
import { ASSEMBLY_LIMITS, OPERATION_DEFAULTS, OPERATION_RANGES } from '../operationLimits';
import type { Capsule } from './assemblyConnectors';
import { recommendedConnectorRadius, reinforcementCap } from './assemblyConnectors';
import type { SplitBody } from './splitCell';
import { AxisRayMesh, materialAlongAxis } from '../jointRays';
import type { JointFace } from './splitJointFace';
import { orientedToWorld } from './splitLabels';
import type { JointInput } from './splitJointInput';
import { admitsConnector, depthByRays, eligibleIslands, SPLIT_JOINT_FIRM_WALL_MM, SPLIT_JOINT_WALL_MM } from './splitJointStrength';
import { layoutType } from './splitLooseDowel';
import { magnetEligibleIslands, magnetMargin, placeMagnets, twoSidedHoleDepth } from './splitMagnet';
import { AXIS_INDEX, islandWidth } from './splitSections';
import type { SplitConnectorOptions, SplitJointIsland } from './splitTypes';

const MIN_WALL_DEFAULT = OPERATION_DEFAULTS.split.minWallForConnectorMm;
const ASSEMBLY_MAX_COUNT = OPERATION_RANGES.cut.connectorCount.max;

/**
 * Por qué una unión no llevó conector:
 * - `thin`: toda la sección es más delgada que `minWallForConnectorMm` (corte liso a propósito).
 * - `narrow`: en ninguna parte de la sección cabe el conector mínimo con sus paredes.
 * - `depth`: una de las piezas no tiene fondo para el alojamiento.
 * - `near-cuts`: la sección alcanza, pero no lo que queda de ella lejos de los demás cortes.
 * - `no-room`: hay sección, pero ningún lugar deja la pared mínima al exterior y a los conectores vecinos.
 */
export type Unplaced = 'thin' | 'narrow' | 'depth' | 'near-cuts' | 'no-room';

/** Lo que quedó en una cara. Sin conector, `used` es `null` y `unplaced` dice por qué. */
export interface Placement {
  used: SplitConnectorOptions | null;
  centers: Vec3[];
  /** Orientación de cada alojamiento en el plano (imanes de bloque). */
  angles: number[];
  /** Conector pedido para esta unión (con tamaño automático, el recomendado). */
  requestedAt: SplitConnectorOptions | null;
  /** Profundidad pedida, si se acortó. */
  depthFrom: number | null;
  unplaced?: Unplaced;
  warnings: EngineWarning[];
}

/** Profundidad del alojamiento con su pared. */
export const holeDepth = (c: SplitConnectorOptions) => Math.max(0.8, c.depth + c.tolerance) + CONNECTOR_MIN_WALL_MM;

/**
 * Variantes del conector de mayor a menor, para reducirlo si no cabe. Con `recommended` (firmeza
 * activa, ya acotado por `reinforcementCap`) y un conector bajo ese radio, antes prueba agrandarlo al
 * recomendado y luego agregar uno más.
 */
function connectorLadder(c: SplitConnectorOptions, recommended?: (count: number) => number, autoSingleSize?: number): SplitConnectorOptions[] {
  const out: SplitConnectorOptions[] = [];
  if (recommended && c.size < recommended(c.count) - 1e-6) {
    out.push({ ...c, size: recommended(c.count) });
    out.push({ ...c, size: Math.max(c.size, recommended(c.count + 1)), count: c.count + 1 });
  }
  out.push(c);
  // Tamaño automático: si solo cabe un conector, ese uno lleva el radio recomendado para uno solo (más grande),
  // no el que se calculó para repartir el área entre varios (si no, la unión queda débil sin necesidad).
  if (c.count > 1 && autoSingleSize !== undefined && autoSingleSize > c.size + 1e-6) out.push({ ...c, count: 1, size: autoSingleSize });
  if (c.count > 1) out.push({ ...c, count: 1 });
  for (const f of [0.75, 0.5]) if (c.size * f >= 1.5) out.push({ ...c, size: c.size * f, count: 1 });
  return out;
}

/**
 * Pedido de una unión con tamaño automático: radio recomendado para su contacto y la pieza que sostiene,
 * sin pasar de la cuarta parte de la isla más ancha ni de la profundidad (el mismo tope de la firmeza activa),
 * y sin bajar del mínimo recomendado cuando la sección lo permite. Devuelve el conector sin la marca `sizeAuto`.
 */
function autoRequest(c: SplitConnectorOptions, area: number, dim: number, width: number): SplitConnectorOptions {
  const { sizeAuto: _auto, ...rest } = c;
  const rec = recommendedConnectorRadius(area, c.count, dim);
  const cap = Math.min(ASSEMBLY_LIMITS.maxReinforceWidthFraction * width, c.depth);
  const size = Math.max(Math.min(rec, cap), Math.min(rec, ASSEMBLY_LIMITS.minConnectorRadiusMm));
  return { ...rest, size };
}

/** Pared extra con la que se reintenta la ubicación para alejar los centros del borde (mm). */
const RETRY_EXTRA_WALL_MM = 2;

/**
 * Ubica los conectores `c` en la cara: resta la zona prohibida por los conectores de otras uniones y
 * exige, con el modelo de la validación de armado, la pared mínima al exterior y a lo ya puesto. Salvo
 * imanes, prueba primero con la pared cómoda (`SPLIT_JOINT_FIRM_WALL_MM`: con espacio, los alojamientos no
 * quedan al ras del borde ni en las esquinas de la zona segura) y luego con la mínima; si el registro no cumple,
 * reintenta con más margen al borde (mueve los centros hacia adentro). `null` si no cabe.
 */
function placeRung(
  wasm: ManifoldToplevel, j: JointInput, face: Manifold, c: SplitConnectorOptions,
  lt: ReturnType<typeof layoutType>, handles: Array<{ delete: () => void }>, layoutSize?: number,
): { centers: Vec3[]; caps: Capsule[] } | null {
  const a = AXIS_INDEX[j.axis];
  const from = j.coord - (c.type === 'loose-dowel' || c.type === 'magnet' ? twoSidedHoleDepth(c) : 0.5);
  const to = j.coord + holeDepth(c);
  // Imanes: van al ras con su propia ubicación (`splitMagnet.ts`); la pared cómoda es para los alojamientos de machos y tarugos
  const comfy = c.type === 'magnet' ? [] : [SPLIT_JOINT_FIRM_WALL_MM];
  const walls = [...comfy, SPLIT_JOINT_WALL_MM, ...(j.room ? [SPLIT_JOINT_WALL_MM + RETRY_EXTRA_WALL_MM] : [])];
  for (const wall of walls) {
    let target = face;
    if (j.room) {
      const margin = connectorFootprintRadius(lt, c.size, c.tolerance + wall) + 0.02;
      const ko = j.room.keepOut(wasm, j.axis, from, to, connectorFootprintRadius(lt, c.size, c.tolerance), margin);
      if (ko) {
        handles.push(ko);
        target = face.subtract(ko);
        handles.push(target);
      }
    }
    // `layoutSize`: radio de ubicación propio (imanes de caja: su ancho); la zona de otras uniones usa el de `c`.
    const layout = layoutForCut(target, j.axis, j.coord + 0.01, { ...c, type: lt, ...(layoutSize !== undefined ? { size: layoutSize, tolerance: 0 } : {}) }, wall);
    // La pared cómoda no puede dejar islas sin conector que la mínima sí cubriría
    const skipped = comfy.includes(wall) ? layout.skippedIslands > 0 : layout.skippedIslands >= layout.islands;
    if (!(layout.centers.length > 0 && layout.enoughRoom) || skipped) continue;
    const centers = layout.centers.map((p) => {
      const q = [...p] as Vec3;
      q[a] = j.coord;
      return q;
    });
    if (!j.room) return { centers, caps: [] };
    const caps = j.room.capsulesFor(j.label, j.axis, j.coord, c, centers, j.low, j.high);
    if (j.room.check(caps, j.low, j.high).every(Boolean)) return { centers, caps };
  }
  return null;
}

/**
 * Si lo que falta es fondo: `c` cabría con la sección prolongada recta, pero en ese lugar la pieza (o lo que hay hasta
 * una cavidad) es más corta que el alojamiento con su pared. Se mira solo el centro: si lo que se cierra son los
 * costados, el motivo es la pared, no el fondo.
 */
function lacksDepth(wasm: ManifoldToplevel, j: JointInput, face: JointFace, c: SplitConnectorOptions, handles: Array<{ delete: () => void }>): boolean {
  const own = <T extends { delete: () => void }>(h: T): T => {
    handles.push(h);
    return h;
  };
  const a = AXIS_INDEX[j.axis];
  const column = own(own(face.section.extrude(2 * holeDepth(c) + 2)).translate([0, 0, j.coord - 1]));
  const placed = placeRung(wasm, { ...j, room: undefined }, own(orientedToWorld(column, j.axis)), c, layoutType(c.type), handles);
  if (!placed) return false;
  const [high, low] = [new AxisRayMesh(j.high.m), new AxisRayMesh(j.low.m)];
  const hole = c.depth + c.tolerance + SPLIT_JOINT_WALL_MM;
  const base = c.type === 'loose-dowel' || c.type === 'magnet' ? hole : SPLIT_JOINT_WALL_MM;
  return placed.centers.every((p) => materialAlongAxis(high, p, a, 1, 0) < hole || materialAlongAxis(low, p, a, -1, 0) < base);
}

/** Medida mayor de la pieza más chica (por volumen) de la unión, para la regla de firmeza. */
function smallerPieceDim(low: SplitBody, high: SplitBody): number {
  const m = low.m.volume() <= high.m.volume() ? low.m : high.m;
  const bb = m.boundingBox();
  return Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]);
}

/** Si en la isla no cabe el conector mínimo con sus paredes (el ancho es de verdad el motivo de que quede sin él). */
export function tooNarrowFor(isl: SplitJointIsland, c: SplitConnectorOptions): boolean {
  // El ancho útil viene redondeado a 0,01 mm
  const radius = (isl.usableWidthMm ?? isl.minWidthMm) / 2 + 0.005;
  return c.type === 'magnet' ? radius < magnetMargin(c) : !admitsConnector(radius, c);
}

/** Si en alguna isla cabe un conector con sus paredes. */
const eligible = (islands: CrossSection[], c: SplitConnectorOptions) =>
  (c.type === 'magnet' ? magnetEligibleIslands(islands, c) : eligibleIslands(islands, c)) > 0;

const isThin = (islands: CrossSection[], minWall: number) => islands.length > 0 && islands.every((isl) => islandWidth(isl) < minWall);

/** Si la sección del contacto (entera, sin alejarla de otros cortes) cumple `test`. */
function contactHas(j: JointInput, test: (islands: CrossSection[]) => boolean): boolean {
  const parts = j.contact.decompose();
  const ok = test(parts);
  for (const p of parts) p.delete();
  return ok;
}

/**
 * Ubica los conectores de `j` en `face` y registra su lugar en `j.room`. El solape no pasa por aquí (lo arma
 * `buildJoint`): solo devuelve si la sección es delgada. Los manifolds intermedios quedan en `handles`.
 */
export function placeConnectors(
  wasm: ManifoldToplevel, j: JointInput, face: JointFace, connector: SplitConnectorOptions | null, handles: Array<{ delete: () => void }>,
): Placement {
  const warnings: EngineWarning[] = [];
  const pair = { label: j.label, a: j.low.code, b: j.high.code };
  const { islands } = face;
  const none = (unplaced?: Unplaced, requestedAt: SplitConnectorOptions | null = null): Placement =>
    ({ used: null, centers: [], angles: [], requestedAt, depthFrom: null, unplaced, warnings });
  if (!connector) return none();
  const minWall = connector.minWallForConnectorMm ?? MIN_WALL_DEFAULT;
  /** Motivo cuando no queda sección donde poner uno: el ancho del contacto o, si ese alcanza, la cercanía de otros cortes. */
  const noSection = (c: SplitConnectorOptions): Unplaced =>
    (contactHas(j, (all) => isThin(all, minWall)) ? 'thin' : contactHas(j, (all) => c.type === 'lap' || eligible(all, c)) ? 'near-cuts' : 'narrow');
  // Pared más delgada que el mínimo en todas las islas: corte liso para pegar, sin deformar. Los imanes no usan ese
  // mínimo (les basta la pared de su hueco): solo cambia el motivo si al final no cupo ninguno.
  const thin = isThin(islands, minWall);
  if (thin && connector.type !== 'magnet') return none(noSection(connector));
  if (connector.type === 'lap') return none(face.solid.isEmpty() ? noSection(connector) : undefined);
  const lt = layoutType(connector.type);
  const place = (c: SplitConnectorOptions, size?: number) => placeRung(wasm, j, face.solid, c, lt, handles, size);
  /** Motivo cuando ningún tamaño encontró lugar. */
  const crowded = (c: SplitConnectorOptions): Unplaced =>
    (!eligible(islands, c) ? noSection(c) : lacksDepth(wasm, j, face, c, handles) ? 'depth' : 'no-room');
  if (connector.type === 'magnet') {
    // Imanes: misma ubicación que los conectores; cantidad automática o fija, sin achicar (el imán es fijo)
    if (face.solid.isEmpty()) return none(noSection(connector), connector);
    const m = placeMagnets({ ...j, wasm }, islands, connector, place, (caps) => j.room?.add(caps), warnings, pair);
    if (!m.used) return none(crowded({ ...connector, count: 1 }), m.requested);
    return { used: m.used, centers: m.centers, angles: m.angles, requestedAt: m.requested, depthFrom: null, warnings };
  }
  // El tarugo suelto también agujerea la pieza baja: necesita fondo a ambos lados del plano
  if (holeDepth(connector) >= j.span || (connector.type === 'loose-dowel' && holeDepth(connector) >= j.lowSpan)) return none('depth');
  if (face.solid.isEmpty()) return none(noSection(connector));
  const area = j.contact.area();
  const dim = j.reinforce || connector.sizeAuto ? smallerPieceDim(j.low, j.high) : 0;
  // Tope relativo a la sección: la isla más ancha que admite conector
  const width = Math.max(0, ...islands.map((isl) => islandWidth(isl)).filter((wd) => wd >= minWall));
  // Tamaño automático: el pedido de esta unión es su radio recomendado (acotado por la sección y la profundidad)
  const requested = connector.sizeAuto ? autoRequest(connector, area, dim, width) : connector;
  const cap = reinforcementCap(requested.size, width, requested.depth);
  const autoSingle = connector.sizeAuto ? autoRequest({ ...connector, count: 1 }, area, dim, width).size : undefined;
  const ladder = connectorLadder(requested, j.reinforce ? (n) => Math.min(cap, recommendedConnectorRadius(area, n, dim)) : undefined, autoSingle);
  // Uniones firmes: con tamaño automático o firmeza activa, cada isla que admite conector recibe al
  // menos uno (se prueba primero). Un tamaño y cantidad elegidos a mano se respetan.
  const perIsland = connector.sizeAuto || j.reinforce ? Math.min(ASSEMBLY_MAX_COUNT, eligibleIslands(islands, requested)) : 0;
  if (perIsland > requested.count) ladder.unshift({ ...requested, count: perIsland });
  let hit: { c: SplitConnectorOptions; centers: Vec3[]; caps: Capsule[] } | null = null;
  for (const c of ladder) {
    const found = place(c);
    if (!found) continue;
    hit = { c, ...found };
    break;
  }
  // El más chico que se probó: si ni ese cabe, su motivo es el de la unión
  if (!hit) return none(crowded(ladder[ladder.length - 1]), requested);
  // Profundidad medida con rayos en ambas piezas: no atraviesa ni deja menos de la pared mínima
  const rays = depthByRays(j.low.m, j.high.m, j.axis, hit.centers, hit.c);
  if (rays.depth === null) return none('depth', requested);
  j.room?.add(hit.caps);
  let used = hit.c;
  let depthFrom: number | null = null;
  if (rays.depth < used.depth - 1e-9) {
    depthFrom = used.depth;
    used = { ...used, depth: rays.depth };
    warnings.push(engineWarning('SPLIT_CONNECTOR_DEPTH_REDUCED', { ...pair, depth: rays.depth, requested: depthFrom }));
  }
  if (used !== requested && (used.size < requested.size || used.count < Math.min(requested.count, connector.count))) {
    warnings.push(engineWarning('SPLIT_CONNECTOR_REDUCED', { ...pair, count: used.count, size: used.size }));
  }
  // Menos conectores aunque más grandes es una reducción (ya avisada), no un refuerzo.
  if (used.count >= requested.count && (used.size > requested.size + 1e-6 || used.count > requested.count)) {
    warnings.push(engineWarning('SPLIT_CONNECTOR_REINFORCED', {
      ...pair, requested: requested.size, size: used.size, requestedCount: requested.count, count: used.count,
    }));
  }
  return { used, centers: hit.centers, angles: [], requestedAt: requested, depthFrom, warnings };
}
