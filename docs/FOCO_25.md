<!--
 * @file docs/FOCO_25.md
 * @description Copias con el mismo nombre y foco al quitar filas
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 25 · Copias con el mismo nombre y foco al quitar filas

27 de diciembre de 2026 · codex/foco-25-recientes · Base `13cf5adf` (0.6.4)

## Cambios y comprobación

Importar dos STL de geometrías distintas con el mismo nombre y recargar. La copia más reciente y las anteriores muestran posición, tamaño y hora en el menú. El nombre accesible de cada botón de abrir y quitar identifica la copia. Se conserva el orden de entrada dentro de un lote con marcas de tiempo idénticas.

Al quitar una copia con teclado, se elige la fila disponible en la misma posición o la anterior al llegar al final. Al quedar la lista vacía el foco vuelve a una acción de Importar. Si falla el borrado se puede reintentar y, si el usuario salió del menú, no se lo vuelve a enfocar.

Solo cambian `RecentModelImports.tsx`, los rótulos de los seis idiomas en `src/i18n/locales/foco.ts`, la prueba de componente y `e2e/foco-recientes.spec.ts`. Se conserva el almacenamiento y se evita añadir trabajo durante la importación.

## Evidencia

Cuatro pruebas del componente y seis recorridos de Chromium aprobados. Se verificaron la recuperación correcta por volumen, el foco durante una operación, la persistencia en dos pestañas y la convivencia con Clásico. En esta tanda se excluyó la prueba larga de las 95 piezas. La prueba de componente incluye reintento, foco y rótulos en seis idiomas.

El QA independiente no detectó otra regresión. Evaluación interna sobre 100 (funcionalidad, usabilidad, diseño, código y comentarios, en orden) de **96, 97, 95, 94 y 96**. Dos copias del mismo lote pueden compartir fecha y peso. En ese caso la posición distingue las filas. Falta la evaluación a ciegas de integración.
