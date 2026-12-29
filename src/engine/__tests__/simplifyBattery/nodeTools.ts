/**
 * @file src/engine/__tests__/simplifyBattery/nodeTools.ts
 * @description Lo que la comparación usa de Node (archivos, procesos, rutas y huellas), con los tipos justos: el proyecto no
 * incluye los tipos de Node (como en `realVolumeFile.perf.test.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

interface Stream { on(event: 'data', listen: (chunk: unknown) => void): void }

interface ChildProcess {
  pid?: number;
  stdout: Stream;
  stderr: Stream;
  kill(signal: string): void;
  on(event: 'close', listen: (code: number | null) => void): void;
}

interface Builtins {
  'node:fs': {
    appendFileSync(path: string, text: string): void;
    existsSync(path: string): boolean;
    mkdirSync(path: string, options: { recursive: boolean }): void;
    readFileSync(path: string): Uint8Array<ArrayBuffer>;
    readFileSync(path: string, encoding: 'utf8'): string;
    readdirSync(path: string): string[];
    writeFileSync(path: string, text: string): void;
  };
  'node:child_process': {
    spawn(command: string, args: string[], options: { env: Record<string, string | undefined>; stdio: string[] }): ChildProcess;
    spawnSync(command: string, args: string[]): void;
  };
  'node:crypto': { createHash(name: string): { update(bytes: Uint8Array): void; digest(encoding: 'hex'): string } };
  'node:path': { dirname(path: string): string; resolve(...parts: string[]): string };
  'node:url': { pathToFileURL(path: string): URL };
}

export const nodeProcess = (globalThis as unknown as {
  process: {
    argv: string[];
    env: Record<string, string | undefined>;
    execPath: string;
    platform: string;
    exit(code: number): never;
    getBuiltinModule<K extends keyof Builtins>(id: K): Builtins[K];
  };
}).process;

export const fs = nodeProcess.getBuiltinModule('node:fs');
export const childProcess = nodeProcess.getBuiltinModule('node:child_process');
export const crypto = nodeProcess.getBuiltinModule('node:crypto');
export const path = nodeProcess.getBuiltinModule('node:path');
export const { pathToFileURL } = nodeProcess.getBuiltinModule('node:url');
