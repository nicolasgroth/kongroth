<!--
 * @file docs/diseno/SILUETA_Y_CORTADOR.md
 * @description Diseño corto del lote 9: que Silueta y Cortador saquen de una imagen la figura que se dibujó.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Silueta y Cortador: la figura que se dibujó

Estado: **aprobado por el autor el 29-dic-2026, con la opción A en las tres decisiones** (consulta 69). Lote 9 de [PLAN_CORRECCIONES.md](../PLAN_CORRECCIONES.md), retomado por la consulta 68 (opción A). Carril funcional.

## El problema

La pieza no sale con la forma del dibujo. Ejemplo reproducido hoy: la palabra «Kongroth» en letra fina, sobre transparente, a 70 mm de ancho. Con el programa actual sale con 41 % más de superficie y las cinco letras pegadas en un solo bloque. Un marco con el centro transparente responde «No se detectó ninguna figura», y una sombra difusa agranda la pieza.

**Lo que no sabíamos:** el defecto más grande no es la transparencia. Es el alisado del contorno, que rellena toda separación de hasta unos 7 puntos de la imagen (3,5 mm en una pieza de 70 mm). Pega letras y tapa huecos, también sobre fondo blanco. Estaba anotado como limitación y la rama no lo tocó: con ella, «Kongroth» todavía sale en 3 partes y con 11 % de más.

## Por qué fallaron las tres rondas

El programa decide primero, punto por punto, si es figura o fondo. Ahí pierde el borde suave de la imagen y queda una escalera. Todo lo demás son parches para arreglarla: alisar, lo que pega letras y borra rayas finas; devolver las rayas borradas, lo que también devuelve rayitas que son basura; y descartar motas, lo que a veces borra figura. Cada ronda ajustó un parche y descompuso otro.

## Qué se propone

**No decidir punto por punto: trazar el contorno donde la imagen pasa por la mitad.** El borde suave de una imagen dice cuánto de cada punto cubre la figura, así que el contorno se puede ubicar entre dos puntos. Sale liso y con el ancho correcto, sin alisar después. Son cuatro reglas:

1. **La opacidad de la figura** es la que alcanza al menos una décima parte de la tinta. Un punto opaco suelto no la cambia.
2. **El contorno pasa por la mitad de esa opacidad.** Es la regla que ya aceptaste, con su aviso cuando algo tenue queda fuera. Sobre fondo opaco, pasa por el umbral del panel.
3. **Una raya de menos de 2 puntos de ancho se refuerza antes de trazar,** comparándola con lo que tiene a dos puntos por lado. Un borde, una sombra o una zona pareja no cambian.
4. **Una parte suelta muy chica no entra:** menos de 6 puntos de superficie, o menos de 0,2 % de la parte más grande. Un agujero de menos de 6 puntos se rellena. Si toda la figura es así de chica, el mínimo baja con ella.

El prototipo tiene 120 líneas. Reemplaza el corte por puntos, el alisado, `imageOpacity.ts` (218 líneas) y `lostStrokes.ts` (60).

Los mínimos van en puntos y no en milímetros: si no, la misma mancha entraría al pedir una pieza más grande.

**Librerías.** `d3-contour` (ISC, compatible) y `marchingsquares` (AGPL-3.0) trazan contornos así, pero no refuerzan rayas ni descartan partes, y esa etapa son unas 45 líneas: no compensa sumarlas. `potrace` (GPL-2.0) parte de blanco y negro, justo lo que se quiere evitar. El repositorio no tiene nada que lo haga.

## Lo que ya se midió

Prototipo desechable contra `main` (`0af4bcf9`) y la rama (`9a563b6f`), el 28-dic, con imágenes de 140 puntos y piezas de 70 mm. Se compara con la figura verdadera, que se conoce porque la dibuja la prueba. Evidencia en `.eval-tmp/lote-9-diseno/`.

| Imagen | `main` | Rama | Propuesta |
|---|---|---|---|
| Texto fino, 5 letras: superficie y partes | +40,9 %, 1 | +11,3 %, 3 | −0,8 %, 5 |
| Logo con texto sobre blanco, 10 partes | +16,4 %, 3 | +16,4 %, 3 | −0,3 %, 10 |
| Marco con centro transparente | Sin figura | Bien | Bien |
| Estrella con sombra de 6 y 20 puntos | +27,9 y +38,7 % | +9,7 y +9,2 % | +2,8 y +2,3 % |
| Dos placas unidas por una raya de 1 punto, opacidad 126, 127 y 128 | Unidas | Con 126, cortadas | Unidas |
| Disco y rayita opaca suelta de 1 × 4 (bloqueo 1) | +2,5 % | −47,4 % | +0,2 % |
| «L» tenue con mota opaca en la punta (bloqueo 2) | Bien | Brazo recortado | Bien |
| Trazo de 3 puntos: ancho que sale | 4,03 | 3,48 | 2,98 |
| Trazo de 1 punto: ancho y veces cortado, de 12 | 2,17 y 1 | 1,43 y 0 | 1,26 y 0 |

**Al azar.** Son textos, logos, trazos, anillos, marcos y figuras; rectos, girados o corridos medio punto; con sombras, motas y borde duro. «Bien» es tener las partes y los agujeros correctos y un error medio de borde de hasta 0,5 mm.

| | `main` | Rama | Propuesta |
|---|---|---|---|
| 200 imágenes con que se ajustó el prototipo: bien | 30 | 65 | 195 |
| 400 imágenes nuevas, sin ajustar nada: bien | 58 | 123 | 390 |
| Las 400: error de superficie de la imagen del medio | 23,1 % | 14,0 % | 0,6 % |
| Siluetas abiertas (600) y cortadores abiertos (400) | 0 | 0 | 0 |

También se probó lo más barato, la rama con un alisado menor: ayuda, pero no alcanza. Con una exigencia más dura (0,25 mm) da 110 de 200; la rama tal cual, 23, y la propuesta, 187.

**Tiempo.** Una silueta de 2.048 puntos toma 171 ms (65 en `main`, 225 en la rama). El cortador de una rejilla fina, 3,8 s (11,7 y 9,7).

### Dónde sale peor

- **Rayita suelta larga.** Una de 1 × 8 queda fuera, pero una de 1 × 16 junto al disco entra y achica la figura cerca de 48 %. Con trazo duro, `main` la borra. Es la decisión 2.
- **Rayas de medio punto:** se cortan en 10 de 12 posiciones, contra 6 en `main` (que las entrega de casi 2 puntos). Desde 0,7 puntos se cortan menos que en `main`.
- **Agujeros mínimos entre rayas que se cruzan.** En 2 de las 600 imágenes al azar la cuenta sale mal y en `main` bien: en una falta un agujero y en la otra sobra.
- **Imágenes chicas sin borde suave:** la escalera se nota algo más. El contorno de un disco mide 5 % más de lo debido (2 % en `main`), aunque queda más cerca del real.
- **Dibujo gris medio sobre blanco:** queda 9,9 % más chico, porque manda el umbral del panel. En `main` sale 9,4 % más grande y con las letras pegadas.
- **Letra muy chica** (trazo de 1,3 puntos): +8,9 % y 13 partes de 14. En `main`, +154 % y 2 partes.

## Primero, la comparación automática

Antes de cambiar el motor se escribe una herramienta que corre las mismas imágenes en `main` y en la rama, en los dos modos. Mide dos cosas:

- **Contra el dibujo verdadero:** en ninguna imagen la versión nueva puede tener peores partes, agujeros o borde que `main`. Las excepciones se listan una por una.
- **Contra `main`:** casi todas las piezas van a cambiar, así que cada zona distinta tiene que caer en una de estas reglas. Si no, la prueba falla:
  1. **Relleno:** `main` tapaba una separación o un hueco de hasta 7 puntos.
  2. **Borde:** el contorno se mueve hasta 1 punto, por el corte a la mitad.
  3. **Tenue:** estaba bajo la mitad de la opacidad de la figura.
  4. **Parte suelta:** se descarta por chica, o entra una que `main` borraba.
  5. **Fondo:** la transparencia del centro ahora cuenta como fondo.

Las imágenes: la lista fija del prototipo (37), 400 al azar con semilla nueva (con figuras de 30 a 100 % de opacidad y rayitas de 1 a 40 puntos) y unas diez reales. Una parte se dibuja en Chrome, porque el prototipo solo lo imita.

## Criterios de aceptación (fijos)

1. En la lista fija, partes y agujeros iguales a los del dibujo, salvo la letra de 1,3 puntos y las rayitas sueltas que la regla 4 deja entrar.
2. En 400 imágenes al azar nuevas, 97 % o más bien, según la definición de arriba.
3. En ellas, a lo más 1 % con partes o agujeros correctos en `main` y malos aquí, cada una listada.
4. Trazos de 2, 3 y 5 puntos: ancho medio a no más de 0,1 del dibujado. Los de 1 punto: hasta 1,4 y ninguno cortado, en 12 posiciones.
5. Los dos bloqueos de la rama y la raya con opacidad 126, 127 y 128 salen como en la tabla.
6. Una sombra difusa cambia la superficie 3 % o menos.
7. Toda pieza sale cerrada, en los dos modos.
8. Cada diferencia con `main` cae en una de las cinco reglas.
9. Una imagen del panel toma menos de 0,1 s en Silueta, y una de 2.048 puntos, menos de 0,5 s.
10. Relieve y litofanía entregan lo mismo que en `main`.
11. El panel avisa cuando deja fuera algo tenue o una parte suelta, en los 6 idiomas.
12. Hay una prueba que falla al quitar o cambiar cada una de las cuatro reglas.

## Qué queda de la rama

- **Se conserva:** el fondo transparente también en el centro, el aviso de partes tenues con sus textos, el recorrido `imagen-figura.spec.ts` y las pruebas de tamaño (`imageFigureSize`, `imageTransparentBackground`, `engineWorkerCreation`), revisadas contra el dibujo verdadero.
- **Se borra:** `imageOpacity.ts`, `lostStrokes.ts`, sus pruebas y el alisado de `generators.ts`.
- Se parte de una rama nueva desde `main`.

## Costo, impacto y riesgos

- **Costo:** un lote de unas 3 horas, con dos evaluaciones. Tope: una ronda de corrección.
- **Si no pasa,** `main` queda como está, con la limitación escrita en la guía.
- **Archivos:** `generators.ts`, `imageInput.ts`, uno nuevo para el contorno, el diálogo de Imagen a 3D, los textos y las pruebas de imagen. No toca el formato `.kongroth` ni las herramientas MCP.
- **Lo que notarás:** casi toda pieza nueva sale algo más delgada y con más detalle. Falta revisar si recalcular una pieza ya creada la cambia.
- **Riesgo principal:** solo se midieron dibujos sintéticos. No se probaron imágenes reales, fotos, JPG con ruido ni la reducción que hace el navegador. Lo cubre la comparación, que va primero.

## Decisiones que te tocan

**1. Las letras y partes separadas, ¿salen separadas?** Hoy quedan pegadas si están a menos de unos 3,5 mm, así que una palabra sale en un bloque. Con la propuesta salen letras sueltas.
- **A (recomendada):** se respeta el dibujo.
- **B:** se siguen pegando. Se mantiene lo que conoces, y también la mayor parte del error.
- **C:** A ahora, y más adelante una opción «Unir partes cercanas» en el panel, con la distancia a elección.

**2. ¿Desde qué tamaño una parte suelta es figura?** Ninguna regla distingue una rayita que es basura de una que es dibujo. En los 27 logos con texto de la prueba:

| Límite, respecto de la parte más grande | Logos con todas sus partes |
|---|---|
| **A (recomendada):** 0,2 % | 27 de 27 |
| **B:** 0,5 % | 22 de 27 |
| **C:** 1 % | 15 de 27 |

Subir el límite deja fuera rayitas más largas, pero borra puntos de «i» y letras chicas junto a un dibujo grande. En los tres casos, el panel avisa lo que dejó fuera.

**3. Un dibujo negro sobre blanco opaco con el centro transparente, ¿qué es?** Hoy sale solo el dibujo.
- **A (recomendada, es lo que hace la rama):** si el 1 % o más de la imagen es transparente, la figura es todo lo opaco. Sale la placa con su agujero, y es lo que arregla el marco.
- **B:** la transparencia interior cuenta solo cuando por color no se encuentra figura. Conserva lo de hoy en ese caso, pero un marco con adornos de dos tonos daría solo los adornos. No se midió.

## Fuera de este lote

El tamaño a que el panel reduce la imagen (140 puntos), que limita el detalle; el umbral de claridad para dibujos de color sobre blanco; y la opción de incluir las partes tenues.
