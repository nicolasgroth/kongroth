<!--
 * @file docs/diseno/HUECO_SUELTO.md
 * @description Diseño corto del lote 7b: que un hueco suelto movido en Armado siga en su pieza al volver a Imprimir.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# El hueco suelto sigue en su pieza

Estado: **aprobado por el autor el 29-dic-2026, con la opción A en las tres decisiones** (consulta 72). Unido el 30-dic-2026, con código 87 y funcional 88. Lote 7b de [PLAN_CORRECCIONES.md](../PLAN_CORRECCIONES.md). Carril funcional. Reemplaza la idea de la rama `fix/lote-7b-hueco`.

## El problema

Un hueco suelto es una pieza en modo resta que no está agrupada. Ejemplo reproducido hoy en `main`: un cubo de 40 mm con un hueco encima. En Armado mueves los dos juntos, 80 mm hacia un lado y 60 hacia el fondo. Al volver a Imprimir el cubo regresa a su lugar y el hueco no: queda a 100 mm de donde iba, y el cubo se imprime entero, sin aviso.

**Lo que hay que corregir en nuestros registros:** la falla no nació con el lote 7. En la 0.6.4 ese mismo cubo ya salía entero. Lo que el lote 7 empeoró fue un solo caso: mover la pieza y su hueco y después hacer un Patrón (de 2 piezas, 1 perforada en la 0.6.4 y ninguna en `main`). A cambio arregló el orden contrario (de 1 a 2).

## Por qué fallaron las tres rondas

Kongroth no sabe de qué pieza es un hueco. Las tres rondas lo adivinaban en cada paso, mirando qué perforaba o a quién acompañaba. Con piezas apiladas un hueco cruza varias y no hay cómo adivinar bien: cada regla nueva acertaba en unos casos y le entregaba el hueco a otra pieza en otros. La última versión juntó unas diez reglas cuyo orden importaba.

## Qué se propone

**Que cada hueco recuerde de qué pieza es, y que su lugar al imprimir se calcule desde esa pieza.** La pieza se elige una vez, cuando la respuesta es clara, y se conserva. Después no se decide nada: se calcula. Son siete reglas:

1. **La pieza de un hueco es la primera que perfora,** al crearlo, moverlo o convertir algo en hueco. Si perfora varias de entrada, la que está con él en las dos vistas; si no se distingue, la de su grupo.
2. **La conserva mientras la perfore,** aunque cruce otras. Cambia solo si deja de perforarla y perfora otra. Si sacas el hueco y no toca nada, sigue siendo de su pieza.
3. **En Armado, al mover la pieza su hueco va con ella,** si la está perforando. En Imprimir, mover una pieza sigue como hoy.
4. **Su lugar respecto de la pieza es el mismo en las dos vistas.** Un hueco sin pieza está en el mismo lugar en ambas, como hoy.
5. **La copia de un hueco es de la copia de su pieza** (Patrón, Duplicar, Espejo y arrastrar con Alt).
6. **Si la pieza desaparece,** el hueco pasa al resultado que la reemplaza (restar, unir) o a otra que perfore. Si no hay, queda sin pieza.
7. **Ocultar, bloquear, agrupar, cambiar de vista o deshacer no cambian de quién es el hueco.**

Dos precisiones del 30-dic, sin cambiar las reglas. **Regla 1:** si el hueco llega junto con una pieza y ahí perfora también a una vecina quieta, es de la que se movió con él: es la que lo acompaña en las dos vistas. **Regla 4:** una parte recién dividida o cortada no tiene lugar guardado al imprimir, se calcula según las placas; el de su hueco tampoco se guarda, y sale de ella al cambiar de vista. Así sigue bien aunque después se creen, borren o cambien placas o la impresora.

**Por qué no repite la falla.** Una copia apilada cruza tres piezas, pero su hueco nació con ella y la sigue perforando: no hay nada que resolver. Y como el lugar es uno solo, los pasos en otro orden no pueden dejar dos versiones distintas.

**El archivo guarda siempre de qué pieza es cada hueco** (30-dic-2026). El `.kongroth` guardaba solo el lugar de cada objeto en las dos vistas, y de ahí se deducía la pieza al abrir. No alcanza: un hueco que cruza dos piezas, uno apartado o uno sin pieza podían volver distintos. Primero se guardó solo cuando había duda (consulta 83); quedaban casos en que abrir cambiaba algo. A la propuesta de guardarlo siempre, el autor respondió: «Sí, guárdalo siempre» (30-dic, en la conversación del orquestador, que lo reenvió). Sobre las versiones anteriores: «no tenemos problemas con que hayan versiones antiguas que no lo soporten […] Eso no es un factor hasta que saquemos una versión ya oficial como tal».

- **Cuándo se escribe:** en todo hueco suelto, con su pieza o con «ninguna», en la escena, en cada paso de Deshacer y Rehacer y en el borrador de recuperación. Ese archivo usa la versión 9. Un proyecto sin huecos sueltos sale igual que antes, byte a byte.
- **Al guardar,** si el dato nombra una pieza que no está en ese mismo paso, se omite: nunca se escribe un archivo que después no abra.
- **Al leer,** el dato manda. Si nombra algo que no es una pieza de esa misma escena, o viene en una versión anterior a la 9, el archivo se rechaza y la escena abierta no cambia.
- **Proyectos de una versión anterior:** no traen el dato y se deduce de los dos lugares, como antes. Abrirlos no los marca como modificados.
- **Lo que no cubre:** las versiones 0.6.9 y anteriores no abren un proyecto que tenga huecos sueltos. Lo que ya se dedujo mal en un proyecto viejo queda así al guardarlo.

El prototipo tiene 110 líneas, más unas 35 donde se conecta con el resto. No hay librería que buscar: usa la prueba de contacto que Kongroth ya tiene.

### Las otras ideas

| Idea | Resultado |
|---|---|
| Agrupar solo el hueco con su pieza | Arregla el caso simple. Falla al desagrupar en Armado y cuando el grupo tiene otra pieza que no se movió (probado). Además cambia tu árbol y tu selección |
| Un solo lugar para el hueco en las dos vistas | Es lo que hace `main`: es la falla |
| Volver a la 0.6.4 | No lo arregla: el cubo del ejemplo también salía entero, y se pierde el Patrón que corrigió el lote 7 |
| No corregir y avisar | La pieza sigue saliendo entera. No se midió |

En Tinkercad el hueco corta solo al agruparlo, y en PrusaSlicer y OrcaSlicer un volumen negativo es parte de un objeto: en los tres se sabe de quién es. Lo digo por conocimiento previo, no los abrí para este diseño.

## Lo que ya se midió

Prototipo desechable contra `main` (`b6ab346c`, igual a la 0.6.6 en esto) y la rama, el 29-dic. Se resta cada hueco y se mide el volumen de cada pieza. Evidencia en `.eval-tmp/lote-7b-diseno/`.

| Piezas que salen perforadas al imprimir | `main` | Rama | Propuesta |
|---|---|---|---|
| Mover pieza y hueco juntos | 0 de 1 | 1 | 1 |
| Moverlos y hacer un Patrón de 2 | 0 de 2 | 2 | 2 |
| Agrupar, mover y desagrupar | 0 de 1 | 1 | 1 |
| Pila de 3 copias (bloqueo de la ronda 3) | 3 de 3 | **1** | 3 |
| La misma, borrando la de abajo | 2 de 2 | **0** | 2 |
| Pila de 4, borrando la de abajo | 3 de 3 | **1** | 3 |
| Apilar una copia y ocultar el original | 2 de 2 | **1** | 2 |
| Corregir el hueco en Imprimir y mover los dos en Armado | 0 de 1 | 1, sin tu corrección | 1, con ella |

Las pilas de 2, 3 y 4, sueltas o agrupadas, con y sin borrar, salen todas bien. Los bloqueos de las rondas 1 y 2 (restar con otro hueco pendiente, agrupar tras correr la pieza) también. **Al azar** se corrieron 9.000 secuencias de cinco pasos: la mitad como las de la rama y la mitad agregando pilas. La sonda de la rama no apilaba, y por eso no vio su bloqueo; esta lo encuentra.

| | `main` | Rama | Propuesta |
|---|---|---|---|
| Huecos que al imprimir no cortan ninguna de las piezas que cortaban en Armado | 8.874 | 70 | **0** |
| Piezas perforadas en Armado que salen enteras | 7.060 de 16.076 | 955 | 299 de 16.936 |
| De ellas, las que tenían un hueco propio | — | 41 o más | **0** |
| Huecos que cortan una pieza que en Armado no tocaban | 1.457 | 497 | 264 |
| Secuencias con menos piezas perforadas que en `main`, en la misma escena | — | 129 | 6 |
| Proyectos que no se guardan o no se abren igual | 0 | 0 | 0 |

Las 299 estaban cruzadas solo por el hueco de otra pieza, que salió en la suya. Las 6 se revisaron: en 5, `main` perforaba con un hueco que en Armado no tocaba esa pieza; en la otra, el hueco se llevó a otra pieza. Las últimas 2.000 secuencias se corrieron con el prototipo terminado y semillas nuevas: cero huecos perdidos.

**Fallas del prototipo** que aparecieron midiendo y se corrigieron; cada una será una prueba: mover primero el hueco y después la pieza lo corría dos veces; cambiar de vista le daba pieza a un hueco que no tenía; una pieza que llegaba a un hueco apartado no lo recibía; y abrir un proyecto viejo con grupos perdía el lugar del hueco.

**Proyectos.** 150 guardados por `main` en Armado y abiertos con la propuesta: de 330 piezas perforadas al imprimir pasan a 390, y ninguna se pierde. 150 guardados por la propuesta y abiertos con `main`: imprimen lo mismo.

**Tiempo.** Con 300 pares, moverlos todos toma 17 ms (10 en `main`, 173 en la rama) y mover uno, 11 a 16 (7 a 10 en `main`). Primer movimiento con 1 millón de triángulos: 2 ms (725 en la rama), porque en mallas densas no revisa el contacto exacto y usa las cajas.

**Pruebas que ya existen,** corridas sobre el prototipo: 1.098 en verde de proyectos, placas, grupos, copias, patrones, imanes e historial. Fallaron 7: 6 necesitan el servidor MCP, que no estaba en la copia, y una de tiempo dio 301 ms contra 300 con el equipo cargado; no la repetí.

### Dónde sale peor

- **Un hueco que cruza dos piezas armadas sale solo en una.** En `main` también, pero a veces en la otra (65 piezas de las secuencias). Es la decisión 2.
- **Mover solo la pieza en Armado ahora mueve su hueco.** Lo vas a notar, y es la decisión 1. También si el hueco está bloqueado: el candado protege su lugar en la pieza (no se midió).
- **Un hueco apartado conserva la distancia a su pieza,** así que al imprimir puede caer sobre otra (parte de los 264).
- **Mallas de más de 50.000 triángulos:** un hueco cercano que no la toca puede quedar como suyo, porque se decide por cajas.

## Primero, la comparación automática

Antes de tocar el producto se deja como prueba la sonda de este diseño, corriendo las mismas secuencias en `main` y en la rama nueva. Mide el volumen de cada pieza y, además, que cada hueco siga en **su** pieza y no en cualquiera que perfore. Cada diferencia con `main` tiene que caer en una de estas reglas; si no, la prueba falla:

1. **Reunido:** en `main` el hueco quedaba lejos de su pieza.
2. **Acompaña:** se movió solo la pieza y el hueco fue con ella.
3. **Cruza dos:** el hueco sale en la suya, y en `main` en la otra.
4. **Ajeno:** en `main` la cortaba un hueco que en Armado no la tocaba.
5. **Al abrir:** un proyecto viejo cuyo hueco no cortaba nada al imprimir.

## Criterios de aceptación (fijos)

1. En 4.000 secuencias con semillas nuevas, la mitad con pilas, ningún hueco pierde todas las piezas que cortaba en Armado.
2. En ellas, ninguna pieza con un hueco propio que la perfore en Armado sale entera.
3. Pilas de 2, 3 y 4 copias, sueltas y agrupadas, con y sin borrar la de abajo: el volumen exportado es el de `main`.
4. Los bloqueos de las rondas 1 y 2 dan el resultado de `main`, o el de la regla «acompaña».
5. Ocultar, bloquear, cambiar de vista, deshacer, rehacer y cancelar un arrastre no cambian de quién es un hueco. Cada uno con una prueba que falle si se rompe.
6. Guardar y abrir no cambia nada: se ve, se imprime y se deshace igual que sin cerrar, también después de mover cualquier pieza, y cada hueco vuelve con la misma pieza, o sin ninguna. Un proyecto con huecos sueltos lleva la versión 9 y las versiones anteriores lo rechazan sin romperse; sin huecos sueltos, el archivo es idéntico al de antes. Abrir no marca el proyecto como modificado. *(Cambiado dos veces el 30-dic-2026. Antes: «el formato no cambia de versión y la 0.6.6 abre el archivo e imprime igual»; después, con la consulta 83, el dato se escribía solo si había duda. Ahora, siempre: «Sí, guárdalo siempre», del autor.)*
7. En 150 proyectos viejos, ninguna pieza que salía perforada deja de estarlo.
8. Secuencias hechas solo en Imprimir quedan exactamente como en `main`.
9. La app y el servidor MCP dan lo mismo al mover, copiar, restar y agrupar.
10. Cada diferencia con `main` cae en una de las cinco reglas.
11. Mover 300 pares toma menos de 30 ms, y el primer movimiento con 1 millón de triángulos, menos de 20.
12. Hay una prueba que falla al quitar cada una de las siete reglas.

## Qué queda de la rama

- **Se conserva:** las pruebas de `looseHoleInAssembly` (revisadas, varias esperan que el hueco no vaya con su pieza), la de secuencias con la nueva medida, el caso de `placas-armado.spec.ts` y el de `patternTools`.
- **Se borra:** `looseHolePoses.ts` y sus cambios en `subtractContact.ts`, `rigidFollow.ts`, historial y apertura. Se parte de una rama nueva desde `main`.

## Costo, impacto y riesgos

- **Costo:** un lote de unas 3 horas, con dos evaluaciones. Tope: una ronda de corrección. Si no pasa, `main` queda como está.
- **Archivos:** uno nuevo para la regla; `layoutPoses.ts`, `addonFollow.ts` (ya reasigna los imanes de las copias), `storeContext.ts`, `documentSlice.ts`, `projectCodec.ts`, `headlessPlates.ts` y `headlessPattern.ts`.
- **Pruebas y recorridos por revisar:** `layoutPoses`, `layout.store`, `copiesKeepHoles`, `duplicateInAssembly`, `patternInAssembly`, `mcpPlatesParity`, `patternTools`, `plateTools`; en navegador, `placas-armado`, `placas-vista` y `placas-repartir`. La guía `placas.md` queda pendiente y `docs/MCP.md` se actualiza.
- **Sin comprobar:** el servidor MCP, la app en navegador, el arrastre en pantalla, las secuencias hechas solo en Imprimir, los huecos sobre piezas de Dividir y los modelos reales. Las secuencias usan solo cajas, y el prototipo no pasó por la suite completa.

## Decisiones que te tocan

**1. En Armado, si mueves solo la pieza, ¿su hueco va con ella?** Hoy se queda atrás en la pantalla, aunque la pieza se imprime perforada.
- **A (recomendada):** sí, en Armado. Lo que ves es lo que se imprime.
- **B:** no, hay que mover los dos. Se midió: si mueves solo la pieza lejos de su hueco, sale entera al imprimir, y en `main` no pasa.
- **C:** sí, también en Imprimir. Más parejo, pero cambia algo que hoy usas para reubicar una pieza bajo un hueco. No se midió.

**2. Un hueco que cruza dos piezas armadas, ¿en cuál se imprime?** Por ejemplo, un pasador que atraviesa ambas.
- **A (recomendada):** en la suya, como en el resto. Para perforar las dos, aplicas la resta en Armado o duplicas el hueco. Queda escrito en la guía.
- **B:** lo mismo, con un aviso al pasar a Imprimir. En una pila avisaría por cada copia.
- **C:** en las dos. Un mismo hueco tendría que estar en dos lugares: es otro diseño, bastante mayor.

**3. Un proyecto viejo guardado en Armado con el hueco ya separado, ¿se corrige al abrirlo?**
- **A (recomendada):** sí, solo si al imprimir ese hueco no cortaba nada. Lo que ya salía bien no cambia.
- **B:** no se toca hasta que muevas la pieza o el hueco. Nada cambia solo, pero la pieza sigue saliendo entera.
- **C:** se corrige y se avisa cuántos huecos volvieron a su pieza. Suma textos en los 6 idiomas.

## Fuera de este lote

Que el hueco vaya con su pieza al cambiarla de placa o repartir en Imprimir; la pieza que nace de una resta en Armado sin lugar propio al imprimir; y mostrar en el árbol de quién es cada hueco.
