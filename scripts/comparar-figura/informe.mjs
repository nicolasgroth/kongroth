/**
 * @file scripts/comparar-figura/informe.mjs
 * @description Junta los grupos de la comparación y escribe el informe. Termina con error si faltan imágenes, si una pieza sale
 * abierta o no corresponde a su contorno, si se pierde una figura que en `main` salía o si cambia el Relieve o la litofanía; y
 * también si una imagen sale mal contra el dibujo, peor que en `main` o con una diferencia sin regla y no está en
 * `excepciones.mjs`, que valen una por una.
 * Uso: node scripts/comparar-figura/informe.mjs [carpeta de salida]
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXCEPCIONES } from './excepciones.mjs';

const carpeta = process.argv[2] ?? process.env.KURA_SALIDA ?? '.eval-tmp/comparar-figura/salida';
const grupos = readdirSync(carpeta).filter((f) => /^grupo-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(carpeta, f), 'utf8')));
const todos = grupos.flatMap((g) => g.resultados);
if (grupos.length === 0 || todos.length !== grupos[0].pedidas) {
  console.error('Comparación incompleta: ' + todos.length + ' de ' + (grupos[0]?.pedidas ?? 'todas las') + ' imágenes');
  process.exit(2);
}
const n = (v, d = 1) => v.toFixed(d).replace('.', ',');
const medio = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? NaN;
const formaBien = (r) => !r.error && r.partes === r.verdad?.partes && r.agujeros === r.verdad?.agujeros;
const lineas = [];
const di = (s = '') => lineas.push(s);

for (const grupo of ['fija', 'azar', 'navegador', 'real']) {
  const rs = todos.filter((r) => r.grupo === grupo);
  if (rs.length === 0) continue;
  di('## ' + grupo + ': ' + rs.length + ' imágenes');
  for (const v of ['main', 'nueva']) {
    const conPieza = rs.filter((r) => !r[v].error);
    const medidas = conPieza.filter((r) => r[v].verdad);
    di('- ' + v + ': ' + (grupo === 'real' ? conPieza.length + ' con pieza' : medidas.filter((r) => r[v].bien).length + ' bien; partes y agujeros correctos ' + medidas.filter((r) => formaBien(r[v])).length
      + '; error de superficie de la del medio ' + n(100 * medio(medidas.map((r) => Math.abs(r[v].superficie)))) + ' %; borde medio ' + n(medidas.reduce((s, r) => s + r[v].borde, 0) / medidas.length, 3) + ' mm')
      + '; sin pieza ' + (rs.length - conPieza.length) + '; abiertas ' + rs.filter((r) => r[v].abiertas).length
      + '; máximo ' + n(Math.max(...rs.map((r) => r[v].msSilueta)), 0) + ' ms en Silueta y ' + n(Math.max(...rs.map((r) => r[v].msCortador)), 0) + ' en Cortador');
  }
  if (grupo === 'fija') for (const r of [...rs].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))) {
    const de = (m) => (m.error ? m.error : n(100 * m.superficie) + ' %, partes ' + m.partes + '/' + m.verdad.partes + ', agujeros ' + m.agujeros + '/' + m.verdad.agujeros + ', borde ' + n(m.borde, 3));
    di('  - ' + r.nombre + ' | main ' + de(r.main) + ' | nueva ' + de(r.nueva));
  }
  di();
}

const lista = (titulo, rs, texto) => { di('## ' + titulo + ': ' + rs.length); for (const r of rs) di('- [' + r.grupo + '] ' + r.nombre + ' — ' + texto(r)); di(); };
lista('Correctas en main y malas en la nueva (partes o agujeros)', todos.filter((r) => r.main.verdad && formaBien(r.main) && !formaBien(r.nueva)), (r) => r.peor.join('; ') || r.nueva.error);
lista('Peores que main contra el dibujo', todos.filter((r) => r.peor.length), (r) => r.peor.join('; '));
lista('Mal en la nueva', todos.filter((r) => r.nueva.error || (r.nueva.verdad && !r.nueva.bien)), (r) => r.nueva.error ?? 'partes ' + r.nueva.partes + '/' + r.nueva.verdad.partes + ', agujeros ' + r.nueva.agujeros + '/' + r.nueva.verdad.agujeros + ', borde ' + n(r.nueva.borde, 3));

const total = {};
for (const r of todos) for (const [k, v] of Object.entries(r.porRegla)) (total[k] ??= [0, 0]), (total[k][0] += v), total[k][1]++;
di('## Diferencias por regla');
for (const [k, [area, cuantas]] of Object.entries(total)) di('- ' + k + ': ' + n(area, 0) + ' puntos², en ' + cuantas + ' imágenes');
di();

const zonas = (r) => r.sinRegla.map((z) => z.sentido + ' ' + n(z.superficie, 2) + ' puntos² en ' + n(z.x) + '; ' + n(z.y)).join(' | ');
const conFalla = todos.filter((r) => r.sinRegla.length || r.peor.length || (r.nueva.verdad && !r.nueva.bien));
const esExcepcion = (r) => EXCEPCIONES.some((e) => e.imagen === r.nombre && e.huella === r.huella);
lista('Excepciones con nombre', conFalla.filter(esExcepcion), (r) => EXCEPCIONES.find((e) => e.imagen === r.nombre).motivo + (r.sinRegla.length ? ' (' + zonas(r) + ')' : ''));
const sinExplicar = conFalla.filter((r) => !esExcepcion(r));
lista('FALLA: mal contra el dibujo, peores que main o sin regla, y fuera de las excepciones', sinExplicar, (r) => 'huella ' + r.huella + ' ' + [...r.peor, zonas(r)].filter(Boolean).join('; '));
const abiertas = todos.filter((r) => r.nueva.abiertas);
lista('FALLA: piezas abiertas', abiertas, (r) => r.nueva.abiertas + ' aristas');
const incoherentes = todos.filter((r) => r.nueva.incoherente);
lista('FALLA: la pieza no corresponde a su contorno', incoherentes, (r) => r.nueva.incoherente);
const perdidas = todos.filter((r) => r.nueva.error && !r.main.error);
lista('FALLA: figuras perdidas', perdidas, (r) => r.nueva.error);

const otros = todos.filter((r) => !r.otrosModosIguales);
lista('FALLA: Relieve o litofanía distintos', otros, () => 'la malla cambió');

const fallas = otros.length + sinExplicar.length + abiertas.length + incoherentes.length + perdidas.length;
di(fallas ? 'RESULTADO: falla (' + fallas + ')' : 'RESULTADO: sin fallas fuera de las excepciones con nombre');
writeFileSync(join(carpeta, 'informe.md'), lineas.join('\n') + '\n');
console.log(lineas.join('\n'));
process.exit(fallas ? 1 : 0);
