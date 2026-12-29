/**
 * @file src/engine/__tests__/simplifyBattery/vitest.config.ts
 * @description Configuración de la comparación de Simplificar entre dos copias del código (`compare.mjs`): corre solo los
 * archivos `*.battery.ts` y permite importar el motor desde otra carpeta. No forma parte de `npm test`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: { fs: { strict: false } },
  test: {
    environment: 'node', include: ['*.battery.ts'], pool: 'forks', maxWorkers: 1,
    testTimeout: 3_600_000, hookTimeout: 120_000,
  },
});
