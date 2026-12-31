/**
 * @file mcp-server/src/renamed.ts
 * @description Nombres del servidor MCP anteriores a la 0.7.0 (herramientas `kura_*` y variables `KURA_*`). No
 * funcionan: la herramienta responde cuál es la nueva sin ejecutar nada, y con una variable antigua el servidor no
 * arranca, para que un ajuste como Solo Lectura no se pierda en silencio.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { BRAND } from '../../src/brand';
import { TOOL_COMMANDS } from '../../src/core/commands/commandPolicy';
import { ToolError } from './toolError.js';
import { failError } from './toolDispatch.js';

const OLD_TOOL = /^kura_/;
const OLD_VARIABLE = /^KURA_(BRIDGE_(PORT|TOKEN|TOKEN_FILE|READ_ONLY|RATE_LIMIT|MAX_MESSAGE_BYTES)|EXPORT_DIR|MODULES)$/;

/** Respuesta a una herramienta con el nombre antiguo, o `undefined` si el nombre no es uno de esos. */
export function renamedToolResult(tool: string): CallToolResult | undefined {
  const name = tool.replace(OLD_TOOL, 'kongroth_');
  if (name === tool || !Object.hasOwn(TOOL_COMMANDS, name)) return undefined;
  return failError(
    new ToolError('not-found', `"${tool}" no longer exists: it is now called "${name}". Nothing was executed; call "${name}" with the same arguments.`, { name }),
  );
}

/** Motivo para no arrancar si el entorno trae variables antiguas sin su equivalente nueva; `undefined` si no hay. */
export function renamedVariablesProblem(env: NodeJS.ProcessEnv): string | undefined {
  const pending = Object.keys(env)
    .filter((key) => OLD_VARIABLE.test(key))
    .map((key) => [key, key.replace(/^KURA_/, 'KONGROTH_')])
    .filter(([, renamed]) => env[renamed] === undefined);
  if (pending.length === 0) return undefined;
  const list = pending.map(([key, renamed]) => `${key} → ${renamed}`).join(', ');
  return `El servidor no arranca: estas variables cambiaron de nombre con ${BRAND.name} 0.7.0 y las antiguas ya no se leen. Cámbialas en la configuración de tu cliente MCP: ${list}.`;
}
