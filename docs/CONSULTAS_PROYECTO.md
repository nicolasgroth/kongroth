# Consultas pendientes

Aquí queda solo lo que espera algo del autor: preguntas por responder y tareas que solo él puede hacer.
Se conversan en la conversación vigente del orquestador (desde el 20-dic, la del relevo de ese día), no en otras sesiones.
Lo ya decidido vive en [DECISIONES.md](DECISIONES.md), que parte con el índice de las consultas respondidas. Lo que prepara el orquestador antes de preguntar está en [TRASPASO.md](TRASPASO.md), sección «En preparación».

Actualizado el 27 de diciembre de 2026.

## Preguntas por responder

**Tres preguntas nuevas del 28-dic: la 67 (lote 9, Silueta y Cortador: las partes tenues de una imagen), la 65 (lote 8, Simplificar) y la 66 (el visor, que propone Codex).** La 64 (lote 7b) quedó respondida el 27-dic.

**Respondidas antes.** La 64 (lote 7b sin unir) el 27-dic: la 0.6.5 salió con la opción A y el autor aprobó después otra ronda («Dale con una ronda 2, sin ningún problema. Cuando sean cosas así, dale nomás»), que es la tercera; ver `DECISIONES.md`. La 63 (lote 4, Separar, Dividir y la 0.6.5) el 27-dic: «Aplica todas tus recomendaciones», ver `DECISIONES.md`. La 61 (lote 6) y la 62 (evaluadores) el 27-dic: «Apruebo tus recomendaciones para el lote 6 y dile a los evaluadores las limitaciones conocidas». La 60 (lote 4) el 26-dic: «Tercera ronda corta». La 59 (lote 3d: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 10:15, ver `DECISIONES.md`. La 58 (lote 3b: una tercera ronda corta, sí) la respondió el autor el 26-dic a las 08:00, ver `DECISIONES.md`. La 52 (publicar las versiones al cerrarlas: sí), la 55 (barra de vista a 1280 px: solo iconos) y la 57 (cambio de nombre: después de las correcciones) las respondió el autor el 25-dic a las 23:50, ver `DECISIONES.md`. La 56 (lote W) la respondió el autor el 25-dic a las 13:15: un lote nuevo solo con los cuatro arreglos que pasan, ver `DECISIONES.md`. La 54 (lote W) la respondió el autor el 25-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 51 (Linux y macOS) y la 53 (el «0.5.0» del título) las respondió el autor el 24-dic a las 11:25, ver `DECISIONES.md`. La 50 (lote K) la respondió el autor el 22-dic: una tercera ronda acotada, ver `DECISIONES.md`. La 49 (qué hacer con el lote M, y con el J) la respondió el autor el 22-dic: se unen por excepción, ver `DECISIONES.md`. La 47 (OBJ con Z arriba) y la 48 (clavija cuadrada) las respondió el autor el 20-dic y van en el lote de motor I; las tres dudas del QA (Cortador desde imagen, tolerancia inicial de Simplificar y porcentaje de la segmentación) también, ver `DECISIONES.md`. De la 39 queda la lista de referencia para después del 24.

### 67. Lote 9 (Silueta y Cortador): una parte tenue de la imagen queda fuera, ¿se acepta?
El lote pasó con código 90 y funcional 92 y no se unió: espera esta respuesta. Corrige lo pedido: el texto y los trazos miden lo dibujado (antes salían 1 px más gruesos), un marco con centro transparente sale con su agujero y las sombras difusas quedan fuera. Para eso un punto de la imagen cuenta como figura solo si tiene al menos la mitad de la opacidad de la parte más opaca. La contra: una parte tenue junto a otra opaca también queda fuera, sin aviso, y hoy entra. Un disco de contorno opaco y relleno al 45 % sale como anillo; un rectángulo mitad al 40 % y mitad opaco sale solo con la mitad opaca. No se puede distinguir un relleno al 40 % de una sombra al 40 % con una sola regla. Aparte hay un defecto claro, que se arregla en cualquier caso: un solo punto opaco suelto junto a una figura al 40 % deja solo ese punto.

Va en la misma decisión: un dibujo negro sobre blanco opaco con el centro transparente antes daba solo el dibujo y ahora da la placa con su agujero (es la misma regla que hace salir bien el marco).

- **A (recomendada):** aceptar la regla, con una ronda corta antes de unir: arreglar el punto suelto y avisar en el panel cuando una parte tenue quedó fuera. Entra en la 0.6.6 si vuelve a pasar la evaluación.
- **B:** unir la rama como está y dejar el punto suelto y el aviso para después.
- **C:** que las partes tenues sigan entrando como hoy. Vuelven a entrar las sombras y el texto fino engorda de nuevo; del lote quedarían el marco y los trazos finos que ya no se cortan.

Detalle y mediciones en `EVALUACIONES.md` (28-dic, lote 9) y en la fila del 28-dic de `DECISIONES.md`.

### 65. Lote 8 (Simplificar) quedó sin unir: ¿cómo se retoma?
El lote corrige que Simplificar informe una desviación menor que la real. La rama `fix/lote-8-simplificar` quedó con código 79 y funcional 88, sin bloqueos (mínimo 85). Según la batería de la sesión, `main` informa de menos en 43 de 60 casos de hilo fino, en 91 de 200 al azar y en los tres modelos reales, y se pasa de la tolerancia pedida en Fénix y Frieren; la rama, en ninguno. Lo que le falta: sigue informando de menos al tapar un agujero chico en una cara grande (igual que `main`), un caso tarda 33 % más (un toro de 262 mil triángulos «Por cantidad»: de 5,0 a 6,7 s; el tope era 30 %) y tres mallas chicas quedan con 2 a 36 triángulos de más. Una segunda ronda intentó lo del agujero y dejó a Simplificar sin terminar con piezas giradas; se revirtió.

- **A (recomendada):** retomarlo después del lote 12 con un diseño corto que apruebas antes: la búsqueda nueva con tope de pasos, pruebas con piezas giradas y con límite de tiempo, y decir si el caso del toro se acepta. No entra en la 0.6.6.
- **B:** unir la rama como está, por excepción, porque en lo medido es mejor que `main` en todo salvo el tiempo de ese toro; lo del agujero chico queda anotado como limitación. Entraría en la 0.6.6.
- **C:** dejarlo al final de la cola, junto al 7b, sin fecha.

Con el 7b ya van dos lotes de motor que no llegan tras varias rondas y pasan a «diseño nuevo»: en los dos, cada ronda arregló un caso y rompió otro que las pruebas no cubrían.

### 66. Dibujar el visor solo cuando algo cambia (lo propone Codex): ¿cuándo?
Codex midió (`CODEX-015` y `CODEX-016`, ramas `codex/foco-31-perfil-visor` y `codex/foco-32-qa-visor`, solo diagnóstico) que el visor dibuja sin parar aunque nada cambie, y que con `llaveros.3mf` (95 piezas) y sin tarjeta gráfica abrir un menú tarda cerca de 2,8 s contra 10 ms si se dibuja solo cuando hace falta. Propone que el orquestador haga ese cambio en el visor compartido y él lo comprueba. Dice que tú pediste coordinar la optimización del visor; no lo pude confirmar. Es una mejora de velocidad, no una corrección, y toca el visor de Clásico y de Foco: el riesgo es que una vista quede sin actualizarse (él ya vio una, la vista frontal con la tecla 1).

- **A (recomendada):** después de la 0.6.6, como primer lote de mejoras, con un diseño breve que apruebas.
- **B:** ahora, intercalado en la cola de correcciones, antes de la 0.6.6.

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
