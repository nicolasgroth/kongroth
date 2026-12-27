/**
 * @file src/engine/split/splitJointInput.ts
 * @description Datos de una unión de "dividir para imprimir" que comparten quien la arma (`splitJoints.ts`), quien ubica
 * sus conectores (`splitJointPlace.ts`) y el marco inclinado (`splitTiltedJoint.ts`). Solo tipos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CrossSection } from 'manifold-3d';
import type { Cell, SplitBody } from './splitCell';
import type { CutPlaneSpec } from './splitCells';
import type { ConnectorRoom } from './splitConnectorRoom';
import type { SplitAxis, SplitConnectorOptions } from './splitTypes';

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
