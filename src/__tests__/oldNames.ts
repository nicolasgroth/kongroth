/**
 * @file src/__tests__/oldNames.ts
 * @description Lugares donde los nombres anteriores del producto (Kurra Studio, Kura3D) se conservan a propósito, cada
 * uno con su motivo. La regla de `oldNames.test.ts` rechaza cualquier otra aparición en lo versionado.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

/** Los nombres que no deben volver. «kura» solo no está: es parte de identificadores internos y de la extensión `.kura`. */
export const OLD_NAME = /kurra|kura ?3d|kura prism|kura studio|kura emblem/gi;

export interface OldNameException {
  /** Archivos donde vale. */
  files: RegExp;
  /** Texto exacto que se permite dentro de esos archivos; sin él, el archivo completo queda fuera de la regla. */
  text?: RegExp;
  reason: string;
}

export const OLD_NAME_EXCEPTIONS: readonly OldNameException[] = [
  // Historial: cuenta lo que pasó con el nombre que tenía entonces.
  { files: /^docs\/(historico|mensajes)\//, reason: 'historial' },
  { files: /^docs\/(EVALUACIONES|DECISIONES|PLAN_CORRECCIONES|PLAN_CIERRE_24_DIC|PLAN_DESARROLLO|TRASPASO|ANEXO_DESPUES_DEL_24|FOCO_\w+)\.md$/, reason: 'registro de lo ya hecho' },
  { files: /^docs\/diseno\/CORRECCIONES_EVAL_GLOBAL\.md$/, reason: 'evidencia citada tal como se vio' },
  { files: /^docs\/diseno\/(PLACAS_3MF|FORMAS_SIMPLES)\.md$/, text: /Kurra Studio/, reason: 'medición y decisión con el nombre de entonces' },
  { files: /^CHANGELOG\.md$/, reason: 'versiones publicadas con el nombre anterior' },
  { files: /^(README|CLA)\.md$/, text: /antes Kurra Studio/, reason: 'aviso del cambio de nombre' },
  { files: /^docs\/guia\/guardar-y-recuperar\.md$/, text: /se llamaba Kurra Studio/, reason: 'aviso del cambio de nombre' },
  { files: /^docs\/MCP\.md$/, text: /entrada `kura3d`|~\/Kura3D\/exports/, reason: 'qué cambiar al actualizar el servidor MCP' },
  { files: /^(CLAUDE\.md|\.claude\/)/, reason: 'instrucciones de los agentes: se cambian cuando el autor lo confirme' },

  // Datos del usuario: cambiarlos pierde preferencias, borradores, recientes o claves guardadas.
  { files: /./, text: /(?<=['"`(])(kura3d|kurra)-[a-z0-9[-]+|kura3d-modules/, reason: 'claves de almacenamiento del navegador' },
  { files: /^src\/store\/__tests__\/leftSidebarAutoFold\.test\.tsx$/, text: /kura3d\.leftSidebar/, reason: 'clave de almacenamiento antigua' },
  { files: /^src-tauri\/(tauri\.conf\.json|src\/(ai|mcp)_credentials\.rs)$/, text: /com\.nicolasgroth\.kura3d/, reason: 'identificador de la app y almacén de claves' },

  { files: /^src-tauri\/windows\/previous-version\.(nsh|wxs)$/, text: /Kurra Studio|kura3d\.exe/, reason: 'los instaladores quitan la app con su nombre anterior' },

  // Contratos y nombres internos.
  { files: /^(src\/core\/recipes\/schema\/jsonSchema\.ts|docs\/recetas\/kura\.recipe-1\.schema\.json)$/, text: /github\.com\/nicolasgroth\/kura3d/, reason: '$id del esquema de recetas: es un identificador' },
  { files: /^src-tauri\/(Cargo\.(toml|lock)|src\/main\.rs)$/, text: /\bkura3d(_lib)?\b/, reason: 'paquete y librería de Rust: nombre interno' },

  // Lugares del proyecto que todavía se llaman así.
  { files: /^(README|SECURITY)\.md$|^docs\/TABLERO\.md$|package\.json$|^src-tauri\/Cargo\.toml$/, text: /github\.com\/nicolasgroth\/kurra3d/, reason: 'dirección del repositorio, que aún no se renombra' },
  { files: /^docs\/diseno\/COEXISTENCIA_CLASICO_FOCO\.md$/, text: /KURRA_FOCO_/, reason: 'nombre de archivos del historial' },
  { files: /./, text: /proyectos[\\/]+kura3d/, reason: 'carpeta del proyecto en el equipo del autor' },
  { files: /^e2e\/docs\/capturas-exportar-placas\.spec\.ts$/, text: /kurra-3-placas_separado\.3mf/, reason: 'archivo de muestra del autor' },

  // Pruebas que fijan medidas o huellas hechas con ese texto.
  { files: /^scripts\/comparar-figura\//, text: /Kurra/, reason: 'imágenes de referencia con huella fijada' },
  { files: /^src\/(engine|store)\/__tests__\/(threeMfPiecesBytes|exportBrand|piecesExportLlaveros\.store|slicerPlateBed\.store)\.test\.ts$/, text: /Kurra Studio/, reason: 'firma con que se fijaron las huellas del 3MF' },
  { files: /^src\/engine\/__tests__\/(engine|projectionRepeat|projectionSuggest|simplifyMeasure\.perf|textFont)\.test\.ts$/, text: /KURA ?3D/i, reason: 'texto de muestra con medidas fijadas' },

  // Lo que vigila que no vuelvan.
  { files: /^(src\/__tests__\/oldNames(\.test)?\.ts|e2e\/nombre-anterior\.ts)$/, reason: 'esta regla' },
  { files: /^(e2e\/qa25g-marca\.spec\.ts|src\/components\/__tests__\/AboutDialog\.test\.tsx)$/, text: /kura3d/, reason: 'comprueba que no aparezca' },
];
