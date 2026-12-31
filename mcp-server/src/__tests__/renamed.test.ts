/**
 * @file mcp-server/src/__tests__/renamed.test.ts
 * @description Nombres del servidor MCP anteriores a la 0.7.0: una herramienta `kura_*` responde cuál es la nueva y no
 * toca la escena, y con una variable antigua sin su equivalente el servidor no arranca.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { TOOL_COMMANDS } from '../../../src/core/commands/commandPolicy';
import { renamedToolResult, renamedVariablesProblem } from '../renamed.js';
import { session, text } from './mcpSessionTestUtils.js';

describe('nombres anteriores del servidor MCP', () => {
  it('ninguna herramienta publicada usa el nombre antiguo', () => {
    const names = Object.keys(TOOL_COMMANDS);
    expect(names.length).toBeGreaterThan(70);
    expect(names.filter((name) => !name.startsWith('kongroth_'))).toEqual([]);
  });

  it('una herramienta antigua dice la nueva; un nombre que nunca existió sigue su camino', () => {
    expect(JSON.stringify(renamedToolResult('kura_create_primitive'))).toContain('kongroth_create_primitive');
    expect(renamedToolResult('kura_create_primitive')?.isError).toBe(true);
    expect(renamedToolResult('kura_no_existe')).toBeUndefined();
    expect(renamedToolResult('kongroth_create_primitive')).toBeUndefined();
  });

  it('por el protocolo, la herramienta antigua no ejecuta nada y la nueva sí', async () => {
    const { client, headless } = await session();
    const args = { primitiveType: 'box' };
    const old = await client.callTool({ name: 'kura_create_primitive', arguments: args });
    expect(old.isError).toBe(true);
    expect(text(old)).toContain('kongroth_create_primitive');
    expect(headless.getSceneState().objects).toHaveLength(0);
    expect((await client.callTool({ name: 'kongroth_create_primitive', arguments: args })).isError).toBeFalsy();
    expect(headless.getSceneState().objects).toHaveLength(1);
  });

  it('las variables antiguas impiden arrancar solo si falta la nueva', () => {
    expect(renamedVariablesProblem({ KURA_BRIDGE_READ_ONLY: 'true', KURA_EXPORT_DIR: 'x', KONGROTH_EXPORT_DIR: 'y' }))
      .toMatch(/KURA_BRIDGE_READ_ONLY → KONGROTH_BRIDGE_READ_ONLY\.$/);
    expect(renamedVariablesProblem({ KURA_BRIDGE_TOKEN: 'secreto-de-prueba' })).not.toContain('secreto-de-prueba');
    expect(renamedVariablesProblem({ KONGROTH_BRIDGE_TOKEN: 'x', KURA_URL: 'http://127.0.0.1' })).toBeUndefined();
  });
});
