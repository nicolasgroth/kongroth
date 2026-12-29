# Consultas pendientes

Aquí queda solo lo que espera algo del autor: preguntas por responder y tareas que solo él puede hacer.
Se conversan en la conversación vigente del orquestador (desde el 20-dic, la del relevo de ese día), no en otras sesiones.
Lo ya decidido vive en [DECISIONES.md](DECISIONES.md), que parte con el índice de las consultas respondidas. Lo que prepara el orquestador antes de preguntar está en [TRASPASO.md](TRASPASO.md), sección «En preparación».

Actualizado el 28 de diciembre de 2026.

## Preguntas por responder

**Tres preguntas nuevas, del 29-dic:** 69, 70 y 71. De la 39 queda la lista de referencia.

### 69. Silueta y Cortador (lote 9): ¿apruebas el diseño?
Diseño en [SILUETA_Y_CORTADOR.md](diseno/SILUETA_Y_CORTADOR.md). En 400 imágenes de prueba nuevas acertó en 390, contra 58 de lo que hay hoy. Son dibujos sintéticos: faltan imágenes reales. Trae tres decisiones, con A recomendada en todas:
1. Letras y partes separadas. **A:** salen separadas, como en el dibujo. **B:** se siguen pegando. **C:** A ahora y, más adelante, una opción «Unir partes cercanas».
2. Tamaño mínimo de una parte suelta, respecto de la más grande. **A:** 0,2 %. **B:** 0,5 %. **C:** 1 %.
3. Dibujo negro sobre blanco opaco con el centro transparente. **A:** sale la placa con su agujero. **B:** sale solo el dibujo, salvo que por color no haya figura.

### 70. El visor dibuja solo cuando algo cambia: ¿apruebas el diseño?
Diseño en [VISOR_BAJO_DEMANDA.md](diseno/VISOR_BAJO_DEMANDA.md). Se nota en equipos sin tarjeta gráfica. Tres decisiones, con A recomendada en todas:
1. Cómo se hace. **A:** mixto, dibuja mientras hay actividad y medio segundo más. **B:** solo cuando algo lo pide. **C:** dejarlo como está.
2. Interruptor para volver a lo de hoy. **A:** visible en Ajustes. **B:** oculto.
3. Publicación. **A:** en su propia versión preliminar. **B:** junto con otros lotes.

### 71. Simplificar corregido: ¿se sube a GitHub y se publica?
El lote 8 está unido solo en el `main` de tu equipo. **A (recomendada):** se sube ahora y la versión 0.6.7 se publica cuando cierren Foco 34 y 35. **B:** se sube y se publica de inmediato. **C:** no se sube todavía.

**Respondidas antes.** La 68 (lote 9 sin unir) el 28-dic por la tarde: «Dale con A», después de la 0.6.6 y con un diseño corto que apruebas; ver `DECISIONES.md`. La 65 (lote 8, Simplificar), la 66 (el visor que propone Codex) y la 67 (lote 9, las partes tenues) el 28-dic a las 10:10: «te acepto todas las recomendaciones de las preguntas que me estabas haciendo, el 65, 66, 67», la opción A en las tres; ver `DECISIONES.md`. La 64 (lote 7b sin unir) el 27-dic: la 0.6.5 salió con la opción A y el autor aprobó después otra ronda («Dale con una ronda 2, sin ningún problema. Cuando sean cosas así, dale nomás»), que es la tercera; ver `DECISIONES.md`. La 63 (lote 4, Separar, Dividir y la 0.6.5) el 27-dic: «Aplica todas tus recomendaciones», ver `DECISIONES.md`. La 61 (lote 6) y la 62 (evaluadores) el 27-dic: «Apruebo tus recomendaciones para el lote 6 y dile a los evaluadores las limitaciones conocidas». La 60 (lote 4) el 26-dic: «Tercera ronda corta». La 59 (lote 3d: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 10:15, ver `DECISIONES.md`. La 58 (lote 3b: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 08:00, ver `DECISIONES.md`. La 52 (publicar las versiones al cerrarlas: sí), la 55 (barra de vista a 1280 px: solo iconos) y la 57 (cambio de nombre: después de las correcciones) las respondió el autor el 25-dic a las 23:50, ver `DECISIONES.md`. La 56 (lote W) la respondió el autor el 25-dic a las 13:15: un lote nuevo solo con los cuatro arreglos que pasan, ver `DECISIONES.md`. La 54 (lote W) la respondió el autor el 25-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 51 (Linux y macOS) y la 53 (el «0.5.0» del título) las respondió el autor el 24-dic a las 11:25, ver `DECISIONES.md`. La 50 (lote K) la respondió el autor el 22-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 49 (qué hacer con el lote M, y con el J) la respondió el autor el 22-dic: se unen por excepción, ver `DECISIONES.md`. La 47 (OBJ con Z arriba) y la 48 (clavija cuadrada) las respondió el autor el 20-dic y van en el lote de motor I; las tres dudas del QA (Cortador desde imagen, tolerancia inicial de Simplificar y porcentaje de la segmentación) también, ver `DECISIONES.md`. De la 39 queda la lista de referencia para después del 24.

### 39. Fallas anotadas sin lote: ¿cuál se mira después?
Reparar quedó arreglado y cerrado el 13-dic en dos lotes: orientación de las partes (código 86, funcional 90) y muchas partes y mallas grandes (código 85, funcional 92); ver `DECISIONES.md` y `EVALUACIONES.md`. No hay lote abierto y la cola que aprobaste (consulta 40) quedó completa. El volumen de los modelos que se cruzan (inspector, Medir, separar cuerpos y por color) se resolvió en el lote 5 del plan de cierre, el 17-dic.

Anotadas de antes: Comprobar encaje marca «Justo» con holgura 0 entre piezas en diagonal que solo se tocan en una arista; y, del lote de la barra (13-dic), el botón Dividir no se habilitó en 240 s con el busto Anubis en cama de 50 mm (explicado el 23-dic en el lote N: está bien apagado, con su motivo); y, del lote de la pintura (13-dic), Dividir por zonas con dos partes que se cruzan entrega una sola pieza y no avisa que el plan quedó en una zona (pasa igual sin pintura).

Del primer lote de Reparar (13-dic): Dividir por zonas todavía no avisa de una parte al revés; Reparar y Dividir deciden «dentro» con criterios distintos (sin caso reproducido). El aviso del inspector para un modelo cerrado con una parte al revés (la opción B que tenía esta consulta) se hizo en el segundo lote por decisión del orquestador: está en «Decididas sin el autor» de `DECISIONES.md` para que la revises.

Del segundo lote de Reparar (13-dic): que Reparar quita partes chicas ya se midió y su arreglo está aprobado (consulta 43, en `DECISIONES.md`); reparar un cuerpo de 2 millones de triángulos tarda de 14 a 22 s sin un progreso fiable; con miles de partes una dentro de otra la comparación de cajas crece de forma cuadrática (34 s con 20 000 cubos concéntricos); Reparar varias piezas a la vez no informa las partes sin verificar. Que Dividir mostrara un aviso por cada parte suelta se corrigió el 24-dic (lote R).

## Tareas del autor (no son preguntas)

- **Decir si llegaron los colores** en `2-dos-placas-con-colores.3mf` al abrirlo en Elegoo Slicer (ya dijiste que carga con una sola placa y que las figuras se ven bien).
- **Abrir en el laminador** los archivos exportados de `.eval-tmp/flujo-principal/` (carpetas `pieza-hueca`, `multicolor` y `corte-en-z`; el mismo contenido está en el artefacto `flujo-principal` de GitHub, que vence el 22-dic) e imprimir una pieza. Bambu Studio sigue sin probar.
- **Imprimir una pieza** de las exportadas, cuando puedas: el OBJ con Z arriba ya lo abriste el 24-dic («se ve bien»).
- **Revisar lo decidido sin ti** el 23 y el 24-dic en `DECISIONES.md` (cola de la noche, lote R, y la fila «Respuestas del autor del 24-dic, publicación de la 0.6.0 y cola del día»). El instalador 0.6.0 ya lo probaste; desde ahora los instaladores quedan en `instaladores/`, en la raíz del proyecto.
