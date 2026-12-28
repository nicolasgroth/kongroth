# Consultas pendientes

Aquí queda solo lo que espera algo del autor: preguntas por responder y tareas que solo él puede hacer.
Se conversan en la conversación vigente del orquestador (desde el 20-dic, la del relevo de ese día), no en otras sesiones.
Lo ya decidido vive en [DECISIONES.md](DECISIONES.md), que parte con el índice de las consultas respondidas. Lo que prepara el orquestador antes de preguntar está en [TRASPASO.md](TRASPASO.md), sección «En preparación».

Actualizado el 28 de diciembre de 2026.

## Preguntas por responder

**Una pregunta nueva del 28-dic: la 68 (lote 9, Silueta y Cortador, quedó sin unir tras tres rondas).** La 65, la 66 y la 67 quedaron respondidas el 28-dic; de la 39 queda la lista de referencia.

**Respondidas antes.** La 65 (lote 8, Simplificar), la 66 (el visor que propone Codex) y la 67 (lote 9, las partes tenues) el 28-dic a las 10:10: «te acepto todas las recomendaciones de las preguntas que me estabas haciendo, el 65, 66, 67», la opción A en las tres; ver `DECISIONES.md`. La 64 (lote 7b sin unir) el 27-dic: la 0.6.5 salió con la opción A y el autor aprobó después otra ronda («Dale con una ronda 2, sin ningún problema. Cuando sean cosas así, dale nomás»), que es la tercera; ver `DECISIONES.md`. La 63 (lote 4, Separar, Dividir y la 0.6.5) el 27-dic: «Aplica todas tus recomendaciones», ver `DECISIONES.md`. La 61 (lote 6) y la 62 (evaluadores) el 27-dic: «Apruebo tus recomendaciones para el lote 6 y dile a los evaluadores las limitaciones conocidas». La 60 (lote 4) el 26-dic: «Tercera ronda corta». La 59 (lote 3d: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 10:15, ver `DECISIONES.md`. La 58 (lote 3b: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 08:00, ver `DECISIONES.md`. La 52 (publicar las versiones al cerrarlas: sí), la 55 (barra de vista a 1280 px: solo iconos) y la 57 (cambio de nombre: después de las correcciones) las respondió el autor el 25-dic a las 23:50, ver `DECISIONES.md`. La 56 (lote W) la respondió el autor el 25-dic a las 13:15: un lote nuevo solo con los cuatro arreglos que pasan, ver `DECISIONES.md`. La 54 (lote W) la respondió el autor el 25-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 51 (Linux y macOS) y la 53 (el «0.5.0» del título) las respondió el autor el 24-dic a las 11:25, ver `DECISIONES.md`. La 50 (lote K) la respondió el autor el 22-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 49 (qué hacer con el lote M, y con el J) la respondió el autor el 22-dic: se unen por excepción, ver `DECISIONES.md`. La 47 (OBJ con Z arriba) y la 48 (clavija cuadrada) las respondió el autor el 20-dic y van en el lote de motor I; las tres dudas del QA (Cortador desde imagen, tolerancia inicial de Simplificar y porcentaje de la segmentación) también, ver `DECISIONES.md`. De la 39 queda la lista de referencia para después del 24.

### 68. Lote 9 (Silueta y Cortador) quedó sin unir tras tres rondas: ¿cómo se retoma?
Aceptaste la regla de la mitad de la opacidad (consulta 67) con una ronda corta. Esa ronda dio código 88 y funcional 78, con un bloqueo; autoricé una más, la última, y dio 80 y 77, con dos bloqueos nuevos: una rayita opaca suelta de 4 px o más entra en la pieza y achica la figura (un disco pierde 36 % de volumen), y una mota opaca en la punta de un trazo tenue lo acorta. En `main` no pasa ninguna de las dos. La rama `fix/lote-9-silueta` (`9a563b6f`) queda sin unir; Silueta y Cortador siguen como en la 0.6.5, con sus defectos de antes (texto fino 20 % más grueso, un marco con centro transparente da «No se detectó ninguna figura», las sombras entran en la figura).

Con el 7b y el 8 ya son tres lotes de motor en que cada ronda arregla un caso y rompe otro que las pruebas no cubrían.

- **A (recomendada):** retomarlo después de la 0.6.6, con un diseño corto que apruebas antes, igual que el lote 8. El diseño parte por la herramienta que faltó: una comparación automática contra `main`, con imágenes dibujadas en el navegador en todo el rango de opacidades, que marque sola cada pieza que cambia de forma y exija una regla aceptada que lo explique. Recién después se programa.
- **B:** rescatar ahora, en un lote chico, solo lo que no depende de la regla de opacidad (el marco con centro transparente y los trazos finos que ya no se cortan), si al revisarlo resulta separable. Entraría en la 0.6.6 o en una 0.6.7.
- **C:** dejarlo al final de la cola, junto al 7b, sin fecha.

Detalle en `EVALUACIONES.md` (28-dic, lote 9) y en la sección «Lote 9, sin unir» del anexo.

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
