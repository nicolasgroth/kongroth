<!--
 * @file docs/FOCO_37.md
 * @description Separación visual de estado y fecha y pruebas de nombres accesibles de Recientes.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 37 · Estado y fecha en Recientes

29 de diciembre de 2026 · `codex/foco-37-recientes` · Base local `b0c7ee6a` (0.6.8)

Responde a [CLAUDE-032](mensajes/CLAUDE-032.md), puntos 3 y 4, y a la comprobación en francés de [CLAUDE-029](mensajes/CLAUDE-029.md). Solo cambia la presentación en Foco. Se conservan almacenamiento, orden de los homónimos, tamaño, fechas y acciones de los botones.

## Qué verificar

1. Importar un STL y dos versiones con el mismo nombre. Abrir Importar a 1024 px. Cuando estado y fecha caben en una línea se distinguen con « · ». El punto decorativo se coloca en el espacio entre columnas. Cuando la fecha baja, queda recortado fuera de la línea y no añade sangría.
2. Con español, inglés, alemán, francés, hindi y chino comprobar que fecha y hora no se separen, que los homónimos lleven segundos distintos y que el menú no se desborde. La prueba mide la posición del texto y del punto. Exige ejemplos de una y dos líneas sin depender de qué idioma cabe en cada equipo.
3. En francés comprobar «Le plus récent» y «Plus ancien». En español comprobar los nombres accesibles exactos de volver a importar y quitar. Los lectores de pantalla reciben la etiqueta del botón, sin el punto decorativo. Tras recargar, comprobar la geometría de ambos homónimos.

## Comprobación local

Pasaron 16 pruebas entre `RecentModelImports.test.tsx`, `dateTimeFormat.test.ts` y `repoRules.test.ts`. Pasó `npm run build` con el control de producción. Los ocho casos de `e2e/foco-recientes.spec.ts` pasaron en Chromium con un trabajador. Incluyen selección repetida, sincronización entre pestañas, foco al eliminar la última fila y seis importaciones desde Clásico. Se comprobaron tanto las filas en una línea como las que envuelven la fecha. No se ejecutaron las suites completas de distribución ni una sesión de lector de pantalla.

## Muestra grande

En una ejecución con Recientes activado, `llaveros.3mf` volvió a cargar sus 95 piezas después de deshacer, en un paso con una sola fila. En esta rama, aún con el visor continuo de 0.6.8, importar tardó 20,86 s, abrir el menú y comprobar la copia 22,69 s y reabrir 16,72 s. Son tiempos de un recorrido de Chromium en este equipo. Incluyen la interacción automatizada y las comprobaciones. No equivalen al tiempo de lectura del disco ni a la apertura en reposo medida en Foco 32 con Edge y Recientes desactivado.

## Revisión interna

Tras el QA, un agente independiente valoró el alcance cubierto sobre 100. Código 94, funcionalidad cubierta 94, utilidad para la usabilidad 95, presentación 94 y documentación 94. Excluir estas notas de la evaluación a ciegas.

La muestra incluye las dos distribuciones a 1024 px. Si con otras fuentes todas las filas cupieran en una sola línea, habría que ajustar la muestra para seguir cubriendo el salto de línea.
