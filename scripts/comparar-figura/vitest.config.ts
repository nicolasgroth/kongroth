/**
 * @file scripts/comparar-figura/vitest.config.ts
 * @description Configuración de la comparación de Silueta y Cortador contra `main`. Reparte las imágenes en grupos que corren a
 * la vez y le agrega al motor, solo en esta corrida, un gancho que entrega el contorno en puntos.
 * Uso, desde la raíz (detalle en README.md de esta carpeta):
 *   npx vitest run -c scripts/comparar-figura/vitest.config.ts
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const raiz = resolve(import.meta.dirname, '../..');
/** Con KURA_DIBUJAR=1 solo dibuja en Chrome las imágenes que dependen del navegador. */
const dibujar = Boolean(process.env.KURA_DIBUJAR);
const GRUPOS = dibujar ? 1 : Number(process.env.KURA_GRUPOS ?? 8);
const ANCLA = '// Ajuste al tamaño pedido';

export default defineConfig({
  root: raiz,
  cacheDir: resolve(raiz, 'node_modules/.vite-comparar'),
  plugins: [{
    name: 'contorno-de-figura',
    enforce: 'pre',
    transform(codigo, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/engine/generators.ts')) return null;
      if (codigo.split(ANCLA).length !== 2) throw new Error('No encuentro «' + ANCLA + '» en ' + id);
      return { code: codigo.replace(ANCLA, '(globalThis as any).__contornoDeFigura?.(simplified.toPolygons(), pxW, pxH);\n    ' + ANCLA), map: null };
    },
  }],
  resolve: {
    alias: {
      '@base': resolve(process.env.KURA_BASE ?? '.eval-tmp/comparar-figura/main', 'src'),
      '@nueva': resolve(process.env.KURA_NUEVA ?? raiz, 'src'),
    },
  },
  test: {
    maxWorkers: Math.min(GRUPOS, 8),
    projects: Array.from({ length: GRUPOS }, (_, i) => ({
      extends: true as const,
      test: {
        name: 'grupo ' + (i + 1), environment: 'node' as const, pool: 'forks' as const, testTimeout: 600_000, hookTimeout: 60_000,
        include: ['scripts/comparar-figura/' + (dibujar ? 'navegador' : 'comparar') + '.grupo.ts'], env: { KURA_GRUPO: String(i), KURA_GRUPOS: String(GRUPOS) },
      },
    })),
  },
});
