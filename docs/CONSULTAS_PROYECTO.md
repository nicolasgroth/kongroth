# Consultas pendientes

Aquí queda solo lo que espera algo del autor: preguntas por responder y tareas que solo él puede hacer.
Se conversan en la conversación vigente del orquestador (desde el 20-dic, la del relevo de ese día), no en otras sesiones.
Lo ya decidido vive en [DECISIONES.md](DECISIONES.md), que parte con el índice de las consultas respondidas. Lo que prepara el orquestador antes de preguntar está en [TRASPASO.md](TRASPASO.md), sección «En preparación».

Actualizado el 27 de diciembre de 2026.

## Preguntas por responder

**Pregunta abierta: la 63 (lote 4, Separar, Dividir y la 0.6.5), aquí abajo.** El autor vuelve el 27-dic cerca de las 12:00.

### 63. Lote 4 sin unir tras su tercera ronda: ¿una cuarta que solo quita, dejarlo o unirlo así? ¿Y Separar?
La tercera ronda del lote 4 (volumen y partes) terminó el 27-dic con código 82 y funcional 80; antes tenía 89 y 83. Sigue **sin unir**, en la rama `fix/lote-4-volumen`. Sus notas: 64 y 86, 82 y 90, 89 y 83, 82 y 80. Ninguna vuelta tuvo 85 en los dos.

Lo que pediste corregir en esa ronda quedó bien: la pieza agrandada con «Escalar ×1000» ya mide lo correcto. Las notas bajaron por otra cosa. Al medir, la sesión encontró que «Separar piezas sueltas» puede entregar piezas que no suman el original, sin aviso, cuando dos cuerpos comparten una arista. **Eso pasa hoy en `main` y en la 0.6.4 publicada** (96 de 200 casos, según la sesión; no lo comprobé yo). Lo arregló a medias, fuera de lo que decía el encargo, y los dos evaluadores castigaron la mitad que faltó.

**Primera pregunta: ¿qué se hace con el lote 4?**

- **A (recomendada):** una cuarta ronda que solo quita. Se saca todo lo de Separar; queda el volumen, que es de lo que trata el lote, con la corrección de la escala. Una evaluación, esta vez con la lista de limitaciones conocidas. Cerca de 1 hora y 1 punto. Necesita tu sí. Riesgo: es la quinta evaluación de este lote y puede no llegar.
- **B:** dejarlo sin unir y seguir.
- **C:** unir por excepción la versión de la segunda ronda (89 y 83). No tiene la corrección de la escala.

**Segunda pregunta: ¿Separar va como lote propio, antes que los que quedan?** Es una falla que daña la pieza sin avisar y está publicada. Recomiendo que sí: un lote corto solo de Separar, con el arreglo ya probado en la rama (sin el límite) y revisando los dos modelos reales que cambian su número de piezas. Iría justo después del lote 7.

**Tercera pregunta (agregada el 27-dic, 04:00): ¿el mismo lote lleva también una falla parecida de Dividir?** Al cerrar el lote 6 apareció que Dividir puede entregar una pieza con menos material que el informado, sin aviso. **También pasa hoy en `main` y en la 0.6.4**; el lote 6 no la causa ni la cambia. Es rara: 7 de 600 modelos de prueba según la sesión y 5 de 545 según el evaluador, en cuerpos con dos tiras chicas, girados 90° y fuera del origen; a la pieza le falta entre 17 y 31 %. En tres intentos en la app no apareció. No lo comprobé yo.

- **A (recomendada):** un solo lote corto, después del 7, para las dos: Separar y Dividir comparan lo que entregan con lo que informan, y corrigen o avisan. Cerca de 2 horas.
- **B:** dos lotes, uno por cada una.
- **C:** dejar la de Dividir para después de las correcciones, por lo rara.

**Cuarta pregunta (agregada el 27-dic, 07:05): ¿cuándo sale la 0.6.5?** Le corresponden los lotes 3 a 7. El 7 (Placas) ya está unido, con código 85 y funcional 92. Dejó un retroceso: un hueco suelto, sin agrupar, en las copias de un Patrón hecho en Armado queda lejos de su pieza al volver a Imprimir. Lo está corrigiendo un lote corto, el 7b, que partí sin esperarte. No publiqué la 0.6.5 porque falta saber qué pasa con el lote 4.

- **A (recomendada):** publicarla cuando cierre el 7b y esté resuelto lo del lote 4, entre o no entre.
- **B:** publicarla apenas cierre el 7b, sin el lote 4.

**Respondidas antes.** La 61 (lote 6) y la 62 (evaluadores) el 27-dic: «Apruebo tus recomendaciones para el lote 6 y dile a los evaluadores las limitaciones conocidas». La 60 (lote 4) el 26-dic: «Tercera ronda corta». La 59 (lote 3d: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 10:15, ver `DECISIONES.md`. La 58 (lote 3b: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 08:00, ver `DECISIONES.md`. La 52 (publicar las versiones al cerrarlas: sí), la 55 (barra de vista a 1280 px: solo iconos) y la 57 (cambio de nombre: después de las correcciones) las respondió el autor el 25-dic a las 23:50, ver `DECISIONES.md`. La 56 (lote W) la respondió el autor el 25-dic a las 13:15: un lote nuevo solo con los cuatro arreglos que pasan, ver `DECISIONES.md`. La 54 (lote W) la respondió el autor el 25-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 51 (Linux y macOS) y la 53 (el «0.5.0» del título) las respondió el autor el 24-dic a las 11:25, ver `DECISIONES.md`. La 50 (lote K) la respondió el autor el 22-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 49 (qué hacer con el lote M, y con el J) la respondió el autor el 22-dic: se unen por excepción, ver `DECISIONES.md`. La 47 (OBJ con Z arriba) y la 48 (clavija cuadrada) las respondió el autor el 20-dic y van en el lote de motor I; las tres dudas del QA (Cortador desde imagen, tolerancia inicial de Simplificar y porcentaje de la segmentación) también, ver `DECISIONES.md`. De la 39 queda la lista de referencia para después del 24.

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
