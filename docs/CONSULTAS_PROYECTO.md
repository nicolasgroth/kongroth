# Consultas pendientes

Aquí queda solo lo que espera algo del autor: preguntas por responder y tareas que solo él puede hacer.
Se conversan en la conversación vigente del orquestador (desde el 20-dic, la del relevo de ese día), no en otras sesiones.
Lo ya decidido vive en [DECISIONES.md](DECISIONES.md), que parte con el índice de las consultas respondidas. Lo que prepara el orquestador antes de preguntar está en [TRASPASO.md](TRASPASO.md), sección «En preparación».

Actualizado el 30 de diciembre de 2026.

## Preguntas por responder

**77. Hueco suelto: ¿aceptas también el caso 60011?** Es uno de los 10 que aceptaste, pero estaba mal descrito: no sale un corte de más, sino que una pieza que hoy se imprime perforada sale casi entera. En Armado su hueco ya estaba fuera de ella, y el otro hueco que la cruza es de otra pieza (dos reglas que aprobaste). Lo que queda sin regla es un roce de 2 mm³.

- **A (recomendada):** aceptarlo.
- **B:** corregirlo antes de unir.

**78. Hueco suelto: ¿autorizas una segunda ronda de corrección?** Quedó sin unir con código 82, funcional 90 y un bloqueo: en Armado, si arrastras una pieza y la devuelves justo a donde estaba, su hueco no vuelve con ella: queda corrido o fuera, y en ese caso la pieza se imprime entera. El diseño permitía una sola ronda, ya usada.

- **A (recomendada):** una ronda corta, cerca de una hora, con evaluadores nuevos.
- **B:** dejarlo sin unir.

**79. ¿Siguen las placas del 3MF, Foco 36 a 38 y los avisos?** Ninguno depende del hueco suelto, pero la regla de noche detiene toda la cola con un bloqueo.

- **A (recomendada):** seguir con la cola.
- **B:** esperar a cerrar el hueco suelto.

De la 39 queda la lista de referencia.

**Respondidas antes.** La 75 (publicar la 0.6.9) el 29-dic: «Sí, publícala». La 76 (las 10 excepciones del hueco suelto) el 30-dic: «Si, acepto»; vale para 9, porque la 60011 estaba mal descrita (consulta 77). La 72 (diseño del hueco suelto) y la 73 (diseño de las placas del 3MF) el 29-dic a las 11:13: «A en los dos», la opción A en todo. La 74 (excepciones de Silueta y Cortador) el 29-dic a las 11:11: «Sí, acéptalas»; ver `DECISIONES.md`. La 69 (diseño de Silueta y Cortador), la 70 (diseño del visor) y la 71 (subir Simplificar) el 29-dic por la mañana: «Apruebo el 1 y el 2, el 3 dale con a», la opción A en todo; ver `DECISIONES.md`. La 68 (lote 9 sin unir) el 28-dic por la tarde: «Dale con A», después de la 0.6.6 y con un diseño corto que apruebas; ver `DECISIONES.md`. La 65 (lote 8, Simplificar), la 66 (el visor que propone Codex) y la 67 (lote 9, las partes tenues) el 28-dic a las 10:10: «te acepto todas las recomendaciones de las preguntas que me estabas haciendo, el 65, 66, 67», la opción A en las tres; ver `DECISIONES.md`. La 64 (lote 7b sin unir) el 27-dic: la 0.6.5 salió con la opción A y el autor aprobó después otra ronda («Dale con una ronda 2, sin ningún problema. Cuando sean cosas así, dale nomás»), que es la tercera; ver `DECISIONES.md`. La 63 (lote 4, Separar, Dividir y la 0.6.5) el 27-dic: «Aplica todas tus recomendaciones», ver `DECISIONES.md`. La 61 (lote 6) y la 62 (evaluadores) el 27-dic: «Apruebo tus recomendaciones para el lote 6 y dile a los evaluadores las limitaciones conocidas». La 60 (lote 4) el 26-dic: «Tercera ronda corta». La 59 (lote 3d: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 10:15, ver `DECISIONES.md`. La 58 (lote 3b: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 08:00, ver `DECISIONES.md`. La 52 (publicar las versiones al cerrarlas: sí), la 55 (barra de vista a 1280 px: solo iconos) y la 57 (cambio de nombre: después de las correcciones) las respondió el autor el 25-dic a las 23:50, ver `DECISIONES.md`. La 56 (lote W) la respondió el autor el 25-dic a las 13:15: un lote nuevo solo con los cuatro arreglos que pasan, ver `DECISIONES.md`. La 54 (lote W) la respondió el autor el 25-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 51 (Linux y macOS) y la 53 (el «0.5.0» del título) las respondió el autor el 24-dic a las 11:25, ver `DECISIONES.md`. La 50 (lote K) la respondió el autor el 22-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 49 (qué hacer con el lote M, y con el J) la respondió el autor el 22-dic: se unen por excepción, ver `DECISIONES.md`. La 47 (OBJ con Z arriba) y la 48 (clavija cuadrada) las respondió el autor el 20-dic y van en el lote de motor I; las tres dudas del QA (Cortador desde imagen, tolerancia inicial de Simplificar y porcentaje de la segmentación) también, ver `DECISIONES.md`. De la 39 queda la lista de referencia para después del 24.

### 39. Fallas anotadas sin lote: ¿cuál se mira después?
Reparar quedó arreglado y cerrado el 13-dic en dos lotes: orientación de las partes (código 86, funcional 90) y muchas partes y mallas grandes (código 85, funcional 92); ver `DECISIONES.md` y `EVALUACIONES.md`. No hay lote abierto y la cola que aprobaste (consulta 40) quedó completa. El volumen de los modelos que se cruzan (inspector, Medir, separar cuerpos y por color) se resolvió en el lote 5 del plan de cierre, el 17-dic.

Anotadas de antes: Comprobar encaje marca «Justo» con holgura 0 entre piezas en diagonal que solo se tocan en una arista; y, del lote de la barra (13-dic), el botón Dividir no se habilitó en 240 s con el busto Anubis en cama de 50 mm (explicado el 23-dic en el lote N: está bien apagado, con su motivo); y, del lote de la pintura (13-dic), Dividir por zonas con dos partes que se cruzan entrega una sola pieza y no avisa que el plan quedó en una zona (pasa igual sin pintura).

Del primer lote de Reparar (13-dic): Dividir por zonas todavía no avisa de una parte al revés; Reparar y Dividir deciden «dentro» con criterios distintos (sin caso reproducido). El aviso del inspector para un modelo cerrado con una parte al revés (la opción B que tenía esta consulta) se hizo en el segundo lote por decisión del orquestador: está en «Decididas sin el autor» de `DECISIONES.md` para que la revises.

Del segundo lote de Reparar (13-dic): que Reparar quita partes chicas ya se midió y su arreglo está aprobado (consulta 43, en `DECISIONES.md`); reparar un cuerpo de 2 millones de triángulos tarda de 14 a 22 s sin un progreso fiable; con miles de partes una dentro de otra la comparación de cajas crece de forma cuadrática (34 s con 20 000 cubos concéntricos); Reparar varias piezas a la vez no informa las partes sin verificar. Que Dividir mostrara un aviso por cada parte suelta se corrigió el 24-dic (lote R).

## Tareas del autor (no son preguntas)

- **Abrir en el laminador** los archivos exportados de `.eval-tmp/flujo-principal/` (carpetas `pieza-hueca`, `multicolor` y `corte-en-z`; el mismo contenido está en el artefacto `flujo-principal` de GitHub, que vence el 22-dic) e imprimir una pieza. Bambu Studio sigue sin probar.
- **Imprimir una pieza** de las exportadas, cuando puedas: el OBJ con Z arriba ya lo abriste el 24-dic («se ve bien»).
- **Revisar lo decidido sin ti** el 23 y el 24-dic en `DECISIONES.md` (cola de la noche, lote R, y la fila «Respuestas del autor del 24-dic, publicación de la 0.6.0 y cola del día»). El instalador 0.6.0 ya lo probaste; desde ahora los instaladores quedan en `instaladores/`, en la raíz del proyecto.
