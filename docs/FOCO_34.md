<!--
 * @file docs/FOCO_34.md
 * @description Pruebas de Deshacer por operación y de continuidad entre Foco y Clásico.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 34 · Deshacer en Foco y Clásico

28 de diciembre de 2026 · Rama local `codex/foco-34-deshacer` · Base `ec96b773` · Pruebas `003102b6`

Seguimiento de CLAUDE-026 y CLAUDE-027. La base incluye los lotes 10 (`948ff0e2`) y 11 (`c2201c86`). El cambio se limita a tres recorridos automatizados y este informe. La rama de Foco 33 sigue en `df392308`, a la espera de su propia evaluación.

## Qué podía pasar inadvertido

La prueba de Espejar deducía la disposición de `?foco=1`. Sin ese parámetro, una ejecución normal podía probar solo Clásico. También elegía el primer botón llamado «Deshacer». Si el aviso estaba roto o ausente, el botón de la barra podía revertir la última acción y ocultar el problema.

## Pruebas de escritorio

| Archivo | Comprobación |
|---|---|
| `e2e/foco-espejar.spec.ts` | Ejecuta cada eje en las dos disposiciones a 1024 × 768. Importa un STL asimétrico, pulsa S, espeja y revierte desde el aviso de ese eje. Verifica coordenadas, índices, identidad de la pieza, posición, escala, selección y cantidad de pasos. |
| `e2e/foco-espejar.spec.ts` | Espeja X e Y en Foco. Con F8 comprueba tanto el anuncio como la visibilidad de la barra. En Mensajes de Clásico solo Y se puede deshacer. De vuelta en Foco se puede deshacer X. Tras rehacer ambos, deshace Y desde su mensaje y espeja Z. A igual longitud del historial, el mensaje de Y queda desactivado y el de Z revierte solo Z. |
| `e2e/foco-operacion.spec.ts` | Al cambiar a Clásico durante la creación de texto, la operación concluye una vez. Deshacer en la barra superior retira el texto y conserva la base. |
| `e2e/foco-reinicio.spec.ts` | Deshace las importaciones desde la barra superior. Cubre el reinicio de un perfil de Chromium aislado, materiales OBJ, preferencia de Recientes, fallos de almacenamiento y sincronización entre pestañas. |

## Resultados y reproducción

Pasaron los nueve recorridos de los tres archivos. Tras la revisión se añadió una comprobación explícita de visibilidad de la barra después de cada F8 y se repitieron los tres recorridos de Espejar. Pasaron las 58 pruebas dirigidas de siete archivos, incluidas las reglas del repositorio.

También pasaron tres recorridos compartidos en Foco con el parámetro `?foco=1`. El aviso de Ahuecar no deshizo el cambio posterior. Recalcular tres objetos conservó la selección y ocupó un único paso. Al iniciar Ajustar a la impresora, Buscar orientaciones se canceló una vez, sin dejar un análisis activo ni un cuadro obsoleto. Se usó el STL de prueba de 1,2 millones de triángulos. Esta última prueba comprueba el resultado de la cancelación y la interfaz, sin medir el consumo de memoria.

Para repetir los tres archivos y las pruebas dirigidas desde la raíz de la copia, con las dependencias instaladas, usar los siguientes comandos.

```powershell
node node_modules/@playwright/test/cli.js test e2e/foco-espejar.spec.ts e2e/foco-operacion.spec.ts e2e/foco-reinicio.spec.ts --project=chromium --workers=1 --trace=off --reporter=list
npm.cmd test -- --maxWorkers=1 src/__tests__/repoRules.test.ts src/components/__tests__/toastUndoStale.test.tsx src/store/__tests__/undoExactStep.store.test.ts src/store/__tests__/toastReturnOnUndo.store.test.ts src/store/__tests__/historySequences.store.test.ts src/store/__tests__/cancelBetweenTasks.store.test.ts src/store/__tests__/cancelSequences.store.test.ts
```

La configuración del proyecto inicia un servidor local temporal en el puerto 5290 con `KURA_URL` sin definir. Para contrastar los tres casos compartidos, usar un servidor de desarrollo de la misma rama ya iniciado y asignar su URL con `?foco=1` solo al proceso de pruebas. El recorrido de cancelación busca los modelos de evaluación locales y se omite cuando faltan.

```powershell
node node_modules/@playwright/test/cli.js test e2e/deshacer-paso-exacto.spec.ts e2e/qa40-cancelar-verdad.spec.ts -g "el aviso de Ahuecar|Recalcular tres piezas|empezar un análisis cancela el anterior" --project=chromium --workers=1 --trace=off --reporter=list
```

Los registros locales quedan en `output/playwright/foco34/`, fuera de Git. `cambios.log`, `espejoFinal.log`, `unidad.log` e `integracion.log` distinguen los recorridos de Foco, la repetición, las pruebas de unidad y los recorridos compartidos.

## Límites

Esta tanda valida la interfaz en Chromium. No sustituye el reinicio del ejecutable de Windows, las suites completas ni la evaluación del orquestador. El componente de avisos compartido y el visor siguen a cargo de Claude. La comprobación del aviso de F8 en campos numéricos depende del criterio definitivo del lote 12.

## Revisión interna

El revisor de QA pidió contrastar el anuncio de F8 con el cambio visible de disposición. Se comprobó la presencia de la barra de Foco en ambos sentidos y se repitieron los casos afectados. Tras la verificación, otro agente puntuó el código con 94/100, la cobertura funcional con 96, la verificación de usabilidad con 88, la claridad de resultados con 97 y la documentación con 97. Estas notas corresponden a los recorridos de prueba y se excluyen de la evaluación a ciegas.
