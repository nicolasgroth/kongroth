/**
 * @file src/engine/__tests__/simplifyBattery/compare.ts
 * @description Comparación automática de Simplificar entre dos copias del código. Se corre con Node desde la raíz:
 *
 *   node src/engine/__tests__/simplifyBattery/compare.ts run <carpeta del código> <carpeta de salida> [grupo…]
 *   node src/engine/__tests__/simplifyBattery/compare.ts classify <salida de main> <salida de la otra copia>
 *
 * `run` lanza un proceso por grupo (`KURA_BATTERY_JOBS` a la vez, 6 por defecto) y conserva lo ya medido: para repetir un
 * grupo se borra su `.jsonl`. `classify` pone cada diferencia en una de las reglas de `rules.ts` y termina con error si
 * alguna no cae en ninguna, si una salida incumple un criterio o si falta una operación. Los modelos reales necesitan
 * `KURA_MODELS_DIR`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { childProcess, fs, nodeProcess, path } from './nodeTools.ts';
import { isAccepted } from './acceptedDifferences.ts';
import { breaches, classify, keyOf, type BatteryRow } from './rules.ts';

const { resolve } = path;
const HERE = (import.meta as ImportMeta & { dirname: string }).dirname;
const SMALL = ['primitivas', 'hilos', 'membranas', 'bandejas', 'comunes', ...Array.from({ length: 10 }, (_, i) => `azar-${i}`)];
const LARGE = ['grandes', 'ocarina', 'fenix', 'frieren', 'tinker'];
/** De cada 100 piezas al azar, cuántas pueden caer en la regla 3. */
const EDGE_MAX_PCT = 5;
/** Tope de un grupo (minutos): pasado, se corta y sus operaciones cuentan como faltantes. */
const GROUP_MINUTES = { small: 25, large: 60 };

function runGroup(engine: string, out: string, group: string): Promise<boolean> {
  return new Promise((done) => {
    const vitest = resolve(HERE, '../../../../node_modules/vitest/vitest.mjs');
    const child = childProcess.spawn(nodeProcess.execPath, [vitest, 'run', '--root', HERE, '--config', resolve(HERE, 'vitest.config.ts'), 'run.battery.ts'], {
      env: { ...nodeProcess.env, KURA_BATTERY_ENGINE: engine, KURA_BATTERY_OUT: out, KURA_BATTERY_CACHE: resolve(path.dirname(out), 'real'), KURA_BATTERY_GROUP: group },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    const minutes = SMALL.includes(group) ? GROUP_MINUTES.small : GROUP_MINUTES.large;
    const timer = setTimeout(() => {
      console.log(`${group}: cortado a los ${minutes} min en ${fs.readFileSync(`${out}/${group}.now`, 'utf8')}`);
      // En Windows cerrar el padre no cierra el proceso que trabaja.
      if (nodeProcess.platform === 'win32') childProcess.spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
      else child.kill('SIGKILL');
    }, minutes * 60_000);
    const t0 = Date.now();
    child.on('close', (code) => {
      clearTimeout(timer);
      console.log(`${group}: ${code === 0 ? 'listo' : 'FALLA'} en ${Math.round((Date.now() - t0) / 1000)} s`);
      if (code !== 0) console.log(log.slice(-3000));
      done(code === 0);
    });
  });
}

async function run(engine: string, out: string, groups: string[]): Promise<boolean> {
  fs.mkdirSync(out, { recursive: true });
  const queue = groups.length > 0 ? [...groups] : [...SMALL, ...LARGE];
  let ok = true;
  const worker = async () => {
    for (let group = queue.shift(); group; group = queue.shift()) ok = (await runGroup(engine, out, group)) && ok;
  };
  await Promise.all(Array.from({ length: Number(nodeProcess.env.KURA_BATTERY_JOBS ?? 6) }, worker));
  return ok;
}

const rowsOf = (dir: string, group: string): BatteryRow[] => fs.existsSync(`${dir}/${group}.jsonl`)
  ? fs.readFileSync(`${dir}/${group}.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

const brief = (r: BatteryRow) => `${r.after} triángulos, informa ${r.deviationMm.toFixed(5)}, real ${r.real ? r.real.lower.toFixed(5) : '—'}`
  + `${r.variant === 'requested' ? '' : ` (${r.variant})`}${r.warnings.length ? ` [${r.warnings.join()}]` : ''}`;

function compare(baseDir: string, otherDir: string): boolean {
  const count: Record<string, number> = { same: 0, 1: 0, 2: 0, 3: 0, null: 0, accepted: 0 };
  const listed: Record<string, string[]> = { 2: [], 3: [], null: [], accepted: [], missing: [], breach: [], doubt: [] };
  const edgePieces = new Set<string>(), randomPieces = new Set<string>();
  let baseShort = 0, baseOver = 0, total = 0;
  for (const group of fs.readdirSync(otherDir).filter((f) => f.endsWith('.jsonl') || f.endsWith('.now')).map((f) => f.replace(/\..*$/, '')).filter((g, i, all) => all.indexOf(g) === i)) {
    const others = new Map(rowsOf(otherDir, group).map((r) => [keyOf(r), r]));
    const small = SMALL.includes(group);
    for (const base of rowsOf(baseDir, group)) {
      const key = keyOf(base), other = others.get(key);
      others.delete(key);
      if (!other) { listed.missing.push(key); continue; }
      total++;
      const faults = breaches(base, false);
      if (faults.some((f) => f.startsWith('cifra corta'))) baseShort++;
      if (faults.some((f) => f.startsWith('se pasa'))) baseOver++;
      const strict = classify(base, other);
      const rule = strict === null && isAccepted(base, other) ? 'accepted' : strict;
      count[String(rule)]++;
      if (group.startsWith('azar')) randomPieces.add(base.piece);
      if (rule === 3 && group.startsWith('azar')) edgePieces.add(base.piece);
      if (rule === 2 || rule === 3 || rule === null || rule === 'accepted') listed[String(rule)].push(`${key}\n    main:  ${brief(base)}\n    otra:  ${brief(other)}`);
      for (const fault of breaches(other, small)) listed[fault.includes('por confirmar') ? 'doubt' : 'breach'].push(`${key}: ${fault}`);
    }
    for (const key of others.keys()) listed.missing.push(`${key} (falta en main)`);
  }
  const print = (title: string, lines: string[]) => { if (lines.length) console.log(`\n${title} (${lines.length})\n  ${lines.join('\n  ')}`); };
  print('Regla 2: main se pasaba', listed[2]);
  print('Regla 3: en el borde', listed[3]);
  print('Cifra de más sin poder confirmarla (la referencia no cerró)', listed.doubt);
  print('Fuera de las reglas, aceptadas por el autor una por una', listed.accepted);
  print('SIN EXPLICAR', listed.null);
  print('INCUMPLE UN CRITERIO', listed.breach);
  print('FALTAN', listed.missing);
  const edgePct = randomPieces.size > 0 ? (100 * edgePieces.size) / randomPieces.size : 0;
  console.log(`\n${total} operaciones: ${count.same} idénticas, ${count[1]} regla 1, ${count[2]} regla 2, ${count[3]} regla 3, ${count.accepted} aceptadas una por una, ${count.null} sin explicar.`);
  console.log(`Regla 3 en piezas al azar: ${edgePieces.size} de ${randomPieces.size} (${edgePct.toFixed(1)} %, tope ${EDGE_MAX_PCT} %).`);
  console.log(`En main: ${baseShort} con cifra corta y ${baseOver} que se pasan. En la otra copia: ${listed.breach.length} incumplimientos.`);
  const ok = total > 0 && count.null === 0 && listed.breach.length === 0 && listed.missing.length === 0 && edgePct <= EDGE_MAX_PCT;
  console.log(ok ? 'PASA' : 'NO PASA');
  return ok;
}

const [command, first, second, ...groups] = nodeProcess.argv.slice(2);
if (!first || !second || (command !== 'run' && command !== 'classify')) {
  console.error('Uso: compare.ts run <código> <salida> [grupo…] | compare.ts classify <salida main> <salida otra>');
  nodeProcess.exit(2);
}
const passed = command === 'run' ? await run(resolve(first), resolve(second), groups) : compare(resolve(first), resolve(second));
nodeProcess.exit(passed ? 0 : 1);
