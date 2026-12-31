/**
 * @file src/__tests__/oldNames.test.ts
 * @description Los nombres anteriores del producto no vuelven: recorre todo lo versionado y las traducciones, y solo
 * acepta lo que está en la lista de `oldNames.ts`. Una excepción que ya no se usa también falla, para que la lista no crezca.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { TRANSLATIONS } from '../i18n/translations';
import { BUILTIN_RECIPES } from '../core/recipes/builtin';
import { OLD_NAME, OLD_NAME_EXCEPTIONS } from './oldNames';

interface Builtins {
  (id: 'node:fs'): { readFileSync: (path: string, encoding: 'utf8') => string; existsSync: (path: string) => boolean };
  (id: 'node:child_process'): { execFileSync: (file: string, args: string[], options: { cwd: string; encoding: 'utf8'; maxBuffer: number }) => string };
}
const builtin = (globalThis as unknown as { process: { getBuiltinModule: Builtins } }).process.getBuiltinModule;
const { readFileSync, existsSync } = builtin('node:fs');
const { execFileSync } = builtin('node:child_process');

const ROOT = decodeURIComponent(new URL('../../', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
const BINARY = /\.(png|jpe?g|gif|webp|ico|icns|ttf|otf|woff2?|wasm|stl|3mf|zip|kura|kongroth|mp4|pdf)$/i;

/** Quita de la línea lo permitido por una excepción y devuelve lo que queda. */
const without = (line: string, text: RegExp) => line.replace(new RegExp(text.source, `${text.flags.replace('g', '')}g`), '');

describe('nombres anteriores del producto', () => {
  it('solo quedan en los lugares de la lista permitida, y toda la lista se usa', { timeout: 60_000 }, () => {
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
      .split('\0')
      .filter((f) => f && !BINARY.test(f) && existsSync(`${ROOT}/${f}`));
    expect(files.length).toBeGreaterThan(1000);
    const used = new Set<number>();
    const found: string[] = [];
    for (const file of files) {
      const content = readFileSync(`${ROOT}/${file}`, 'utf8');
      if (content.search(OLD_NAME) < 0) continue;
      const rules = OLD_NAME_EXCEPTIONS.map((rule, index) => ({ ...rule, index })).filter((rule) => rule.files.test(file));
      const whole = rules.find((rule) => !rule.text);
      if (whole) {
        used.add(whole.index);
        continue;
      }
      content.split(/\r?\n/).forEach((line, i) => {
        let rest = line;
        for (const rule of rules) {
          if (rest.search(OLD_NAME) < 0) break;
          const next = without(rest, rule.text as RegExp);
          if (next !== rest) used.add(rule.index);
          rest = next;
        }
        if (rest.search(OLD_NAME) >= 0) found.push(`${file}:${i + 1}: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(found, 'usa BRAND o i18n; si debe quedarse, agrégalo a oldNames.ts con su motivo').toEqual([]);
    expect(OLD_NAME_EXCEPTIONS.filter((_, i) => !used.has(i)).map((rule) => rule.reason), 'excepciones sin uso').toEqual([]);
  });

  // En los textos visibles tampoco va «Kura» a secas; solo la extensión antigua y el formato de recetas (`kura.recipe/1`).
  const VISIBLE = /kurra|(?<![.\p{L}])kura(?!\p{L}|\.recipe)|kura ?3d/iu;

  it.each(Object.entries(TRANSLATIONS))('ningún texto de la interfaz en %s los usa', (_lang, dictionary) => {
    expect(Object.entries(dictionary).filter(([, text]) => VISIBLE.test(text)).map(([key]) => key)).toEqual([]);
  });

  it('ningún asistente incorporado los muestra', () => {
    for (const recipe of BUILTIN_RECIPES) {
      const { author, params, strings } = recipe as unknown as { author: string; params: unknown; strings: unknown };
      expect(JSON.stringify({ author, params, strings })).not.toMatch(VISIBLE);
    }
  });
});
