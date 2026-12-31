<!--
 * @file docs/diseno/SIMPLIFICAR_DESVIACION.md
 * @description Diseño corto del lote 8: que la desviación informada por Simplificar nunca sea menor que la real.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Simplificar: una desviación que nunca se queda corta

Estado: **aprobado por el autor el 28-dic-2026** («Apruebo el diseño»). Lote 8 de [PLAN_CORRECCIONES.md](../PLAN_CORRECCIONES.md), retomado por la consulta 65 (opción A). Carril funcional.

## El problema

Simplificar dice cuánto se apartó el resultado de la pieza original, y «Por tolerancia» promete no apartarse más de lo pedido. En algunos casos las dos cosas son falsas: la cifra sale menor que la real y el resultado se pasa. Ejemplo reproducido hoy: una bandeja de 300 mm con un agujero de 0,35 mm de radio, pidiendo 0,25 mm. El programa informa 0,20 mm y el resultado se aparta 0,34 mm, porque tapó el agujero.

## Por qué fallaron las tres versiones anteriores

Las tres medían en puntos sueltos, cada vez mejor elegidos. Siempre quedaba una forma sin un punto en el lugar justo, y la última, que salía a buscarlo, no terminaba con piezas giradas. Ninguna podía asegurar su cifra.

## Qué se propone

**Medir por zonas y no por puntos.** Cada cara se recorta en trozos hasta que cada trozo queda comprobado entero. Si los vértices de un trozo están a cierta distancia o menos de un mismo triángulo de la otra malla, todo el trozo también lo está. El resultado es un tope garantizado: la desviación real nunca lo supera (salvo el redondeo de coma flotante) y el tope queda a lo más 1 % por encima.

- **La cifra que se informa es ese tope.** «Por tolerancia» acepta un resultado solo si el tope cabe en lo pedido.
- **Siempre termina.** Hay un máximo de consultas. Si se alcanza, se informa el tope logrado hasta ahí, que es mayor que el real pero nunca menor, y «Por tolerancia» descarta ese resultado.
- **Reemplaza** el recorrido por puntos y aristas de la rama (unas 400 líneas). De la rama se conservan las caras compartidas (`sharedFaces.ts`), el reintento con vértices fijos y las pruebas.
- No cambian el algoritmo de reducción, los avisos ni el panel.

## Lo que ya se midió

Prototipo desechable, fuera del repositorio, contra el código de la rama (28-dic; evidencia en `.eval-tmp/lote-8-diseno/`). Son 26 casos, no una batería: sirve para saber que el camino es viable, no para darlo por bueno.

| Caso | Informa la rama | Tope garantizado | Tiempo del tope | Tiempo de la rama |
|---|---|---|---|---|
| Bandeja, agujero de 0,35 mm | 0,2000 (falso) | 0,3482 | 22 ms | 142 ms |
| Placa con 4 agujeros, girada (la que no terminaba) | 1,5595 | 1,5614 | 31 ms | 414 ms |
| Hilo de 2 mm | 0,9997 | 1,0050 | 3 ms | 19 ms |
| Ocarina, 38 mil triángulos | 0,0670 | 0,0673 | 1,0 s | 1,1 s |
| Fénix, 253 mil | 0,0579 | 0,0580 | 10,8 s | 7,9 s |
| Frieren, 478 mil | 0,0767 | 0,0775 | 14,8 s | 11,1 s |

Las tres primeras filas usan un margen de 0,5 %; las otras, de 1 %. Ningún caso llegó al máximo de consultas en la versión final. Los tiempos son de una sola corrida, con otras corriendo a la vez.

**Un dato que obliga a cambiar las pruebas:** en la bandeja, el medidor de referencia del lote anterior también dio 0,2000. La batería no podía ver esa falla.

## Primero, la comparación automática

Antes de cambiar el motor se escribe una herramienta que corre las mismas piezas en `main` y en la rama y marca sola cada salida distinta (triángulos, volumen, túneles, avisos, desviación, si se aplica o no). Cada diferencia tiene que caer en una de estas reglas; si no cae en ninguna, la prueba falla:

1. **La cifra sube** hasta la real más 1 %.
2. **Más triángulos porque `main` se pasaba** de la tolerancia pedida.
3. **Más triángulos en el borde:** `main` cumplía, pero la búsqueda ahora elige otro resultado. Se listan una por una y no pueden pasar de 5 de cada 100 piezas al azar.

Aparte de las tres reglas, el autor aceptó el 29-dic-2026 cinco diferencias, una por una y sin ampliar ninguna regla: en ellas `main` se pasaba de lo pedido y ahora cumple sin más triángulos. Están en [DECISIONES.md](../DECISIONES.md).

Las piezas: primitivas, hilos, membranas, bandejas con agujeros chicos, piezas comunes con agujeros, 200 al azar con semilla fija y tres modelos reales. Todas las chicas van **también giradas**. La referencia es doble: puntos muestreados, con muestreo propio dentro de cada agujero tapado, y el tope garantizado calculado aparte con otro margen.

## Criterios de aceptación (fijos)

1. En toda la batería, la cifra informada no es menor que la de referencia (margen: 0,001 mm).
2. «Por tolerancia» nunca entrega un resultado que se aparte más de lo pedido, con el mismo margen.
3. La cifra informada no pasa de la real en más de 1 %, salvo que se alcance el máximo de consultas.
4. Toda operación termina: las piezas chicas de la batería, giradas o no, en menos de 10 s cada una.
5. Cada diferencia con `main` cae en una de las tres reglas de arriba; lo demás sale idéntico.
6. El tiempo total de Simplificar no sube más de 30 % en ningún modelo de la batería que en `main` tome más de 1 s.
7. Medir y decidir nunca se contradicen: un resultado aceptado por tolerancia informa una cifra que cabe en ella.
8. «Sin pérdida», Detallar y Suavizar entregan lo mismo que en `main`; solo puede cambiar la cifra informada.
9. Los recorridos de Simplificar siguen en verde, y hay una prueba que falla al quitar cada pieza nueva del cálculo.

## Costo e impacto

- **Costo:** un lote de unas 3 horas, con dos evaluaciones. Tope: una ronda de corrección.
- **Si no pasa,** se deja `main` como está, con la limitación escrita en la guía, y no se retoma.
- **Archivos:** `src/engine/simplify/` y sus pruebas. No toca la interfaz, el formato `.kongroth`, las herramientas MCP ni nada de Codex.
- **Lo que notarás:** en piezas comunes, nada. En algunas, la cifra sube un poco porque ahora es la verdadera. En unas pocas quedan más triángulos, porque el resultado de antes no cumplía lo pedido o quedaba justo en el límite.
- **Riesgo principal:** el tiempo con mallas de más de 500 mil triángulos, que no se midió. Lo cubre el criterio 6, con tinker y Frieren en la batería.

## Fuera de este lote

Lo que ya pasa en `main` y está en el anexo: la tolerancia mínima propuesta que a veces no sirve, la escala distinta por eje, que informa de más, y la membrana de 0,0005 mm que no termina «Por cantidad».
