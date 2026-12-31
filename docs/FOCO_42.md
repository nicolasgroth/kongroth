<!--
 * @file docs/FOCO_42.md
 * @description Candidata aislada para evitar el redibujo innecesario del cubo de orientación.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 42 · Cubo de orientación

30 de diciembre de 2026 · `codex/foco-42-cubo` · Base `ad54dc41` (visor de 0.6.9).

## Alcance y coordinación

Candidata local para revisión del orquestador. Aviso previo CODEX-020 y asignación confirmada en CLAUDE-034. La prioridad de integración la conserva el orquestador. El único archivo compartido propuesto es `src/components/viewport/SceneContent.tsx`. El cambio se limita a la referencia del arreglo de rótulos en ambos diseños. No cambia el contrato de los controles, las traducciones, el motor, el formato ni el estado del proyecto.

Drei usa la identidad de `faces` como dependencia de su cálculo de textura por cara. El arreglo se volvía a crear al actualizar la escena, aunque las seis etiquetas no cambiaran. Se memoriza por idioma dentro de cada montaje de React. Los colores de tema siguen llegando como propiedades independientes del cubo. No se mantiene una caché global ni se fuerza el repintado del visor.

El control exploratorio de Foco 40 sustituía una expresión en memoria en el servidor de ensayo. En esta rama se compara el comportamiento original con el código candidato real, sin esa sustitución.

## Regresión del cubo

Edge sin ventana a 1024 × 768, en Clásico y Foco. [El recorrido](../e2e/foco-cubo.mjs) instala la observación solo en su propio navegador y lanza Vite con el puerto 5290 estricto. No requiere archivos de usuario.

| Operación | Referencia `ad54dc41` | Candidata `9dad6a3b` |
|---|---:|---:|
| Dibujos de texto al mover una pieza tres veces en Clásico | 36 | 0 |
| Dibujos de texto al mover una pieza tres veces en Foco | 36 | 0 |
| Pasos de historial añadidos por los tres movimientos en cada diseño | 3 | 3 |
| Orden de las seis caras en los seis idiomas | Correcto | Correcto |
| Colores de fondo y texto en claro y oscuro | Correctos | Correctos |
| Teclado a superior e isométrica y clic en la cara frontal | Correcto | Correcto |

La prueba detectó primero el defecto en la referencia y terminó con código cero en la candidata. Cuenta llamadas a `fillText` de los lienzos de cara, incluidas las que React puede descartar durante el desarrollo. Verifica por separado los mapas de los seis materiales en el orden de la geometría tras el dibujo de la escena auxiliar. Los textos se contrastan con el catálogo en español, inglés, alemán, francés, hindi y chino. La comprobación de navegación exige un cambio real de dirección de la cámara. Tras mover se comprueban el dibujo de la escena, la posición, el historial y el reposo. El conteo exacto de 36 depende del entorno de desarrollo.

## Comparación con llaveros.3mf

Se usó la sonda de `8fbda6eb:e2e/foco-recursos.mjs` de Foco 40 en una copia temporal local. Solo se adaptó la ruta de su importación de `scripts/foco-memoria.mjs` para ejecutarla desde `output/playwright/`. Se comprobó la misma huella del modelo y el mismo visor en las dos revisiones. Edge 159.0.4402.78, GPU GeForce GTX 1080 Ti, ANGLE D3D11, lienzo 951 × 688, Foco a 1024 × 768, Recientes desactivado.

Una carga de calentamiento y dos repeticiones en cada revisión. En cada vuelta se comprobaron 95 piezas y 2 534 840 triángulos, se retiraron las piezas y se limpió el historial. Las flechas separan los tres estados vacíos, incluida la primera vuelta. Los contadores WebGL registran llamadas desde que se conectó la sonda.

| Medida | Referencia | Candidata |
|---|---:|---:|
| Reservas de texturas de 128 × 128 en las tres cargas | 330 | 0 |
| Llamadas de creación de texturas de todos los tamaños | 396 | 66 |
| Texturas en el contador de Three tras limpiar | 146 → 274 → 402 | 32 → 52 → 72 |
| Objetos JS de textura observados vivos al final | 15 | 3 |
| Geometrías de Three tras limpiar | 68 → 95 → 122 | 68 → 95 → 122 |
| Búferes de vértices e índices observados al final | 209 | 209 |
| Capacidad de esos búferes al final | 24 156 B | 24 156 B |
| Cuadros principales adicionales en los últimos 12 s | 0 | 0 |

El incremento del contador de texturas bajó de 128 a 20 por vuelta, un **84,4 %**. Las reservas que se evitan son posteriores al montaje del cubo. Los rótulos iniciales se siguen dibujando. Los datos no miden directamente la VRAM ni acreditan que la memoria total de la aplicación se reduzca en esa proporción.

Permanecen las 27 geometrías y los 69 objetos JS de búfer adicionales por repetición. Las sombras y los controles de transformación requieren revisión propia. Se conservaron su dibujo y su comportamiento.

Datos locales de Foco 42 en `output/playwright/foco40/` con sufijos `1798626329213` (referencia) y `1798626611968` (candidata). Ambos JSON registran `control: null`, `medirBytes: true` y cero sustituciones. La verificación de capacidad usa consultas síncronas al controlador.

## Tiempo de importación

En las dos repeticiones con la sonda de capacidad se midieron 4345 y 5141 ms en la referencia frente a 6455 y 7809 ms en la candidata. Para contrastar el resultado, se hicieron otras dos series alternando el orden y retirando la instrumentación de memoria y de texturas.

El servidor de Vite entregó, para cada perfil nuevo, el contenido exacto de `SceneContent.tsx` obtenido de la revisión indicada. Se comprobó el identificador servido antes de medir. Se conservaron el resto del código, el modelo, el equipo, el diseño Foco, el idioma, la ventana de 1024 × 768 y Recientes desactivado. Cada perfil importó desde disco tres veces. Se descartó el calentamiento de cada perfil. Entre cargas se retiraron las piezas y se vació el historial. En cada importación se verificaron 95 piezas, 2 534 840 triángulos y un paso de Deshacer.

El reloj comenzó al entregar el archivo al selector. Se registró la detección de las 95 piezas sin operación en curso, con sondeo cada 100 ms. El segundo dato incluye la espera hasta observar 900 ms sin cuadros nuevos. No se midió tiempo desde el arranque de la aplicación ni se evaluó el WebView2 nativo.

Se alternaron dos revisiones de forma simétrica en perfiles nuevos. A corresponde a la referencia y B a la candidata. Son 24 importaciones reales. Las medianas excluyen las ocho de calentamiento.

| Orden de los perfiles | Tiempos A en ms | Mediana A | Tiempos B en ms | Mediana B |
|---|---|---:|---|---:|
| A, B, B, A | 5437, 4488, 5798, 5306 | 5371,5 | 6007, 5957, 5651, 5272 | 5804 |
| B, A, A, B | 4583, 4903, 4433, 3912 | 4508 | 4182, 4787, 3836, 3215 | 4009 |
| Ambas series | 8 mediciones | 4743 | 8 mediciones | 5029,5 |

Al agrupar, la mediana de la candidata fue 286,5 ms más alta (+6,0 %). La mediana incluidas las esperas de reposo fue 6901 frente a 7177,5 ms. El sentido de la diferencia se invirtió entre series. Con esta dispersión no se puede atribuir una aceleración ni descartar una regresión en la importación. **La ventaja demostrada es el menor trabajo del cubo.** Volver a comprobar la carga en el equipo de evaluación con la versión que se vaya a unir, especialmente porque el manejo de placas 3MF avanzó en `main`.

Registros locales en `output/playwright/tiempo-1798627234569.json` y `tiempo-1798627547546.json`. Los programas auxiliares `tiempo42.mjs` y `tiempo42b.mjs` quedaron en esa carpeta de ensayo. No se distribuyen las muestras, los perfiles ni los binarios.

## Cómo repetir la validación

Con dependencias instaladas, Edge y el puerto 5290 libre, desde una copia independiente de la candidata. Sin definir `KURA_URL`, `KURA_VISOR` ni `KURA_FOTOS`. Los recorridos se ejecutan en serie. Cada uno cierra su servidor local antes del siguiente. Los archivos de muestra se usan solo para las mediciones, el recorrido del cubo genera una pieza sencilla.

```powershell
node e2e/foco-cubo.mjs
$env:KURA_GPU = 'real'
node node_modules/@playwright/test/cli.js test e2e/visor-al-dia.spec.ts --grep 'cámara|entorno|mover' --project=chromium --workers=1 --reporter=list --trace=off --output=output/playwright/visor
node node_modules/@playwright/test/cli.js test e2e/visor-reposo.spec.ts --grep 'un minuto quieto|quieto no dibuja' --project=chromium --workers=1 --reporter=list --trace=off --output=output/playwright/reposo
npm.cmd test -- --maxWorkers=2 src/__tests__/repoRules.test.ts src/components/__tests__/SkipLinksA11y.test.tsx src/components/__tests__/viewMode.test.tsx src/core/scene/__tests__/viewPresets.test.ts src/components/viewport/__tests__/
npm.cmd run build
npm.cmd run docs:enlaces
```

Para comparar las mediciones de Foco 40, repetir el siguiente comando en copias separadas de `ad54dc41` y `9dad6a3b`, de una en una. En ambas, copiar primero `e2e/foco-recursos.mjs` de `8fbda6eb` al mismo directorio relativo de la copia auxiliar. Mantener `KURA_MODELS_DIR` apuntando a la carpeta autorizada con la misma muestra.

```powershell
$env:KURA_RONDAS = '2'
node e2e/foco-recursos.mjs --bytes
```

### Resultados de la validación dirigida

- Reposo en GPU real, 4 de 4 en `visor-reposo.spec.ts`. **Cero dibujos durante 60 segundos de reloj de trabajo activo en Clásico y cero durante otros 60 segundos en Foco**. En ambos diseños se verificó además que el visor siguiera sin dibujar al mover el puntero sin arrastrar o al abrir y cerrar el menú de importación.

- 103 pruebas de Vitest superadas en 18 archivos, incluidas las reglas del repositorio.
- Compilación de producción correcta. `check-dev-hooks` revisó los 22 archivos de salida. Se observaron avisos de obsolescencia de Three.js y de tamaño de algunos paquetes al compilar.
- El verificador general de enlaces revisó 35 documentos de la guía, README y MCP sin encontrar enlaces rotos. El vínculo local de este informe se comprueba por separado.
- En la primera ejecución de `visor-al-dia.spec.ts` pasaron 5 de 6 recorridos. Pasaron cámara y entorno en ambos diseños y mover en Clásico. En mover de Foco se produjo `Page crashed` al esperar 2500 ms después de cancelar el arrastre del grupo con Escape (línea 253). Se conservó el registro del fallo en `output/playwright/visor.log`. No se modificó la prueba ni su tiempo de espera.
- Las dos repeticiones aisladas de `mover (Foco)` pasaron (2 de 2) sin cambiar el código, el procedimiento ni el tiempo de espera. Se ejecutó el mismo comando Playwright, con `--grep 'mover.*Foco' --repeat-each=2` y salida aparte. No se determinó la causa del cierre de página y no se considera resuelto por estas repeticiones. Conviene vigilarlo en la validación de la unión.

## Entrega al orquestador

- El cambio de producto está en `9dad6a3b`. El resto de esta rama aporta la prueba del cubo y este documento. El trabajo es independiente de los otros lotes.
- La revisión de QA llevó a comprobar el orden de las texturas tras renderizar, el sentido de la cámara y el reposo antes del recuento. No identificó bloqueos en ese recorrido.
- Se comparó la base con `main` hasta `cbd60df4`. No hay cruce de archivos con esta propuesta. Las cifras corresponden a las dos revisiones identificadas en el informe. La unión, sus suites completas y la evaluación a ciegas quedan con Claude.
- Se mantiene la asignación de CLAUDE-034. No se intervinieron el manipulador, las sombras, las placas ni la cola de los demás lotes. No se publicó ni se unió la rama.

### Evaluación interna de la entrega

| Código | Validación funcional | Usabilidad | Documentación | General |
|---:|---:|---:|---:|---:|
| 95 | 90 | 92 | 94 | 93 |

Escala de 1 a 100. Revisión de evidencia y fragmentos del programa por un tercer agente. Se calificó exclusivamente el cambio del cubo y su evidencia. No se detectaron bloqueos para presentar la propuesta. Quedan por vigilar el cierre aislado de la página y la validación del ejecutable con WebView2. Se excluye esta sección de la evaluación a ciegas.
