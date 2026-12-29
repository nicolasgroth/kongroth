<!--
 * @file docs/FOCO_33.md
 * @description Seguimiento de la evaluación de Foco 30. Teclado, rótulos y avisos en escritorio.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 33 · Teclado y avisos de escritorio

27 de diciembre de 2026 · Rama local `codex/foco-33-teclado` · Base `62a5ad92` · Código y pruebas `ea0ee8ec`

Seguimiento de [Foco 30](FOCO_30.md) y de los hallazgos del 27 de diciembre en [Evaluaciones](EVALUACIONES.md). Clásico sigue por defecto. F8 activa Foco y permite volver. La rama queda para evaluación independiente del orquestador.

## Correcciones y recorridos

| Punto | Cómo comprobarlo en Foco | Resultado esperado |
|---|---|---|
| 1 | Agrupar dos piezas, pulsar N, abrir Inspector completo desde la tarjeta y pulsar Esc. | Se cierra el inspector y el foco vuelve a la tarjeta. Se conservan el grupo y la pieza seleccionada. Otro Esc sale del grupo. |
| 2 | Con una pieza, abrir la lista desde el contador, enfocar el nombre de la tarjeta y pulsar Supr. | El botón de lista recibe el foco y Esc cierra la lista vacía. |
| 3 | Pulsar Enter en el contador y F2 desde Buscar vacío. Cambiar el nombre y confirmar. | El árbol recibe el foco y se crea un paso de historial. Esc vuelve al contador. La captura de F2 deja pasar la escritura de un filtro, los diálogos y las combinaciones con modificadores. |
| 4 | Seleccionar una pieza bloqueada y pulsar F2. Repetir desde el nombre de una placa y desde Proyecto. | En la pieza, el aviso identifica el bloqueo sin abrir la lista ni alterar el historial. Placa y Proyecto mantienen sus propios editores. |
| 5 | Con dos cubos de 30 mm, dos avisos largos y el Consejo expandido a 1280 × 640, pulsar F8 dos veces. | Siguen los dos avisos. Al volver, la barra queda debajo de la pieza, con 0 px² de intersección y sin cambios en selección ni historial. |

El manejo de F2 se instala en la tarjeta de escritorio. Solo Buscar requiere captura para tratar el atajo antes de que el campo lo consuma. El aviso por bloqueo espera a que los editores locales procesen el evento. Se reutilizan el renombrado y los avisos del editor.

**Punto 6.** La tarjeta anuncia el nombre y el estado de bloqueo en los seis idiomas. Se corrigió el género de los rótulos franceses de Recientes. El tirador izquierdo se desplaza según su ancho real. El texto de un aviso solo intercepta el clic cuando la barra está colocada y visible. La prueba de estilos aísla los estados sin colocar, durante el arrastre y fuera de encuadre cambiando temporalmente los atributos del elemento.

## Verificación local

- Las cuatro reproducciones de teclado fallaron sobre la base antes de la corrección. Se agregó un quinto recorrido para la prioridad de Placa y Proyecto y ocho casos de unidad, incluidos los tres orígenes de la lista y la recuperación del foco al borrar.
- `npm.cmd test -- --maxWorkers=2 src/components/foco src/components/__tests__/toastBarRoom.test.tsx src/components/__tests__/toastPointerThrough.test.tsx src/store/__tests__/quickActions.test.ts src/__tests__/repoRules.test.ts src/i18n` pasó con 233 pruebas en 27 archivos.
- `npm run build` pasó, incluida la comprobación de los ganchos de desarrollo.
- `npx playwright test e2e/foco-teclado.spec.ts e2e/foco-accesibilidad.spec.ts e2e/foco-rotulos.spec.ts --project=chromium --workers=1` pasó con 28 recorridos (8 de accesibilidad, 3 de rótulos y 17 de teclado). La prueba de rótulos cruza seis idiomas, seis anchos de 1024 a 1440 px y dos estados de lista. Se verificó además el tirador sin texto a 901, 1023 y 1024 px.
- Los registros de esta copia quedan en `output/playwright/foco33/`, fuera de Git.
- Se verificaron los dos enlaces relativos del informe. `npm run docs:enlaces` revisó 35 documentos de la guía y no encontró enlaces rotos.

## Desplazamiento de los avisos

**Punto 7 reproducido en Chromium con la cámara quieta.** Dos errores largos pueden quedar parcialmente ilegibles. La rueda desplaza el contenido y enseguida vuelve al inicio, aunque la altura disponible siga siendo la misma. La primera serie de 35 encuadres no necesitó desplazamiento. La segunda amplió los ángulos y las alturas. Una tercera comprobación midió los eventos de rueda en cuatro de los casos con recorte.

| Ventana en px | Alto visible de 125 px | Desplazamiento observado tras girar la rueda |
|---|---:|---:|
| 1280 × 540 | 118 px | 7 → 0 px |
| 1024 × 520 | 110 px | 15 → 0 px |
| 1024 × 480 | 93 px | 32 → 0 px |
| 1024 × 440 | 77 px | 48 → 0 px |

Para repetirlo en una prueba de desarrollo con `e2e/visor-helpers.ts` y Foco en español, partir del caso de dos cubos de 30 mm de `e2e/foco-accesibilidad.spec.ts`.

1. Usar 1280 × 640, Soporte en `[0, 15, 0]` y Tapa en `[60, 15, 0]`. Seleccionar Soporte, expandir el Consejo y poner los dos errores de ese recorrido. Esperar a que terminen las animaciones.
2. Redimensionar a 1024 × 480 y ejecutar `await ponerCamara(page, [100, 120, 330], [0, -60, 0])`. Comprobar que la pila tiene `scrollHeight > clientHeight`.
3. Registrar `scrollTop` en cada evento `scroll` de `.kura-viewport-wrap > .kura-toast-stack`. Con el puntero en el centro de la pila, ejecutar `await page.mouse.wheel(0, 52)`. Leer de nuevo tras 15 fotogramas. Un muestreo tardío puede perder el primer valor.
4. En una comprobación aparte, asignar `scrollTop` directamente y leerlo de inmediato y cinco fotogramas después. En los once encuadres con recorte de esta serie volvió a cero antes de mover la cámara. Al sacar la selección del encuadre se verificó además que el texto permite hacer clic en el visor y recupera la protección al volver.

**Para el orquestador.** Revisar `placeStackAroundBar` en `src/components/useToastBarRoom.ts`. Se observaron cambios de atributos de la pila durante la espera. La retirada temporal de `--foco-toast-height` antes de medir podría explicar el salto. Probar conservar el desplazamiento cuando se vuelven a medir los mismos avisos, limitado al espacio final, y comprobar que un aviso nuevo siga visible. El criterio de cierre es mantener la lectura mientras el contenido no cambie, sin solapar la barra ni modificar la ubicación en Clásico. La causa exacta sigue por verificar. Las sondas locales y los registros `sonda*.log` quedan en la carpeta de resultados indicada arriba.

## Texto para la guía compartida

**Modelos recientes.** Si dos archivos tienen el mismo nombre, «Más reciente · 1 de 2» identifica el último importado. Las entradas anteriores indican su posición. Comprueba el tamaño, la fecha y la hora para distinguir las copias. Si se importaron al mismo tiempo, se conserva el orden del lote.

**Lista de piezas.** Si hay un filtro en Buscar o en el árbol, Esc lo borra. Con la búsqueda vacía, Esc cierra la lista y vuelve al botón que la abrió. Si estabas cambiando un nombre, Esc cancela la edición. Cuando el foco vuelve al árbol, puedes usar Esc para cerrar la lista. Si eliminaste la última pieza, el foco vuelve al botón de la lista en la barra.

## Alcance de la entrega

- Los cambios de producto se limitan a `src/components/foco/` y `src/i18n/locales/foco.ts`. No se modificaron componentes compartidos, visor, motor, persistencia ni formatos. Las mediciones del visor siguen separadas en `codex/foco-31-perfil-visor` y `codex/foco-32-qa-visor`.
- Quedan a cargo del orquestador la cabecera de `useToastBarRoom.ts`, la guía compartida de Recientes y Esc, las suites completas y la evaluación a ciegas. Esta comprobación se hizo en Chromium de escritorio. No cubre reinicio nativo de Windows, lector de pantalla, contraste en todos los temas ni proyectos antiguos.

## Revisión interna del cambio

La primera revisión detectó que el aviso de pieza bloqueada podía adelantarse a F2 en Placa o Proyecto. Se ajustó el orden y se comprobaron ambos editores en Chromium. Tras el QA, un evaluador distinto calificó el cambio con 92/100 en código, 96 en funcionalidad cubierta, 94 en usabilidad, 92 en presentación y 97 en documentación. Falta comprobar con lector de pantalla cómo se anuncian el bloqueo y el retorno del foco. Estas notas son internas y deben excluirse de la evaluación a ciegas.
