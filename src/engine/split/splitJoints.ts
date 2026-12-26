/**
 * @file src/engine/split/splitJoints.ts
 * @description Una unión de "dividir para imprimir" entre dos piezas que se tocan por un plano: la
 * cara de unión es la pieza alta recortada al prisma del contacto real y lejos de los demás planos;
 * ahí se ubican conectores (`layoutForCut`, reduciéndolos si no caben) y, en las islas de pared
 * con `type: 'lap'` (elección explícita: modifica la forma), un solape de borde (`splitLap.ts`).
 * Una sección más delgada que `minWallForConnectorMm` queda como corte liso para pegar (`glue`). La marca de pareja va en la
 * cara de unión si cabe (`splitLabels.ts`) y si no en la cara exterior (`splitOutsideLabel.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Vec3 } from '../../types/kura';
import { connectorFootprintRadius } from '../cutConnectorLayout';
import { buildConnectorSolid } from '../cutConnectorSolid';
import { engineWarning, type EngineWarning } from '../engineErrors';
import type { Cell, SplitBody } from './splitCell';
import type { CutPlaneSpec } from './splitCells';
import { buildLapSolids, type LapRejection } from './splitLap';
import { buildLooseDowelHoles, layoutType } from './splitLooseDowel';
import type { ConnectorRoom } from './splitConnectorRoom';
import { jointFaces, type JointFace } from './splitJointFace';
import { classifyContactIslands } from './splitJointIslands';
import { buildJointLabel } from './splitLabels';
import { buildOutsideDots, buildOutsideLabel } from './splitOutsideLabel';
import { holeDepth, placeConnectors, tooNarrowFor, type Placement, type Unplaced } from './splitJointPlace';
import { jointStrength } from './splitJointStrength';
import { buildMagnetPockets, magnetJointInfo, magnetStrength } from './splitMagnet';
import { ASSEMBLY_LIMITS } from '../operationLimits';
import { islandWidth } from './splitSections';
import type { SplitAxis, SplitConnectorOptions, SplitJointIsland, SplitJointKind, SplitJointMagnets, SplitJointStrength, SplitLabelPlacement, SplitLapInfo } from './splitTypes';

/** Aviso de una unión sin conector según por qué no llevó (`Unplaced`). */
const UNPLACED_WARNING: Record<Unplaced, { code: 'SPLIT_JOINT_GLUE_ONLY' | 'SPLIT_JOINT_NO_CONNECTOR'; reason?: string }> = {
  thin: { code: 'SPLIT_JOINT_GLUE_ONLY' },
  narrow: { code: 'SPLIT_JOINT_NO_CONNECTOR' },
  depth: { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'depth' },
  'near-cuts': { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'near-cuts' },
  'no-room': { code: 'SPLIT_JOINT_NO_CONNECTOR', reason: 'no-room' },
};

const NORMALS: Record<SplitAxis, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** Alcance de lo que sale de una cara hacia la celda vecina (conector o solape), mm. */
export function jointReach(c: SplitConnectorOptions | null, lapHeight: number): number {
  if (!c) return 0;
  const lap = c.type === 'lap' ? lapHeight + c.tolerance : 0;
  return Math.max(c.type === 'lap' ? 0 : holeDepth(c), lap);
}

export interface JointInput {
  low: SplitBody;
  high: SplitBody;
  axis: SplitAxis;
  coord: number;
  /** Largo de la celda alta en el eje (para que quepan alojamiento o ranura). */
  span: number;
  /** Largo de la celda baja en el eje (fondo para el tarugo suelto). */
  lowSpan: number;
  /** Contacto real orientado; no se libera. */
  contact: CrossSection;
  bounds: number[][];
  label: string;
  connector: SplitConnectorOptions | null;
  lapHeightMm: number;
  labels: 'none' | 'engraved';
  labelPlacement: 'auto' | 'joint' | 'outside';
  labelDepthMm: number;
  labelMinHeightMm: number;
  /** Firmeza activa: agranda o agrega conectores bajo el radio recomendado (ver `BedSplitExecuteOptions`). */
  reinforce?: boolean;
  /** Conectores ya puestos en otras uniones: el nuevo debe dejarles la pared mínima (y al exterior). */
  room?: ConnectorRoom;
  /** «Cola de milano pasante» aceptada: la ranura de la cola atraviesa la pieza alta a lo largo del deslizamiento. */
  dovetailThrough?: boolean;
  /** La unión se arma en el marco girado de un plano inclinado (`splitTiltedJoint.ts`). */
  tilted?: boolean;
  /** Celdas sobre el plano donde se tocan (`splitJointPairs.ts`): más de una si alguna pieza absorbió fragmentos. */
  cells: Cell[];
  /** Planos reales de la rejilla por eje, en el marco de la unión (sin rejilla, listas vacías). */
  planes: CutPlaneSpec[][];
}

export interface JointOutcome {
  kind: SplitJointKind;
  used: SplitConnectorOptions | null;
  centers: Vec3[];
  lap: SplitLapInfo | null;
  islands: SplitJointIsland[];
  clearance: number;
  engraved: number;
  labelPlacement: SplitLabelPlacement | null;
  labelHeightMm: number;
  strength: SplitJointStrength;
  magnets?: SplitJointMagnets;
}

/** Arma una unión: agrega a `low.adds`/`high.subs`/`low.subs` los sólidos y devuelve lo aplicado. */
export async function buildJoint(wasm: ManifoldToplevel, j: JointInput, warnings: EngineWarning[]): Promise<JointOutcome> {
  const { low, high, axis, coord } = j;
  // Cola de milano: en una ranura ciega no entra (la cabeza no pasa por el cuello) ni desliza (la ranura termina). Solo
  // se conserva recta y con «cola de milano pasante» (ranura que atraviesa la pieza alta a lo largo del deslizamiento);
  // si no, la unión usa espiga en su lugar (`SPLIT_DOVETAIL_BLIND`). En un plano inclinado el deslizamiento iría a lo
  // largo de la cara girada, que el orden de montaje no barre: también espiga.
  const blindDovetail = j.connector?.type === 'dovetail' && !(j.dovetailThrough && !j.tilted);
  const connector: SplitConnectorOptions | null = blindDovetail ? { ...j.connector!, type: 'dowel' } : j.connector;
  const throughDovetail = j.connector?.type === 'dovetail' && !blindDovetail;
  const pair = { label: j.label, a: low.code, b: high.code };
  const handles: Array<{ delete: () => void }> = [];
  const own = <T extends { delete: () => void }>(h: T): T => {
    handles.push(h);
    return h;
  };
  try {
    // Cara de unión y conectores: si en una cara no cabe ninguno se prueba la siguiente (`splitJointFace.ts`)
    let found: { face: JointFace; placed: Placement } | null = null;
    for (const face of jointFaces(wasm, j, jointReach(connector, j.lapHeightMm) + 0.5, connector?.type === 'lap', own)) {
      found = { face, placed: placeConnectors(wasm, j, face, connector, handles) };
      if (!connector || found.placed.used) break;
    }
    const { solid: face, section: faceSection, islands } = found!.face;
    const { centers, angles, requestedAt, depthFrom, used } = found!.placed;
    let { unplaced } = found!.placed;
    warnings.push(...found!.placed.warnings);
    let clearance = 0;
    if (used && (used.type === 'loose-dowel' || used.type === 'magnet')) {
      for (const [i, center] of centers.entries()) {
        const holes = used.type === 'magnet' ? buildMagnetPockets(wasm, axis, center, used, angles[i]) : buildLooseDowelHoles(wasm, axis, center, used);
        const inLow = own(low.m.intersect(holes.low));
        const inHigh = own(high.m.intersect(holes.high));
        clearance += inLow.volume() + inHigh.volume();
        low.subs.push(holes.low);
        high.subs.push(holes.high);
      }
    } else if (used && used.type !== 'lap') {
      // Ranura pasante de la cola de milano: atraviesa la pieza alta; cuenta solo lo que quita del material
      const hb = high.m.boundingBox();
      const through = throughDovetail ? 2 * Math.max(hb.max[0] - hb.min[0], hb.max[1] - hb.min[1], hb.max[2] - hb.min[2]) + 2 : undefined;
      for (const center of centers) {
        const male = buildConnectorSolid(wasm, layoutType(used.type), axis, center, used.size, used.depth, 0);
        const female = buildConnectorSolid(wasm, layoutType(used.type), axis, center, used.size, used.depth, used.tolerance, through);
        const maleIn = male.trimByPlane(NORMALS[axis], coord);
        const femaleIn = through !== undefined ? high.m.intersect(female) : female.trimByPlane(NORMALS[axis], coord);
        clearance += femaleIn.volume() - maleIn.volume();
        maleIn.delete();
        femaleIn.delete();
        low.adds.push(male);
        high.subs.push(female);
      }
    }
    // Solape de borde (solo si se eligió `lap`)
    let lap: SplitLapInfo | null = null;
    let lapZone: CrossSection | undefined;
    const lapAccepted: boolean[] = [];
    const lapOn = connector && connector.type === 'lap';
    const lapDeep = lapOn && j.span > j.lapHeightMm + connector.tolerance + 1;
    if (lapOn && !lapDeep && unplaced !== 'thin') unplaced = 'depth';
    if (lapDeep) {
      const thin = islands;
      const rejected: LapRejection = { islands: 0, tongueMm: Infinity, grooveWallMm: Infinity };
      const solids = thin.length > 0 ? buildLapSolids(wasm, thin, axis, coord, j.lapHeightMm, connector.tolerance, rejected, lapAccepted) : null;
      if (rejected.islands > 0) {
        warnings.push(engineWarning('SPLIT_LAP_NOT_PRINTABLE', {
          ...pair, tongue: rejected.tongueMm, groove: rejected.grooveWallMm, min: ASSEMBLY_LIMITS.minPrintableWallMm,
        }));
      }
      if (solids) {
        const tongueIn = own(low.m.intersect(solids.tongue));
        const grooveIn = own(high.m.intersect(solids.groove));
        clearance += grooveIn.volume() - (solids.tongue.volume() - tongueIn.volume());
        low.adds.push(solids.tongue);
        high.subs.push(solids.groove);
        lap = { islands: solids.islands, heightMm: j.lapHeightMm, tongueMm: solids.tongueMm, clearanceMm: connector.tolerance };
        lapZone = own(wasm.CrossSection.union(thin));
      }
    }
    const kind: SplitJointKind = used ? 'connector' : lap ? 'lap' : 'glue';
    if (blindDovetail && used) warnings.push(engineWarning('SPLIT_DOVETAIL_BLIND', { ...pair, tilted: j.tilted ? 1 : 0 }));
    if (connector && kind === 'glue') {
      const { code, reason } = UNPLACED_WARNING[unplaced ?? 'narrow'];
      warnings.push(engineWarning(code, { ...pair, ...(reason ? { reason } : {}) }));
    }
    const islandInfo = classifyContactIslands(j.contact, islands, axis, centers, lap ? lapAccepted : undefined);
    const gluedIslands = islandInfo.filter((i) => i.kind === 'glue');
    const glued = gluedIslands.length;
    // Solo se culpa al ancho de las islas donde de verdad no cabe el conector (en el solape, las que rechazó por delgadas)
    const narrow = (isl: SplitJointIsland) => (connector?.type === 'lap' ? lapDeep === true : connector !== null && tooNarrowFor(isl, connector));
    // Unas islas con conector o solape y otras no: esas partes son solo para pegar
    if (kind !== 'glue' && glued > 0) {
      const thinnest = Math.min(...gluedIslands.map((i) => i.usableWidthMm ?? i.minWidthMm));
      const uncovered = !gluedIslands.every(narrow);
      warnings.push(engineWarning('SPLIT_JOINT_PARTIAL_GLUE', {
        ...pair, glued, total: islandInfo.length, width: thinnest, ...(uncovered ? { reason: 'uncovered' } : {}),
      }));
    }
    // Marca de pareja
    let engraved = 0;
    let labelPlacement: SplitLabelPlacement | null = null;
    let labelHeightMm = 0;
    if (j.labels === 'engraved') {
      // Profundidad limitada a una fracción del espesor local (la isla más delgada de la cara)
      const wall = islands.length > 0 ? Math.min(...islands.map((isl) => islandWidth(isl))) : Infinity;
      const maxDepth = ASSEMBLY_LIMITS.labelDepthWallFraction * wall;
      const depthMm = Math.min(j.labelDepthMm, maxDepth);
      if (depthMm < j.labelDepthMm - 1e-9) {
        warnings.push(engineWarning('SPLIT_LABEL_DEPTH_CLAMPED', { label: j.label, depth: depthMm, requested: j.labelDepthMm, wall }));
      }
      let solids: { forLow: Manifold; forHigh: Manifold; heightMm: number } | null = null;
      if (j.labelPlacement !== 'outside') {
        const radius = used && used.type !== 'lap' ? connectorFootprintRadius(layoutType(used.type), used.size, used.tolerance) : 0;
        const inJoint = await buildJointLabel(wasm, {
          text: j.label, axis, coord, high: face, connectorCenters: centers, connectorRadius: radius,
          depthMm, minHeightMm: j.labelMinHeightMm, exclude: lapZone,
        });
        if (inJoint) {
          solids = inJoint;
          labelPlacement = 'joint';
        }
      }
      if (!solids && j.labelPlacement !== 'joint') {
        const highGap = lap ? lap.heightMm + lap.clearanceMm + 1.5 : 1;
        for (const h of [Math.max(j.labelMinHeightMm, 5), j.labelMinHeightMm]) {
          solids = await buildOutsideLabel(wasm, {
            text: j.label, axis, coord, contact: faceSection.isEmpty() ? j.contact : faceSection, low: low.m, high: high.m,
            highGapMm: highGap, depthMm, heightMm: h,
          });
          if (solids) break;
        }
        if (solids) labelPlacement = 'outside';
      }
      // Marca mínima de puntos cuando el texto no cabe ni por fuera
      if (!solids && j.labelPlacement !== 'joint') {
        solids = buildOutsideDots(wasm, {
          text: j.label, axis, coord, contact: faceSection.isEmpty() ? j.contact : faceSection, low: low.m, high: high.m,
          highGapMm: lap ? lap.heightMm + lap.clearanceMm + 1.5 : 1, depthMm,
        });
        if (solids) {
          labelPlacement = 'dots';
          warnings.push(engineWarning('SPLIT_LABEL_DOTS', { ...pair }));
        }
      }
      if (solids) {
        const inLow = low.m.intersect(solids.forLow);
        const inHigh = high.m.intersect(solids.forHigh);
        engraved += inLow.volume() + inHigh.volume();
        inLow.delete();
        inHigh.delete();
        low.subs.push(solids.forLow);
        high.subs.push(solids.forHigh);
        labelHeightMm = solids.heightMm;
      } else {
        warnings.push(engineWarning('SPLIT_LABEL_SKIPPED', { ...pair, min: j.labelMinHeightMm }));
      }
    }
    const magnet = connector?.type === 'magnet';
    const strength = magnet
      ? magnetStrength(used, requestedAt, centers, j.contact.area(), islandInfo, narrow)
      // El solape no se registra como conector aplicado (`used`), pero la unión lo tiene: firmeza «regular»
      : jointStrength(used ?? (lap ? connector : null), requestedAt, centers, j.contact.area(), islandInfo, depthFrom, narrow);
    if (strength.level === 'weak') {
      warnings.push(engineWarning('SPLIT_JOINT_WEAK', { ...pair, count: strength.count, area: Math.round(1000 * strength.areaRatio) / 10, reason: strength.reasons[0] }));
    }
    const magnets = used && magnet ? magnetJointInfo(used, centers.length) : undefined;
    return { kind, used, centers, lap, islands: islandInfo, clearance, engraved, labelPlacement, labelHeightMm, strength, ...(magnets ? { magnets } : {}) };
  } finally {
    for (const h of handles) h.delete();
  }
}
