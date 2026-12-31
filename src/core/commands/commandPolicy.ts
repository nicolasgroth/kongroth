/**
 * @file src/core/commands/commandPolicy.ts
 * @description Fuente única de verdad del acceso (lectura o escritura) de cada comando del
 * Command Bus de Kongroth. La consumen el servidor MCP (rechazo en servidor), el puente WebSocket
 * y el cliente del puente en la UI (`src/utils/mcpBridgeClient.ts`). Módulo puro, sin dependencias
 * de Node, para poder importarse también desde el frontend.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CoreCommandName, KuraCommandName } from './commandNames';
import { moduleCommandAccess, moduleToolCommands } from '../modules/moduleQueries';
import type { ModuleCommandName } from '../modules/registry';

export type { KuraCommandName } from './commandNames';

/** Tipo de acceso de un comando: `read` no modifica escena ni disco; `write` sí. */
export type CommandAccess = 'read' | 'write';

/**
 * Acceso declarado para cada comando del núcleo. El tipo `Record<CoreCommandName, …>` obliga a declarar
 * cualquier comando nuevo en compilación. Las exportaciones son `write` porque escriben en disco. Los comandos de
 * los módulos traen su acceso en el manifiesto (la prueba de paridad exige que cada uno tenga manejador).
 */
const CORE_COMMAND_ACCESS: Readonly<Record<CoreCommandName, CommandAccess>> = {
  get_scene_state: 'read',
  capture_viewport: 'read',
  analyze_printability: 'read',
  detect_structures: 'read',
  // Revalida el armado de un grupo dividido; no cambia la escena.
  validate_assembly: 'read',
  // Instrucciones de armado de un grupo dividido: se calculan, no cambian la escena.
  get_assembly_instructions: 'read',
  measure_distance: 'read',
  measure_object: 'read',
  measure_capacity: 'read',
  diagnose_mesh: 'read',
  // Comprobar enroscado entre dos objetos: mide interferencia y holgura sin cambiar la escena.
  check_screw_fit: 'read',
  create_primitive: 'write',
  update_primitive_params: 'write',
  transform_object: 'write',
  delete_object: 'write',
  duplicate_object: 'write',
  boolean_operation: 'write',
  hollow_object: 'write',
  plane_cut: 'write',
  // Con dryRun solo planifica, pero el comando es de escritura (la ejecución reemplaza el objeto).
  // Con dryRun solo analiza; aplicar cambia la transformación del bloque (un paso de deshacer).
  fit_to_bed: 'write',
  split_disconnected: 'write',
  group_objects: 'write',
  ungroup: 'write',
  combine_objects: 'write',
  separate_bodies: 'write',
  split_by_color: 'write',
  apply_texture: 'write',
  paint_object: 'write',
  import_svg: 'write',
  set_printer_profile: 'write',
  set_unit_system: 'write',
  export_stl: 'write',
  export_3mf: 'write',
  export_obj: 'write',
  generate_mold: 'write',
  project_on_surface: 'write',
  simplify_mesh: 'write',
  refine_mesh: 'write',
  create_thread: 'write',
  create_thread_pair: 'write',
  create_screw_container: 'write',
  create_pipe_coupling: 'write',
  convex_hull: 'write',
  align_objects: 'write',
  set_material: 'write',
  colorize_structures: 'write',
  extract_structure: 'write',
  mirror_object: 'write',
  repair_mesh: 'write',
  set_object_role: 'write',
  // Recetas: leer, describir y validar no tocan la escena; ejecutar (también con `dryRun`) es escritura.
  list_recipes: 'read',
  describe_recipe: 'read',
  validate_recipe: 'read',
  run_recipe: 'write',
  smooth_mesh: 'write',
  // Orientar para imprimir: solo mide y ordena orientaciones; aplicar una es `apply_orientation`.
  orient_for_print: 'read',
  apply_orientation: 'write',
  add_magnet_pocket: 'write',
  add_screw_boss: 'write',
  add_keyhole: 'write',
  add_cable_pass: 'write',
  // Repartir en placas: con dryRun solo planifica; aplicar crea placas y mueve piezas (un paso de deshacer).
  arrange_on_plates: 'write',
  // Con dryRun solo calcula las posiciones, pero el comando es de escritura (aplicar crea las copias).
  pattern_linear: 'write',
  pattern_circular: 'write',
  // Placas (lote P8): listar no cambia nada; el resto cambia la escena (un paso de deshacer) o el estado de vista
  // (placa activa, modo imprimir/armado), que también es escritura.
  list_plates: 'read',
  create_plate: 'write',
  rename_plate: 'write',
  delete_plate: 'write',
  set_active_plate: 'write',
  move_to_plate: 'write',
  spread_one_plate_per_object: 'write',
  set_plate_bed: 'write',
  set_layout: 'write',
  // Datos del proyecto (descripción, notas, autor): leer no cambia nada; escribir no toca la escena ni el historial.
  get_project_info: 'read',
  set_project_info: 'write',
};

/** Acceso de cada comando: los del núcleo más los que declaran los módulos. */
export const COMMAND_ACCESS: Readonly<Record<KuraCommandName, CommandAccess>> = Object.freeze({
  ...CORE_COMMAND_ACCESS,
  ...(moduleCommandAccess() as Record<ModuleCommandName, CommandAccess>),
});

/** Indica si el nombre corresponde a un comando conocido del Command Bus. */
export function isKnownCommand(command: string): command is KuraCommandName {
  return Object.prototype.hasOwnProperty.call(COMMAND_ACCESS, command);
}

/** Indica si un comando es de solo lectura. Comandos desconocidos se tratan como escritura. */
export function isReadCommand(command: string): boolean {
  return isKnownCommand(command) && COMMAND_ACCESS[command] === 'read';
}

/** Lista ordenada de comandos permitidos en modo Solo Lectura. */
export const READ_COMMANDS: readonly KuraCommandName[] = Object.freeze(
  (Object.keys(COMMAND_ACCESS) as KuraCommandName[]).filter((c) => COMMAND_ACCESS[c] === 'read')
);

/**
 * Comando del Command Bus que ejecuta cada herramienta MCP `kongroth_*`.
 * Permite anotar `readOnlyHint` en la lista de herramientas con la misma fuente de verdad.
 */
export const TOOL_COMMANDS: Readonly<Record<string, KuraCommandName>> = Object.freeze({
  // Herramientas de los módulos (su manifiesto dice qué comando ejecuta cada una).
  ...(moduleToolCommands() as Record<string, KuraCommandName>),
  kongroth_get_scene_state: 'get_scene_state',
  kongroth_create_primitive: 'create_primitive',
  kongroth_update_primitive_params: 'update_primitive_params',
  kongroth_transform_object: 'transform_object',
  kongroth_delete_object: 'delete_object',
  kongroth_boolean_operation: 'boolean_operation',
  kongroth_hollow_object: 'hollow_object',
  kongroth_plane_cut: 'plane_cut',
  kongroth_fit_to_bed: 'fit_to_bed',
  kongroth_split_disconnected: 'split_disconnected',
  kongroth_group_objects: 'group_objects',
  kongroth_ungroup: 'ungroup',
  kongroth_combine_objects: 'combine_objects',
  kongroth_separate_bodies: 'separate_bodies',
  kongroth_split_by_color: 'split_by_color',
  kongroth_apply_texture: 'apply_texture',
  kongroth_paint_object: 'paint_object',
  kongroth_import_svg: 'import_svg',
  kongroth_set_units: 'set_unit_system',
  kongroth_set_printer_profile: 'set_printer_profile',
  kongroth_export_stl: 'export_stl',
  kongroth_export_3mf: 'export_3mf',
  kongroth_export_obj: 'export_obj',
  kongroth_capture_viewport: 'capture_viewport',
  kongroth_generate_mold: 'generate_mold',
  kongroth_project_on_surface: 'project_on_surface',
  kongroth_analyze_printability: 'analyze_printability',
  kongroth_simplify_mesh: 'simplify_mesh',
  kongroth_refine_mesh: 'refine_mesh',
  kongroth_create_thread: 'create_thread',
  kongroth_create_thread_pair: 'create_thread_pair',
  kongroth_create_screw_container: 'create_screw_container',
  kongroth_create_pipe_coupling: 'create_pipe_coupling',
  kongroth_convex_hull: 'convex_hull',
  kongroth_align_objects: 'align_objects',
  kongroth_set_material: 'set_material',
  kongroth_detect_structures: 'detect_structures',
  kongroth_colorize_structures: 'colorize_structures',
  kongroth_extract_structure: 'extract_structure',
  kongroth_mirror_object: 'mirror_object',
  kongroth_validate_assembly: 'validate_assembly',
  kongroth_get_assembly_instructions: 'get_assembly_instructions',
  kongroth_measure_distance: 'measure_distance',
  kongroth_measure_object: 'measure_object',
  kongroth_measure_capacity: 'measure_capacity',
  kongroth_repair_mesh: 'repair_mesh',
  kongroth_diagnose_mesh: 'diagnose_mesh',
  kongroth_check_screw_fit: 'check_screw_fit',
  kongroth_set_object_role: 'set_object_role',
  kongroth_list_recipes: 'list_recipes',
  kongroth_describe_recipe: 'describe_recipe',
  kongroth_validate_recipe: 'validate_recipe',
  kongroth_run_recipe: 'run_recipe',
  kongroth_smooth_mesh: 'smooth_mesh',
  kongroth_orient_for_print: 'orient_for_print',
  kongroth_apply_orientation: 'apply_orientation',
  kongroth_add_magnet_pocket: 'add_magnet_pocket',
  kongroth_add_screw_boss: 'add_screw_boss',
  kongroth_add_keyhole: 'add_keyhole',
  kongroth_add_cable_pass: 'add_cable_pass',
  kongroth_list_plates: 'list_plates',
  kongroth_create_plate: 'create_plate',
  kongroth_rename_plate: 'rename_plate',
  kongroth_delete_plate: 'delete_plate',
  kongroth_set_active_plate: 'set_active_plate',
  kongroth_move_to_plate: 'move_to_plate',
  kongroth_spread_one_plate_per_object: 'spread_one_plate_per_object',
  kongroth_arrange_on_plates: 'arrange_on_plates',
  kongroth_pattern_linear: 'pattern_linear',
  kongroth_pattern_circular: 'pattern_circular',
  kongroth_set_plate_bed: 'set_plate_bed',
  kongroth_set_layout: 'set_layout',
  kongroth_get_project_info: 'get_project_info',
  kongroth_set_project_info: 'set_project_info',
});

/** Acceso de una herramienta MCP; herramientas no declaradas se tratan como escritura. */
export function toolAccess(toolName: string): CommandAccess {
  const command = TOOL_COMMANDS[toolName];
  return command ? COMMAND_ACCESS[command] : 'write';
}
