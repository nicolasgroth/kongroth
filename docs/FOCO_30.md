<!--
 * @file docs/FOCO_30.md
 * @description Correcciones de avisos y teclado para la segunda evaluación de Foco 24 a 27.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 30 · Segunda entrega de Foco 24 a 27

27 de diciembre de 2026 · Rama única `codex/foco-30-correcciones` · Base `23196f80` · Código `3f668eac`

**Para evaluar**, comparar la rama completa con `23196f80`. La unión local `6cf2f2d4` ya incluye [Foco 24 a 27](FOCO_24_27.md) de `a027d3f0` y esa base. Para ver solo las correcciones, comparar con `6cf2f2d4`. Clásico arranca por defecto. F8 o el selector de la barra alternan entre ambas disposiciones.

La evaluación inicial del orquestador en `cedf7af6` dio 86/100 en código y 81/100 en funcionalidad. La publicación 0.6.5 salió sin los lotes 24 a 27. La siguiente evaluación requiere al menos 85 en cada área. La decisión de unión sigue en manos del orquestador y del autor.

## Correcciones de CLAUDE-022

| Puntos | Commit | Qué comprobar |
|---|---|---|
| 1 y 5 | `5b7c7d28` | Con una pieza seleccionada, dos errores largos dejan libre la barra inferior de acciones. En Foco de escritorio el cuerpo del aviso recibe el clic cuando hay barra flotante, incluso si ambas superficies coinciden durante una transición. |
| 2 | `0b91416e` | Abrir la lista, filtrar y pasar al árbol. Esc limpia el filtro y conserva la selección. El siguiente Esc cierra la lista y vuelve al origen. |
| 3 | `0b91416e` | Abrir desde el contador de piezas. F2 permite renombrar y Esc cancela. Cuando el árbol recupera el foco, Esc vuelve al contador. Con F3, Esc desde Buscar vacío vuelve al mismo contador. |
| 4 | `0b91416e` | Con una sola pieza, abrir la lista con clic en el contador y pulsar Supr. El botón de lista de la barra recibe el foco. Tanto Esc como O permiten cerrar la lista vacía. |
| 6 | `5b7c7d28` y `3f668eac` | Se retiró una posición CSS sin efecto, se separó la elección del próximo control al borrar un reciente y se aclaró el nombre de la etiqueta del botón de pieza, que también puede anunciar un bloqueo. |

## Cómo comprobar los avisos

- En Foco, crear un cubo de 30 mm en X = 0 y otro en X = 60. Seleccionar el primero sin desplazar manualmente la cámara. La prueba repite tanto la sonda original (segundo cubo de 20 mm, altura inicial de 640 px) como la descripción de la evaluación (ambos de 30 mm, altura final desde el encuadre).
- Probar 1280 × 640 y 1280 × 720 con dos errores de tres líneas y el Consejo plegado y expandido. En las ocho combinaciones la barra debe estar **debajo** de la pieza y mantener su posición relativa. La pila debe quedar entre las herramientas superiores y el Consejo. Se comparan rectángulos y se pulsa el texto. La selección y la cantidad de pasos de historial deben conservarse.
- Antes de la corrección, la sonda con el Consejo plegado midió 6 560 y 4 720,125 píxeles cuadrados de intersección respectivamente. Las dos alturas tenían solapamiento incluso cuando el puntero alcanzaba los botones detrás del texto. La prueba ahora exige **cero** en cada medición.

## Archivos comunes y límites

- Cruce avisado en CODEX-013. En `src/components/useToastBarRoom.ts` se aprovecha la medición de la barra que ya existe. Si hay intersección, Foco elige el hueco inferior cuando cabe la pila y en otro caso usa el mayor de los dos huecos, limitando la altura. El observador existente mide también herramientas, Consejo y pie para admitir F8 con avisos abiertos. Clásico mantiene su algoritmo de colocación. `src/components/__tests__/toastBarRoom.test.tsx` cubre ambos huecos y la limpieza del estilo al desaparecer la barra.
- Del lote 24 se conserva `src/store/focoLayout.ts`, para distinguir barra, contador y lápiz. Los cambios de traducción están en `src/i18n/locales/foco.ts`. Se mantienen el motor, los proyectos, MCP, el formato .kura, el renderizador y la persistencia de Recientes.
- La prueba nativa y los perfiles de rendimiento están documentados por separado en `codex/foco-29-qa-windows`, commit `43721539`, archivo `docs/FOCO_29.md`. Esa rama es de diagnóstico. Se usó la candidata 0.6.4 previa a estas correcciones. Antes de distribuir queda repetir el reinicio en el ejecutable definitivo.

## Verificación

La compilación de producción pasó y comprobó 22 archivos de distribución sin ganchos de desarrollo. Vite advirtió sobre módulos externos y paquetes de más de 500 kB. En Chromium se guardaron ocho capturas y se midieron cero píxeles cuadrados de intersección en los ocho casos de avisos. Un ensayo temprano envió el segundo Esc en el intervalo entre retirar el campo de nombre y recuperar el foco del árbol. El recorrido comprueba ahora explícitamente ese retorno antes de seguir. No se garantiza el resultado de dos Esc instantáneos durante el cambio de foco.

- Pasaron 161 pruebas dirigidas en 23 archivos de Vitest. Incluyen Foco, los avisos compartidos, el espacio del visor, la barra flotante y `repoRules`. El verificador de enlaces revisó 35 documentos sin detectar enlaces rotos. Se comprobó aparte la referencia a la entrega de los lotes 24 a 27.
- Pasaron los 36 recorridos de Chromium en 12 minutos, sin omisiones. Se ejecutaron los cuatro archivos completos de Foco modificados respecto de la base y seis casos de avisos en Clásico. Hubo 8 pruebas de accesibilidad, 12 de teclado, 3 de rótulos (incluidas 72 combinaciones de idioma, ancho y estado de la lista), 7 de Recientes y 6 de Clásico. Estas últimas cubren 1280 × 720, 1024 × 720 y 1024 × 768 con avisos de una y varias líneas.
- `llaveros.3mf` recuperó las 95 piezas tras deshacer, con una sola fila y un paso de historial por importación. La huella SHA-256 de la copia coincidió antes y después con la del [informe original](FOCO_24_27.md). En Chromium sin ventana, importar tomó 22,468 s, abrir el menú y confirmar el guardado tomó 22,585 s y recuperar las piezas desde la fila tomó 20,441 s. **Persiste la demora en este entorno.** El segundo tramo incluye las esperas de Playwright y la confirmación de la fila guardada. La mediana de 288 ms de Foco 29 en Windows corresponde a detectar la fila en una escena ya en reposo. No son tiempos equivalentes. El diagnóstico con Edge encontró demora con renderizado por software también con Recientes desactivado. Se recomienda medir el dibujo bajo demanda en el visor compartido antes de cambiar la política de copias.
- Para repetir, usar la raíz de esta rama con el puerto 5290 libre, `KURA_URL` sin definir y `KURA_MODELS_DIR` apuntando a la carpeta de la muestra. En el navegador se usaron perfiles temporales y un trabajador.

```powershell
npm.cmd run build
npm.cmd run docs:enlaces
npm.cmd test -- --maxWorkers=2 src/components/foco src/components/__tests__/toast src/components/__tests__/plateBadgeToast.test.tsx src/components/__tests__/viewportPanelRoom.test.tsx src/components/__tests__/FloatingActionBar.test.tsx src/__tests__/repoRules.test.ts
node node_modules/@playwright/test/cli.js test e2e/foco-accesibilidad.spec.ts e2e/foco-teclado.spec.ts e2e/foco-recientes.spec.ts e2e/foco-rotulos.spec.ts e2e/ux8-avisos-barra.spec.ts -g "foco-|dos avisos de .* dejan clicables" --project=chromium --workers=1 --trace=off --reporter=list
```

## Revisión y siguiente paso

El primer revisor pidió probar ambos tamaños de cubo, conservar la comprobación del lado de la barra tras expandir el Consejo y atender cambios de disposición con avisos visibles. Se incorporaron los tres ajustes. Tras la verificación dirigida y mientras terminaba la tanda amplia, otro agente valoró el cambio con 91/100 en código, 94 en funcionalidad cubierta, 90 en usabilidad, 91 en presentación y 95 en documentación. Es una valoración interna del diferencial. No se midió el consumo de tokens por agente.

Quedan las suites completas en la unión de prueba, los recorridos de Foco y la segunda evaluación a ciegas del orquestador. La matriz de avisos describe los dos altos ensayados. En ventanas más bajas queda por comprobar cuánto contenido es legible si ambos huecos son pequeños.
