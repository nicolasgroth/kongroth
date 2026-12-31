/**
 * @file mcp-server/src/index.ts
 * @description Punto de entrada del servidor MCP open-source de Kongroth sobre StdioServerTransport.
 * Inicia el puente WebSocket local (`127.0.0.1:17432`) y el motor autónomo Headless,
 * registrando todos los logs exclusivamente en `stderr` para mantener `stdout` limpio para JSON-RPC.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { MCP_LOG_TAG } from '../../src/brand';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { KuraBridgeServer, type KuraBridgeOptions } from './bridge.js';
import { KuraHeadlessEngine } from './headlessEngine.js';
import { registerKuraTools } from './tools.js';
import { renamedVariablesProblem } from './renamed.js';
import { moduleToolGate } from './modules/index.js';
import { ModuleGatedMcpServer } from './modules/moduleGateTransport.js';

/** Crea e inicializa una instancia configurada del servidor MCP de Kongroth. */
export function createKuraMcpServer(
  options?: { bridgePort?: number } & Omit<KuraBridgeOptions, 'port'>
) {
  const { bridgePort, ...rest } = options ?? {};
  const bridge = new KuraBridgeServer({ ...rest, port: bridgePort });
  const headless = new KuraHeadlessEngine();

  const server = new ModuleGatedMcpServer(
    {
      name: 'kongroth-mcp-server',
      version: '0.6.10',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
    // Una herramienta de un módulo apagado responde `module-disabled` desde la compuerta del transporte.
    moduleToolGate(bridge.modules)
  );

  registerKuraTools(server, { bridge, headless });
  return { server, bridge, headless };
}

async function main(): Promise<void> {
  const problem = renamedVariablesProblem(process.env);
  if (problem) {
    console.error(`${MCP_LOG_TAG} ${problem}`);
    process.exit(1);
  }
  // CLI (`--read-only`, `--token-file`, `--export-dir`, …) tiene prioridad sobre las variables KONGROTH_*
  const { server, bridge } = createKuraMcpServer({ argv: process.argv.slice(2) });

  // Inicia el puente WebSocket sin bloquear ni abortar si otro proceso ya ocupa el puerto
  await bridge.start();

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error(`${MCP_LOG_TAG} Servidor MCP listo en transporte stdio (Nicolás Groth, AGPL-3.0-or-later).`);

  const shutdown = async () => {
    console.error(`${MCP_LOG_TAG} Cerrando servidor MCP y puente WebSocket...`);
    await server.close();
    await bridge.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

// Ejecuta automáticamente únicamente cuando se invoca como proceso CLI principal
const isMainEntry =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith('index.js') || process.argv[1].endsWith('index.ts'));

if (isMainEntry) {
  main().catch((err) => {
    console.error(`${MCP_LOG_TAG} Error fatal al iniciar:`, err);
    process.exit(1);
  });
}
