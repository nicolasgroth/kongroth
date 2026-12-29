<!--
 * @file docs/FOCO_35.md
 * @description Ajuste visual y validación de la fecha y hora de Modelos recientes en seis idiomas.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 35 · Fecha y hora de Modelos recientes

28 de diciembre de 2026 · Rama `codex/foco-35-fechas` · Base `ec96b773` · Cambio y prueba `970786ec`

## Hallazgo y corrección

Al comprobar el reinicio del navegador en Foco 34 a 1024 × 768 px, «5:40 p. m.» dejaba «m.» en una línea aparte. Con dos archivos del mismo nombre, la fecha se quedaba al final de la línea del tamaño y la hora bajaba sola. Se reprodujo una separación entre fecha y hora o dentro de la hora en al menos una fila de cada uno de los seis idiomas.

- `src/components/foco/RecentModelImports.tsx` agrupa el estado de la copia y el tamaño cuando corresponde. La fecha y la hora forman un segundo grupo. Se conservan el formato local, los segundos para homónimos, las etiquetas accesibles y la ayuda del botón.
- `src/components/foco/focoRecentModels.css` permite que los dos grupos compartan una línea si caben. Si falta espacio, la fecha y la hora pasan juntas a la línea siguiente. Una ventana con menos ancho que la propia fecha aún permite que el texto continúe en otra línea.
- `e2e/foco-recientes.spec.ts` importa una pieza y dos versiones de un STL homónimo con un reloj controlado. Comprueba las posiciones de los dos homónimos, el formato que corresponde a cada nombre y los rectángulos del texto de cada fecha. También comprueba que el menú no tenga desbordamiento horizontal.

El ajuste se limita a la presentación de Recientes en Foco. Se conservan el almacenamiento, los límites, la deduplicación y la lectura de los modelos. No hay cambios en Clásico, motor, visor, formato ni componentes compartidos. La rama no requiere unir Foco 33 ni Foco 34 para revisarla.

## Validación local

- La prueba de fecha original falló en español, inglés, alemán, francés, hindi y chino. Tras la corrección pasó en los seis. Se revisaron las capturas en español e hindi. Cada grupo de fecha y hora ocupó una línea.
- Pasaron los ocho recorridos de `foco-recientes.spec.ts` sin omisiones, incluidas las copias homónimas, la deduplicación, el foco al quitar una fila y el cambio entre disposiciones. Los 63 casos de unidad en diez archivos y `npm run build` también pasaron. La compilación emitió advertencias de tamaño de paquetes.
- En la revisión de QA se pidió verificar que existieran los dos números de orden y que el formato se comprobara según el archivo. Tras la evaluación interna se repitió el recorrido con tres instantes diferentes, dentro del mismo minuto. Se comprobó el sello temporal de cada fila en los seis idiomas. La captura final está en la carpeta del recorrido bajo `output/playwright/foco35/segundos/`.

## Referencia de rendimiento

Se repitió el mismo recorrido automatizado de `llaveros.3mf` a 1024 × 768 px en Chromium sin ventana. La copia de Foco 34 servía de referencia. Se comprobó con Git que su código de aplicación y el recorrido de Recientes coincidían con `ec96b773`. Tanto la carga inicial como la reapertura devolvieron 95 piezas en un paso en las dos ejecuciones.

| Tramo | Base sin ajuste | Foco 35 |
|---|---:|---:|
| Importar y verificar la escena | 22,62 s | 22,74 s |
| Abrir el menú y verificar la fila | 26,24 s | 20,08 s |
| Reabrir y verificar la escena | 20,48 s | 21,06 s |

La demora también ocurre con el código previo. Se hizo una ejecución por versión en copias distintas. Los tramos incluyen esperas de la automatización y las comprobaciones de estado. La diferencia entre ambas mediciones no permite atribuir una aceleración o una regresión al ajuste visual. La prueba del visor bajo demanda sigue pendiente en el trabajo coordinado con Claude.

## Reproducción

En una copia de la rama con dependencias instaladas, asignar `KURA_MODELS_DIR` a la carpeta que contiene `llaveros.3mf` para incluir el caso de 95 piezas. Sin esa muestra la prueba se omite. Dejando `KURA_URL` sin definir, el proyecto utiliza el puerto temporal 5290.

```powershell
node node_modules/@playwright/test/cli.js test e2e/foco-recientes.spec.ts --project=chromium --workers=1 --trace=off --reporter=list
npm.cmd test -- --maxWorkers=1 src/components/foco/RecentModelImports.test.tsx src/utils/dateTimeFormat.test.ts src/store/recentModel src/store/__tests__/recentModelImport.store.test.ts src/__tests__/repoRules.test.ts src/i18n/translations.test.ts
npm run build
```

El recorrido de fechas usa un archivo único y dos homónimos. Las capturas locales `fechas-es.png` y `fechas-hi.png` están en las carpetas del recorrido bajo `output/playwright/foco35/antes/` y `output/playwright/foco35/correccion/`. Se conservan fuera de Git.

## Alcance

El resultado corresponde a Chromium de escritorio a 1024 × 768 px. El reinicio que originó el hallazgo se hizo en Foco 34 antes del ajuste. No se comprobó aquí el ejecutable de Windows ni un lector de pantalla. Quedan la evaluación independiente y las suites de integración del orquestador.

## Revisión interna

Un agente distinto del revisor de QA calificó el código con 95/100, la funcionalidad cubierta con 96, la usabilidad con 94, la presentación con 95 y la documentación con 97. Señaló que dos marcas de tiempo idénticas podían ocultar un intercambio de fechas. Se amplió la prueba y se volvió a ejecutar con éxito. Estas notas internas se excluyen de la evaluación a ciegas.
