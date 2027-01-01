<!--
 * @file docs/PENDIENTES_2027.md
 * @description Todo lo que queda por hacer en Kongroth al 1 de enero de 2027, con la prioridad propuesta y cómo se trabaja.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Pendientes de Kongroth, enero de 2027

Escrito el 1-ene-2027 para partir el año con una sola lista. **El orden es una propuesta del orquestador: el autor no lo ha decidido y Codex lo está revisando** (`docs/mensajes/CLAUDE-040.md`). Ningún trabajo de esta lista está en curso.

Este documento resume y ordena. El detalle de cada falla sigue en el [anexo](ANEXO_DESPUES_DEL_24.md) y el estado de cada función, en el [tablero](TABLERO.md). Si algo se contradice, manda el código.

## Dónde estamos

- **Publicada:** la [0.7.0](https://github.com/nicolasgroth/kongroth/releases/tag/v0.7.0), preliminar y solo para Windows, con el nombre nuevo. El autor la instaló y la dio por buena.
- **Terminado:** la [cola de correcciones](PLAN_CORRECCIONES.md) de diciembre y el cambio de nombre.
- **Sin unir:** Foco 36, de Codex. Las ramas de Codex con pruebas o diagnósticos (Foco 32, 39, 40, 41 y 43) tampoco están en `main`.

## Prioridad propuesta

| Orden | Qué | Lotes | Por qué ahí |
|---|---|---|---|
| 1 | Versión 0.7.1, correcciones cortas | 1 o 2 | Son fallas conocidas y una toca la seguridad |
| 2 | Cajas a medida | 2 a 3 | Es la extensión más corta y parte de la caja con tapa que ya existe |
| 3 | Elegir una cara, y después bisagras | 3 a 5 | Otras extensiones necesitan que se pueda señalar una cara |
| 4 | Textura por zonas | 4 a 6 | Necesita elegir la región y comparte patrones con las cajas |
| 5 | Comodidad de uso de lo que ya existe | por medir | Varias funciones quedaron bajo 85 en usabilidad |
| 6 | Lo grande, por grupos | 50 a 76 | Falta que el autor elija cuál va primero |

Los tamaños son gruesos: casi nada de esto tiene diseño.

### 1. Versión 0.7.1

Cada punto dice si está comprobado.

1. **Una variable MCP antigua en minúsculas se salta el modo de solo lectura, sin aviso.** Pasa también si la variable nueva existe vacía. Visto en `mcp-server/src/renamed.ts`. Va primero.
2. **El proyecto abierto con doble clic podría no abrirse, sin aviso,** si en ese instante la app no puede cambiar de documento. Leído en `useStartupProject.ts`, sin reproducir. El archivo no se daña.
3. **En Foco, la barra de desplazamiento de los avisos no responde,** y con el foco en un botón de un aviso, Av Pág y las flechas mueven la pieza. Lo midió un evaluador.
4. **Huecos sueltos:** «Quitar el giro» en Armado deja el hueco girado, y los botones Espejar X, Y y Z dejan el hueco atrás. Reproducidos en su lote.
5. **Un hueco que queda sobre una división** perfora una sola de las partes. Ya estaba antes de ese lote.
6. **Menores:** el aviso al soltar un archivo inválido no nombra `.kura`; comentarios con el sentido invertido por el cambio de nombre; la ayuda que puede salir tras un clic; «Ya se aplicó» junto a un paso que sigue vigente.

Los puntos 4 y 5 pueden ir en un segundo lote si el primero queda grande.

### 2 a 4. Extensiones

- **Cajas a medida:** caja y tapa con holgura elegible, tapa a presión o deslizante, divisiones y paredes caladas.
- **Elegir una cara:** los imanes y la torreta ya se colocan con un clic sobre la pieza. Falta que una extensión pueda pedirlo.
- **Bisagras:** unir dos piezas con una bisagra imprimible, eligiendo dónde va y su holgura.
- **Textura por zonas:** relieve con un patrón sobre una cara o región.
- **Después, sin orden:** tapas para una pieza existente, botones y teclas mecánicas, engranajes, Gridfinity, panel perforado, portapilas, llaveros multicolor, letreros y losetas. Las extensiones de terceros tienen reglas en [EXTENSIONES.md](EXTENSIONES.md).

Cada una parte con un diseño breve que aprueba el autor.

### 5. Comodidad de uso

- Revisar qué sigue de verdad «en revisión» en el README: gran parte se probó en navegador el 18 y 19 de diciembre y la marca quedó vieja.
- Subir a 85 lo que quedó bajo el mínimo en usabilidad el 27-nov: Patrón (83), Instrucciones de armado (81), y los cortes a mano y por las partes de la figura (72).
- Guías pendientes de lo que entró en diciembre, entre ellas avisos y ayuda, y las rutas equivalentes de Clásico y Foco.
- Evaluar si vale la pena llevar el cobre y el grafito del logo a la interfaz. Lo pidió el autor.

Estos trabajos son del carril de interfaz, que se abre cuando el autor lo indique.

### 6. Lo grande

| Grupo | Qué incluye | Lotes |
|---|---|---|
| Dividir mejor | Uniones vinculadas, enchufe para tubos, piezas en diagonal, separar primero por color, guía de uniones editable | 6 a 10 |
| Encajes | Clips, tornillos, insertos, biblioteca de conectores | 4 a 6 |
| Armado y aprendizaje | Imagen por paso, numerar las caras de unión, tutorial | 3 a 5 |
| Color | Mejoras de Pintura; 3MF verificado en los demás laminadores | 3 a 4 |
| Placas y escena | Importar con más formas de distribuir, árbol con filtros y copias | 3 a 4 |
| Edición | Estirar desde las caras, copias vinculadas, recargar desde el archivo, perforaciones, mapa de defectos | 7 a 11 |
| Recetas | Guardar una secuencia de pasos y repetirla | 3 a 4 |
| IA y conexiones | Chat que pide aprobación, permisos por operación en el MCP, API local | 6 a 9 |
| Escritorio configurable | Paneles guardados, pestañas, atajos editables, línea de comandos. Candidato para Codex | 6 a 9 |
| Historial editable | Cambiar un paso anterior sin rehacer todo. Pide diseño propio | 6 a 10 |
| Distribución | Instaladores firmados, actualizaciones, Linux y macOS | 3 a 4 |

Aparte queda **pulir lo que existe**, estimado en 8 a 12 lotes el 16-dic. Las correcciones de diciembre ya resolvieron una parte que no se ha vuelto a medir. Lo que más se nota: vistas previas de ahuecado, molde, litofanía, cortador y texto 3D; importar GLB; pincel lento en mallas grandes.

## Mantención y deuda

- **Tres propuestas de Dependabot:** 33 (20 dependencias de la web) y 36 (9 del servidor MCP), las dos en rojo, y 35 (9 de la app de escritorio), en verde y sin revisar.
- **Motor geométrico:** la 33 y la 36 traen una versión nueva de `manifold-3d` que quita funciones que usamos (`compose`, `ofPolygons`, `smoothOut`). Actualizarlo pide un lote propio, con las pruebas de geometría; las demás dependencias pueden ir aparte.
- **Visor:** con qué recursos se queda después de importar (Foco 40 de Codex), y el manipulador y la sombra de contacto que Codex propuso mejorar.
- **Pruebas que fallan o dependen de la carga del equipo:** `qa23-arrastrar-asistentes`, `qa22-ajustes`, `qa25h-repartir:173` y las anotadas en el anexo.
- **Servidor MCP:** pasar las operaciones pesadas a un hilo aparte.
- **Rutas fijas** de la carpeta del autor en `e2e/`, y mover la carpeta del proyecto al nombre nuevo. Lo segundo, con el autor presente y sin nada corriendo.
- **Documentos:** mover al histórico los cerrados que se acordaron en `CLAUDE-016`.

## Espera al autor

1. Por cuál parte se empieza.
2. Abrir `llaveros-dos-placas.3mf` en Elegoo Slicer y decir si se ven dos placas, con 35 y 25 piezas.
3. Imprimir una pieza exportada, cuando pueda.
4. Su sí para poner el nombre nuevo en las instrucciones de los agentes (`.claude/agents` y `.claude/skills`).
5. Si ya se pueden borrar la rama `fix/lote-7b-hueco`, su copia y sus carpetas de prueba.

## Cómo se trabaja

- **Un lote a la vez.** No se abre otro con uno a medio cerrar.
- **Diseño antes de programar** en todo lo nuevo, con criterios numerados y el sí del autor.
- **Para unir a `main`:** 85 o más de los evaluadores de código y de funcionamiento, sin bloqueos y con todas las pruebas en verde.
- **Codex** sigue con Foco y avisa por `docs/mensajes/`. Lo compartido se reparte antes de tocarlo.
- **Cuota:** un lote ocupa unos 6 puntos del límite semanal. Queda espacio para unos tres hasta el 6 de enero a las 22:00.
- **Versiones:** las correcciones se publican al cerrarlas. Una función nueva se le pregunta al autor.

Las reglas completas están en [CLAUDE.md](../CLAUDE.md).

## Recomendaciones del orquestador

1. Partir por la 0.7.1: es corta y limpia lo que dejó diciembre.
2. Seguir con las cajas a medida, porque dan algo nuevo que imprimir con poco riesgo.
3. No abrir ningún grupo grande hasta que el autor elija uno. Si hay que proponer, **Dividir mejor**, porque es el caso que da sentido al producto.
4. Medir de nuevo «pulir lo que existe» antes de planificarlo: la cifra es anterior a las correcciones.
5. Probar más en la impresora real. Casi todo está comprobado por programa y muy poco impreso.
