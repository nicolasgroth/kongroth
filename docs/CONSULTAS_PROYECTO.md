# Consultas pendientes

Aquí queda solo lo que espera algo del autor: preguntas por responder y tareas que solo él puede hacer.
Se conversan en la conversación vigente del orquestador (desde el 20-dic, la del relevo de ese día), no en otras sesiones.
Lo ya decidido vive en [DECISIONES.md](DECISIONES.md), que parte con el índice de las consultas respondidas. Lo que prepara el orquestador antes de preguntar está en [TRASPASO.md](TRASPASO.md), sección «En preparación».

Actualizado el 26 de diciembre de 2026.

## Preguntas por responder

**Preguntas abiertas: la 61 (lote 6) y la 62 (evaluadores), aquí abajo.** El autor vuelve el 27-dic cerca de las 12:00.

### 61. Lote 6 (uniones de Dividir) sin unir y con un bloqueo: ¿qué se hace, y sigue la cola?
El lote 6 quedó **sin unir** el 26-dic: código 88 y funcional 80 tras tres rondas (la tercera fue automática, según tu regla del mismo día). La tercera ronda introdujo una falla grave, que cuenta como pérdida de datos: al fundir una tira chica con su cuerpo, la pieza a veces sale con un trozo menos y sin aviso (11 de 200 modelos en L con cortes a mano). Con el código de la segunda ronda eso no pasa (0 de 200) y las notas eran 90 y 80. `main` no se tocó; todo está en la rama `fix/lote-6-uniones`.

Lo que funciona en la rama: conectores sobre el contacto real cuando forma una L, sin choques en caras inclinadas, el motivo real de cada unión «para pegar» y cada frase de firmeza una sola vez. Lo que falla es una sola parte: fundir un fragmento con la pieza que toca.

**Primera pregunta: ¿qué se hace con el lote 6?**

- **A (recomendada):** una cuarta ronda que solo quita. Se saca del lote la parte de fundir fragmentos (queda como está hoy en `main` y anotada para después) y se evalúa el resto una vez. Cerca de 1 hora y 1 punto del límite semanal. Es una cuarta ronda: necesita tu sí. Riesgo: la nota funcional fue 80 dos veces y puede no llegar.
- **B:** dejarlo sin unir y seguir. Las uniones de Dividir vuelven a la cola como lote nuevo, después del 12.
- **C:** unir por excepción el código de la segunda ronda (90 y 80, sin la falla grave). No lo recomiendo: esa versión puede fundir un fragmento con la pieza equivocada, cosa que hoy no pasa.

**La segunda pregunta (si la cola seguía esa noche) ya está respondida:** el 27-dic a las 00:50 dijiste que partiera la tercera ronda del lote 4 y que siguiera con todo (fila del 27-dic en `DECISIONES.md`). Queda abierta solo la primera.

### 62. Evaluadores: ¿se les puede decir qué limitaciones conocidas quedan fuera del lote?
En los lotes 4 y 6 un evaluador nuevo bajó la nota por casos que ya fallaban en `main` y que el lote no tocó (en el 4, de 90 a 83). Hoy el evaluador recibe solo qué evaluar y cómo ejecutarlo.

- **A (recomendada):** agregar al alcance una lista corta de «limitaciones conocidas, fuera de este lote», tomada del anexo. El evaluador sigue a ciegas en todo lo demás: no ve notas, umbrales ni qué se corrigió. Riesgo: una lista larga puede esconder fallas que sí importan; por eso solo entra lo que ya está escrito en el anexo antes de empezar el lote.
- **B:** dejarlo como está. Las notas siguen midiendo la función completa, con el costo de más rondas.

**Respondidas antes.** La 60 (lote 4) el 26-dic: «Tercera ronda corta». La 59 (lote 3d: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 10:15, ver `DECISIONES.md`. La 58 (lote 3b: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 08:00, ver `DECISIONES.md`. La 52 (publicar las versiones al cerrarlas: sí), la 55 (barra de vista a 1280 px: solo iconos) y la 57 (cambio de nombre: después de las correcciones) las respondió el autor el 25-dic a las 23:50, ver `DECISIONES.md`. La 56 (lote W) la respondió el autor el 25-dic a las 13:15: un lote nuevo solo con los cuatro arreglos que pasan, ver `DECISIONES.md`. La 54 (lote W) la respondió el autor el 25-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 51 (Linux y macOS) y la 53 (el «0.5.0» del título) las respondió el autor el 24-dic a las 11:25, ver `DECISIONES.md`. La 50 (lote K) la respondió el autor el 22-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 49 (qué hacer con el lote M, y con el J) la respondió el autor el 22-dic: se unen por excepción, ver `DECISIONES.md`. La 47 (OBJ con Z arriba) y la 48 (clavija cuadrada) las respondió el autor el 20-dic y van en el lote de motor I; las tres dudas del QA (Cortador desde imagen, tolerancia inicial de Simplificar y porcentaje de la segmentación) también, ver `DECISIONES.md`. De la 39 queda la lista de referencia para después del 24.

### 39. Fallas anotadas sin lote: ¿cuál se mira después?
Reparar quedó arreglado y cerrado el 13-dic en dos lotes: orientación de las partes (código 86, funcional 90) y muchas partes y mallas grandes (código 85, funcional 92); ver `DECISIONES.md` y `EVALUACIONES.md`. No hay lote abierto y la cola que aprobaste (consulta 40) quedó completa. El volumen de los modelos que se cruzan (inspector, Medir, separar cuerpos y por color) se resolvió en el lote 5 del plan de cierre, el 17-dic.

Anotadas de antes: Comprobar encaje marca «Justo» con holgura 0 entre piezas en diagonal que solo se tocan en una arista; y, del lote de la barra (13-dic), el botón Dividir no se habilitó en 240 s con el busto Anubis en cama de 50 mm (explicado el 23-dic en el lote N: está bien apagado, con su motivo); y, del lote de la pintura (13-dic), Dividir por zonas con dos partes que se cruzan entrega una sola pieza y no avisa que el plan quedó en una zona (pasa igual sin pintura).

Del primer lote de Reparar (13-dic): Dividir por zonas todavía no avisa de una parte al revés; Reparar y Dividir deciden «dentro» con criterios distintos (sin caso reproducido). El aviso del inspector para un modelo cerrado con una parte al revés (la opción B que tenía esta consulta) se hizo en el segundo lote por decisión del orquestador: está en «Decididas sin el autor» de `DECISIONES.md` para que la revises.

Del segundo lote de Reparar (13-dic): que Reparar quita partes chicas ya se midió y su arreglo está aprobado (consulta 43, en `DECISIONES.md`); reparar un cuerpo de 2 millones de triángulos tarda de 14 a 22 s sin un progreso fiable; con miles de partes una dentro de otra la comparación de cajas crece de forma cuadrática (34 s con 20 000 cubos concéntricos); Reparar varias piezas a la vez no informa las partes sin verificar. Que Dividir mostrara un aviso por cada parte suelta se corrigió el 24-dic (lote R).

## Tareas del autor (no son preguntas)

- **Abrir en el laminador** los archivos exportados de `.eval-tmp/flujo-principal/` (carpetas `pieza-hueca`, `multicolor` y `corte-en-z`; el mismo contenido está en el artefacto `flujo-principal` de GitHub, que vence el 22-dic) e imprimir una pieza. Bambu Studio sigue sin probar.
- **Imprimir una pieza** de las exportadas, cuando puedas: el OBJ con Z arriba ya lo abriste el 24-dic («se ve bien»).
- **PR 29 y 30 de Dependabot y la alerta baja 17 de `hono`:** quedaron para después del 24 por decisión tuya; siguen abiertos y sin tocar. Falta que digas cuándo se miran.
- **Revisar lo decidido sin ti** el 23 y el 24-dic en `DECISIONES.md` (cola de la noche, lote R, y la fila «Respuestas del autor del 24-dic, publicación de la 0.6.0 y cola del día»). El instalador 0.6.0 ya lo probaste; desde ahora los instaladores quedan en `instaladores/`, en la raíz del proyecto.
