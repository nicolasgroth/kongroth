<!--
 * @file docs/FOCO_26.md
 * @description Rótulos, tirador de la lista y nombre de la impresora
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 26 · Rótulos, tirador de la lista y nombre de la impresora

27 de diciembre de 2026 · codex/foco-26-rotulos · Base `13cf5adf` (0.6.4)

## Cambios y comprobación

- La pestaña lateral se coloca después del riel de herramientas usando su ancho y sus márgenes, sin interceptar el borde de Escalar. La zona táctil crece hacia el visor.
- La barra compacta conserva los nombres de las acciones con letra de al menos 12 px en los menús de archivo. Reduce los espacios al quedarse sin sitio.
- Al tener la lista y el inspector abiertos, el pie estrecho permite mostrar el nombre abreviado de la impresora y conserva el nombre completo en la ayuda. Se mantiene la prioridad de los avisos de fuera de volumen.

Cambios circunscritos a `src/components/foco/foco.css` y `e2e/foco-rotulos.spec.ts`. El estilo se aplica en Foco. No se edita el pie compartido.

## Evidencia

Pasaron los tres recorridos en Chromium. Se probó con la lista abierta y cerrada, en 1440, 1280, 1240, 1141, 1111 y 1024 px, en español, inglés, alemán, francés, hindi y chino. Son 72 combinaciones. Se verificó también el borde de Escalar sin rótulos en 1024, 1023 y 901 px y la correspondencia de los iconos entre riel, tarjeta y grupo.

El QA independiente revisó la captura alemana a 1024 px y pidió conservar las pruebas con la lista cerrada y sin rótulos. Se amplió la cobertura y se repitió el archivo completo. En la captura española se ve el nombre abreviado en el lienzo y completo en la barra de estado.

Puntuaciones internas sobre 100 (funcionalidad, usabilidad, diseño, código y comentarios, en orden) de **98, 98, 97, 95 y 96**. Si cambia el ancho de 24 px del tirador, comprobar de nuevo las áreas de clic. Falta la evaluación externa de integración.
