# Anexo: lo que sigue después del 24 de diciembre

Escrito el 16-dic-2026. Es el punto de partida del chat nuevo que el autor quiere abrir después del cierre. Lo de antes del 24 está en [PLAN_CIERRE_24_DIC.md](PLAN_CIERRE_24_DIC.md); el estado de cada función, en [TABLERO.md](TABLERO.md).

**Tamaño total:** 58 a 88 lotes, unas 4 a 6 semanas usando la cuota completa, a razón de unos 6 puntos por lote. Son cifras gruesas: casi nada de esto tiene diseño. El orden es una propuesta del orquestador; el autor no lo ha decidido.

**25-dic-2026: el autor pidió cerrar primero todas las correcciones, antes de las mejoras y de lo nuevo. La cola está en [PLAN_CORRECCIONES.md](PLAN_CORRECCIONES.md).**

## Grupos, en el orden propuesto

### 1. Pulir lo que existe (8 a 12 lotes)
- **Resuelto el 18-dic en las correcciones del motor del lote 7** (código 87, funcional 90; ya no es candidato): con `objectIds` y `binary: false` la app conectada da el mismo archivo que sin ella. Lo que anotaron los evaluadores y queda para después: el diálogo de roscas conserva su estado entre aperturas (la pareja marcada y la marca de «largo editado», así que un largo escrito deja de seguir al diámetro hasta recargar; ya en `main`); los dos errores nuevos del Command Bus (`objectIds` con `onlySelected` y `objectIds` sin bytes) dicen «se esperaba» con la explicación en inglés, como otros esquemas del bus; «nada que exportar» con ids pedidos usa el texto general «No hay objetos visibles en la escena para exportar» (uno más preciso pide textos nuevos en los 6 idiomas); el comando `export_stl` del bus con `binary: false` y bytes arma el texto en la app (el MCP ya no lo usa: pide el binario y transcribe en el servidor, así que un cliente propio del bus con modelos sobre unos 200 mil triángulos pasaría el tope del puente); `binary` se descarta en silencio en la descarga del navegador y se lee sin efecto en `export_3mf`; el recorrido `e2e/pareja-enrosca.spec.ts` busca textos en español y usa `as any`, y cubre solo M8 desde tuerca (M3, M64 y desde agujero están en pruebas de componente). Texto original del hallazgo: con la app conectada, `kura_export_3mf` y `kura_export_stl` ignoraban `objectIds` sin avisar: MCP lo manda en `liveParams` (`mcp-server/src/tools.ts`) pero `parseExport` (`src/core/bus/commandSchemas.ts`) no lo lee, y se exporta la escena completa (en 3MF, desde el lote 1, con ocultos, negativos y `kura_scene.json`), aunque la descripción de las dos herramientas promete exportar los objetos indicados. Sin la app, `objectIds` sí se respeta. Ya pasaba en `main` antes del lote 1.
- 3MF, lo que dejó el lote 1 del 17-dic (evaluadores; lo demás lo corrigió el lote 5 del 26-dic): el 3MF pesa 27,6 MB contra 1,1 MB del original porque cada malla va repetida (evidencia en «Lote 5, lo que quedó fuera»); los extrusores salen renumerados respecto del original y los nombres repetidos llevan « (n)»; no se abrió en un laminador real. Del código: `piecesAsObjects` va de cuatro formas distintas con su valor por defecto repetido (y vive en `ThreeMfSlicerOptions`); la vista previa del diálogo (`pieceExportPreview.ts`) repite el árbol de decisión de `exportModel`; el `useMemo` de la casilla no lista todas sus dependencias.
- Recorrido `qa23-arrastrar-asistentes`: en cada corrida falla una prueba distinta con «Cannot read properties of undefined (reading 'getState')», porque `aPixel` (`e2e/qa12-helpers.ts`) lee `window.__r3f` antes de que el lienzo lo registre; medido el 18-dic también en `main` `9e8ab3a2` (23 de 24). Falta esperar a que exista antes de leerlo.
- Prueba `qa25j-placas` «3MF real de laminador con placas»: deshacer «Convertir en placas» con `llaveros.3mf` tarda unos 7,2 s en `main` y en la rama y la prueba espera 10 s; con el equipo cargado falla. Ver por qué deshacer tarda tanto o darle margen.
- Dividir por las partes de la figura y por zonas: avance propio durante el análisis; avisar de una parte al revés; uniones de las piezas que la reparación cierra.
- El botón Dividir con el busto Anubis en una cama de 50 mm está bien apagado, no trabado (revisado en el lote N, 23-dic, en Node y en el código; no visto en navegador): con la malla abierta el plan falla en 1 s y lo dice; reparado, hacen falta unas 200 piezas y el tope es 64, también con motivo. Con tope automático el plan sale en 9,3 s. Por ver: si el motivo se entiende y si conviene ofrecer «Reparar malla» ahí, como en el Corte.
- Simplificar, lo que hallaron los evaluadores del lote 8 (28-dic) y ya pasa en `main`: (1) la tolerancia mínima propuesta puede no servir, porque al pedirla el resultado queda bloqueado por destructivo (7 de 14 piezas al azar); (2) la versión segura hallada por cantidad no siempre se reproduce al pedir su tolerancia (90 contra 92 triángulos); (3) con escala no uniforme se informa de más, porque se multiplica por la mayor escala (escala 4, 1, 1: 32,66 mm contra 13,33); (4) un bloque de 120 × 120 × 40 con un agujero triangular tapado por una membrana de 0,0005 mm no termina «Por cantidad» al 90 % aplicado igual (cortado a los 125 s). Medido por los evaluadores; no lo repitió la sesión.
- Simplificar, lo que hallaron los evaluadores del 29-dic y el lote no tocó: (1) pueden desaparecer cuerpos sin aviso (una esfera con 24 esferitas sueltas, al 15 % aplicado igual, pasa de 25 a 13 cuerpos y solo avisa desviación alta; `main` hace lo mismo); (2) el panel redondea la desviación al más cercano y puede mostrar 0,13 mm cuando son 0,133; (3) **código:** `collectFar` y el reintento caben en un módulo propio y `lockingFaces` podría ser un parámetro en vez de un estado; `sampledDeviation` ya solo la usa una prueba de rendimiento; las pruebas cambian `SURFACE_COVER` con `Object.assign`; que la malla y su BVH comparten índices solo lo dice un comentario (`SurfaceCover.reversed`); la batería (`simplifyBattery/compare.ts`) no tiene comando en `package.json`; una medida no se puede cancelar a la mitad; (4) el motivo de la versión segura dice «Se cerraban agujeros pasantes (9 → 8)» aunque la segura también quede en 8: lo que decide es la desviación al cerrarlos, y no lo dice (no se verificó si `main` hace lo mismo).
- Simplificar, mejora posible: si el reintento fijara siempre también las caras que se alejan (hoy, solo si la primera búsqueda no halla nada), algunas piezas quedarían con muchos menos triángulos (una al azar a 0,5 mm, 2.316 → 704). Cambia resultados que hoy cumplen: necesita el sí del autor.
- Recorrido `qa-simplificar-usabilidad:203` (el foco en «Reparar malla» al abrir el panel): falla a veces en corridas largas, también en `main` (28-dic); sola pasa.
- Otros pendientes del lote G (evaluadores, 19-dic): dos partes con un solo punto en común sobre 100 000 triángulos siguen con la suma en la app; partes curvas o muy teseladas intercaladas salen «podrían cruzarse»; unificar el recorrido de volumen y caja por parte con `meshBodies.ts`.
- Volumen real, lo que dejó el lote 5 del 17-dic (evaluadores y sesión): con 2,4 millones de triángulos cruzados, el Worker tarda 93 s (35 s con dos esferas de 1 M) y, mientras, una operación del usuario sobre la misma pieza espera; cancelar del todo el cálculo cuando hay otra tarea o bajar el tope para el inspector. Separar repite la unión que el inspector ya tiene. Los avisos de MCP van en el sobre con la app y en `result.warnings` sin ella. El aviso de importación dice «2 cuerpos separados» de dos cubos que se cruzan. Fijar por escrito que sobre el tope las cajas que solo comparten una cara no cuentan como «se tocan». La unión de Dividir (`unite` en `splitShellUnion.ts`) se traga también un error fatal del WASM. El factor |sx·sy·sz| está repetido en tres lugares, y el filtro previo repite el recorrido de `countMeshBodies`.
- Notas por placa, lo que dejó el lote del 17-dic (evaluadores y desarrollador): editar la nota por MCP (hoy `kura_list_plates` solo la lee) y, sin la app, abrir un `.kura` o importar un 3MF con notas, porque el modo sin interfaz no tiene cómo recibirlas y `description` nunca aparece ahí; una sola función que limpie la nota para el `.kura`, el 3MF y la edición (el recorte ya es el mismo y por caracteres completos desde el lote 7 del 27-dic), y que una nota vacía en un `.kura` no obligue a escribir la versión 8; el cuadro de la nota toma la placa al abrirse y, si otra vía la renombra con el cuadro abierto, Guardar pisa ese cambio sin avisar; la marca de «Editar placa» vive solo en memoria, así que al reabrir el `.kura` ese paso se llama «Crear placa»; un recorrido de Deshacer después de reabrir el `.kura`; el contador «n / 500» sin anuncio para lectores de pantalla y el estado de tres valores del cuadro en `PlateStrip.tsx` sin comentario (carril de interfaz). El Kurra anterior (instalador del 10-dic) abre un `.kura` con notas como «dañado»: se sabía desde el diseño.
- Otros pendientes del lote E (evaluadores, 19-dic): en Comprobar encaje, con las piezas tocándose la dirección aconsejada puede ser arbitraria, y «sepáralas» se queda corto con paredes inclinadas (deja 0,165 a 0,235 de 0,25 mm); un par «Justo» muy denso tarda 15 a 34 s; hacer obligatoria la pose de impresión en `hollowObject` (`meshOperations.ts`), una sola fuente para el radio por defecto (hay literales en `HollowPanel.tsx` y `RightInspector.tsx`) y para la tolerancia del borde de la cama (`printabilityTarget.ts`, `printability.ts`); que la receta use `layoutPoseOf`; extraer el bloque de drenaje de `hollowMeshDetailed`; pruebas de la posición en un piso en L, de la cama a medida del proyecto y de la paridad con figuras curvas.
- Reparar: progreso fiable en mallas de 2 millones de triángulos; miles de partes una dentro de otra; grietas apenas más anchas que la tolerancia.
- Reparar, lo que dejó el remate del 17-dic (evaluadores y desarrollador): `unfilledHoles` y el aviso `REPAIR_HOLES_LEFT` listan bucles de partes que después se quitan (cambiarlo puede cambiar la malla, porque decide si corre la soldadura gruesa); una tapa vecina a un triángulo original que se quitó se cuenta como el mismo agujero. Código: hacer obligatorio `RepairWork.hole` o validar su largo y marcar cada triángulo con su id donde se agrega; una prueba de integración de la unión de tapas (`borderHoles`); una prueba que fije la malla de salida contra mallas guardadas; corregir los comentarios de `holeLedger.ts` (dice «tras fundir» y guarda los vértices antes), documentar en `MeshRepairReport` que los conteos son de la malla final, quitar `cappedSizesMm` del retorno de `fillHoles`, cambiar la aserción `/1/` de `repairHonestReport` por el texto exacto y partir la línea larga de la cabecera de `repair/index.ts`.
- Roscas, lo que dejó el lote 4 del 17-dic: la pareja M3 sale «justa» con la holgura por defecto (0,075 mm de holgura mínima, sin choque); estado inicial de `ThreadModal.tsx` con valores a mano; una prueba que compare el diálogo con `kura_create_thread` sin largo; los presets ISO viven en la carpeta de interfaz y los importan pruebas del motor; `screwFitTools.ts` repite la lógica de la pareja.
- Prueba de Simplificar con modelos reales: usar las funciones del motor (`isUsefulSafeReduction`, `holes_lost`) en vez de copiarlas y exigir que tinker ofrezca versión segura.
- Un evaluador vio a Playwright tardar más de 5 minutos en cerrar el navegador tras 90 cambios seguidos en el diálogo de roscas; una sola vez, sin causa conocida.
- Pruebas intermitentes vistas el 17-dic: `checkDevHooks` en `npm run mcp:test` y una caída del worker de vitest (código 0xC0000005) en `projectionStlRoundTrip`; las dos pasan solas.
- Vistas previas que faltan: ahuecado, molde, litofanía, cortador y texto 3D.
- Pincel lento en mallas grandes; borrador local lento en escenas grandes.
- Importar GLB; deslizadores en las formas básicas; «Cama de Placa N» y «Ajustar a la impresora» como paneles.
- Indicador común para todo proceso de más de 3 segundos.
- Alojamientos rectangulares dibujados como círculos en la guía de armado.
- Pasar las funciones existentes al registro de módulos.
- Lo que dejó el lote H del 20-dic (teclado en Clásico):
  - Los campos numéricos de Proyectar texto no tienen nombre accesible.
  - Enter en un campo numérico confirma y además le quita el foco.
  - Medir y el corte de Cortar con teclado no tienen recorrido.
  - El tooltip de ayuda deja pasar el Escape mientras se cierra (120 ms), también cuando el control sigue con el foco.
  - Revisar si el asa del panel izquierdo tapa su separador como tapaba la derecha.

### 2. Dividir mejor (6 a 10 lotes)
- Uniones vinculadas: mover una mueve su pareja.
- Enchufe para tubos: una boca se ensancha y la otra se alarga.
- Piezas en diagonal sobre la cama para ganar largo.
- Separar primero por color y dividir solo lo que no cabe.
- Guía de uniones editable, pared mínima según la sección y vista sin camas.
- Pendientes del lote B de correcciones del QA de Clásico (uniones de piezas que absorbieron fragmentos, 19-dic): en una caja maciza de 90 × 40 × 40 mm girada 0,4 rad en X y 0,35 en Z, una unión que quedaba «para pegar» ahora lleva tarugo (no choca; falta una prueba que fije cuándo puede cambiar una unión que ya existía); la L de 20 mm y el marco con agujero de 30 mm quedan casi enteros para pegar con uniones de 10 a 18 mm de ancho (viene de antes). Lo demás se cerró en el lote 6 (27-dic); fundir fragmentos sigue pendiente, más abajo.

### 3. Encajes (4 a 6 lotes)
- Clips, tornillos, insertos y biblioteca de conectores.
- Preajustes para insertos y holgura de encajes a presión.

### 4. Armado y aprendizaje (3 a 5 lotes)
- Instrucciones de armado con una imagen por paso.
- Numerar las caras de unión de cada pieza.
- Tutorial interactivo y modelos de ejemplo.

### 5. Color (3 a 4 lotes)
- Pintura: cursor que muestra el área, borde duro o suave, relleno con tolerancia y profundidad.
- 3MF verificado en Bambu Studio, PrusaSlicer, Snapmaker Orca y Cura.

### 6. Placas y escena (3 a 4 lotes)
- Del lote A de correcciones del QA de Clásico (19-dic), lo que anotaron los evaluadores y no se hizo (lo demás lo corrigió el lote 7 del 27-dic): la copia en Armado se reconoce por compartir malla y pose, sin una marca explícita; «Distribuir» con una bloqueada ubica cada pieza en el hueco libre más cercano al centro, sin empaquetar compacto; el aviso de cama sin espacio está escrito dos veces en `selectionSlice.ts` (unificar después de unir Foco); ninguna herramienta MCP escribe la nota de una placa; duplicar en Armado, pasar a Imprimir y deshacer devuelve también la vista a Armado; falta probar cancelar una importación por tandas a la mitad con placas.
- Asistente de importación con 11 modos de distribución (hoy hay 4).
- Árbol de escena con instancias, filtros y búsqueda.

### 7. Edición (7 a 11 lotes)
- Estirar una pieza desde sus caras y desde las esquinas de la caja.
- Copias vinculadas que cambian juntas.
- Recargar un objeto cuando su archivo cambia en disco.
- Perforaciones sobre una superficie; tubos y refuerzos.
- Mapa de defectos de la malla; medición con tolerancias.

### 8. Recetas (3 a 4 lotes)
- Guardar una secuencia de pasos con parámetros y repetirla en otra pieza o en un lote.
- Compartimento con tapa y gancho de encaje.

### 9. IA y conexiones (6 a 9 lotes)
- Chat que muestra el cambio y pide aprobación antes de aplicarlo; adjuntar imágenes de referencia.
- Contrato único de operaciones para interfaz, comandos, MCP y API.
- MCP con permisos por operación; API local; capturas sin abrir la ventana.

### 10. Escritorio configurable (6 a 9 lotes; candidato para Codex)
- Paneles guardados, pestañas de proyecto, atajos editables, línea de comandos y perfiles básico y pro.

### 11. Historial editable (6 a 10 lotes)
- Cambiar un paso anterior sin rehacer todo. Es un cambio de arquitectura: pide diseño propio.

### 12. Distribución (3 a 4 lotes)
- Instaladores firmados con actualizaciones. Los certificados y las cuentas los gestiona el autor.
- **Instaladores de Linux y macOS publicados: pospuesto para 2027 por el autor (24-dic).** Linux ya compila en GitHub (`.deb`, `.rpm`, `.AppImage`, sin probar); macOS no se ha podido compilar todavía (GitHub no asignó máquina el 24-dic). Antes de publicarlos, alguien tiene que abrirlos.
- Idiomas de derecha a izquierda; estimación de material por pieza.

## Extensiones

Van aparte del programa base, como lógica propia. El autor pidió el 16-dic que las bisagras vayan aquí.

- **Primero:** colocación interactiva, para que una extensión pueda pedir un punto o una cara del modelo. Las demás la necesitan.
- **Bisagras:** unir dos piezas con una bisagra imprimible.
- Tapas para una pieza existente; botones e interruptores de tecla mecánica; cajas y carcasas.
- Engranajes, Gridfinity, panel perforado, portapilas y soportes.
- Llaveros multicolor, letreros y losetas de patrón.
- **Texturizar una superficie por zonas (idea del autor, 23-dic):** marcar una cara o una región de la pieza (una cara plana completa, o una zona curva que crece hasta la arista viva) y darle relieve con un patrón: ladrillo, madera, panal, rombos, puntos o una imagen en grises. Cada zona con su patrón, su escala y su profundidad. Se apoya en lo que ya existe (Pintura 3D para marcar, Refinar para subdividir, Textura rugosa, Proyectar y Litofanía). Falta: elegir la región sola por ángulo, desplazar la superficie según el patrón sin abrir la malla en el borde, y repartir el patrón en curvas sin estirarlo. Cuidar la cuenta de triángulos. Estimado: 4 a 6 lotes, con diseño aprobado antes.
- **Cajas a medida (idea del autor, 23-dic; amplía «cajas y carcasas» y la receta «caja con tapa» de Asistentes):** dar el tamaño y obtener caja y tapa con holgura elegible, tipo de tapa (a presión, deslizante), divisiones interiores y paredes caladas con un patrón (ranuras, cuadrados, panal). Estimado: 2 a 3 lotes. Comparte la biblioteca de patrones con la textura por zonas.
- Extensiones de terceros con permisos acotados. Reglas en [EXTENSIONES.md](EXTENSIONES.md).

## Cambio de nombre del producto

Pedido del autor del 25-dic-2026: el nombre «Kurra Studio» y `kurra3d` ya se usan en proyectos parecidos y hay que cambiarlo. Candidato sin decidir: «Grogon». Va después de la cola de correcciones, como lote propio. El autor confirmó el 25-dic (23:50) que todavía no: va después de las correcciones, junto con las extensiones. Lo que falta decidir (el nombre, hasta dónde llega el cambio y cuándo) y la revisión de disponibilidad de «Grogon» están en la fila «Cambio de nombre del producto» de [DECISIONES.md](DECISIONES.md).

## Deseables, sin fecha

Decisión del autor del 16-dic-2026: no se implementan en el corto plazo.

- **Imagen a modelo 3D:** ya hay muchos sistemas que lo hacen.
- **Dictado por voz:** no es urgente.
- **Resuelto (29-dic, `a77aed07`).** Visor: dibujo continuo en reposo (diagnóstico de Codex, `CODEX-010`, 27-dic): en SwiftShader, con 95 piezas, el clic por coordenadas y la comprobación del menú pasan de 3,30 s a 16 ms al suspender el dibujo continuo cuando nada cambia. Detalle en `docs/FOCO_23.md` de la rama `codex/foco-23-perfil-recientes` (`f3237818`). Falta comprobarlo con GPU física antes de tocar el visor, que es compartido.

## Ideas sin evaluar

Modelos con cientos de colores, esculpido, STEP, restricciones paramétricas, comparar variantes y uso para videojuegos. El detalle sigue en la sección «Idea» del tablero.

## Deuda técnica

- **Avance y cancelar (lote J, 21-dic), lo que quedó fuera:**
  - La regla de «el avance no retrocede» y la lectura de fases están repetidas entre el store (`progressPatchForPhase` en `src/store/progressPhase.ts`) y el componente (`OperationProgressBar.tsx`, `progressPhaseLabels.ts`). Una sola función.

- `src/store/__tests__/moveToPlateLlaveros.store.test.ts` lee el modelo con una ruta absoluta del equipo del autor; `importLlaverosPlates.store.test.ts` ya usa `KURA_MODELS_DIR` o la ruta relativa, y sirve de ejemplo. Con `node_modules` enlazado desde un worktree, Vite de desarrollo no sirve `manifold.wasm` (queda fuera de `server.fs.allow`); los agentes usan una configuración temporal.
- Cinco recorridos antiguos en rojo desde el 27-nov y rutas absolutas en `e2e/`.
- Servidor MCP: operaciones pesadas en un hilo aparte.
- Dos PR de Dependabot abiertos (23 y 28), que esperan al autor.
- Cajas de mallas (lote 3, 17-dic): juntar en `src/core/scene/meshBox.ts` la unión de cajas de varias piezas que sigue copiada en `sceneFootprint`, `unitRescale`, `centerOnBed` y `patterns`; pasar `computeTransformedMinY` (`sceneObjects.ts`) a la caja guardada; guardar unos pocos giros por malla para piezas que comparten malla; sacar de la renderización la escritura de la lista de la paleta; usar la topología como clave de la cuenta de cuerpos (hoy pintar crea otro objeto y la cuenta se repite al abrir la paleta); una prueba de rendimiento que sostenga la ganancia.
- Pausa al importar (lote 3): lo que queda en la tarea larga con 900 000 triángulos es el redimensionado del lienzo del visor (unos 100 ms), el render de React, `topbarFit.ts` y el primer cuadro; el diseño lo dejó fuera.
- Recorridos: `qa22-ajustes` con `llaveros.3mf` vive al borde de su tope de 180 s en `main` y en las ramas; `e2e/import-export.spec.ts` se salta porque faltan sus archivos de prueba y su generador (`.eval-tmp/qa-interfaz/`); `playwright.config.ts` usa por defecto el puerto 5290, que hoy usa Codex. `qa25h-repartir:173` («Cara plana abajo» con una pieza real) falla en `main` y en las ramas: el botón «Cancelar cálculo» se separa del DOM una y otra vez y el clic no llega (visto el 17-dic, lote 3).
- Segmentación (lote I, 20-dic), pendientes que dejaron los evaluadores:
  - Una isla cerrada que la detección parte en varias regiones (base y torre vaciadas, vaciado con drenaje) se mide por área y la pared de la cavidad cuenta como parte; repartir el volumen de la isla entre sus regiones daría la cifra real. Un modelo cerrado con todas las normales invertidas cae a área en vez de usar el volumen absoluto.
  - La prueba de paridad del rayo (`regionShare.ts`) cuenta los bordes como cerrados y usa tolerancias absolutas; falta una prueba donde el rayo decida (cavidad dentro de la caja de un cuerpo en L o anillo que no la encierra) y otra de huecos anidados, más las vueltas a área de peso ≤ 0 y área 0, y una prueba del camino de `detect_structures` en el bus con `percentBasis`.
  - `minRegionPercent` (detectar y `kura_detect_structures`) sigue contado en triángulos mientras el porcentaje visible va por volumen o área: qué regiones salen puede cambiar al subdividir. Unificar o aclararlo.
  - El panel muestra el porcentaje sin decir si es por volumen o por área (`percentBasis`): carril de interfaz.
  - Detectar tarda unos 30 % más en mallas grandes (262 mil triángulos: 2,35 s contra 1,76 s); una sola pasada de aristas lo bajaría.
  - `mcp-server/src/types.ts` repite `DetectedStructureRegion` de `src/types/kura.ts` (ya era así).

## Cómo partir el chat nuevo

1. Cerrar antes el plan del 24 y pasar a este anexo lo que haya quedado pendiente.
2. Abrir el chat con este texto:

> Eres el orquestador de Kurra Studio en `G:\proyectos\kura3d`. Lee `CLAUDE.md`, `docs/TRASPASO.md` y `docs/ANEXO_DESPUES_DEL_24.md`. No programes nada todavía: propón qué grupo va primero, con su costo, y espera mi respuesta.

### Lote M, lo que pidieron los evaluadores (unido por excepción el 22-dic)

Código 80 y funcional 72 (ver `EVALUACIONES.md`). Lo que falta para llegar a 85, según los evaluadores (el «Deshacer» atado a su paso, la selección al saltar en el historial, Recalcular y Suavizar los corrigió el lote 11 el 28-dic): la paleta reconoce acciones por id y no por rótulo; motivos de apagado accesibles (no solo `title`) en Unidad y Ajustar a la impresora; resumen de avisos que corte en «。» y «।». Sin probar en navegador tras la ronda 2: la pila de dos avisos, el despeje con el panel de Vista de corte, asistentes y División con la barra de booleanas, Pintar a 1024 px, Suavizar, paletas Pastel y Vivos. Guías de `docs/guia/` con nombres viejos (lote 8): las que nombran «Importar 3D», «Aplicar ahuecado», «Validar imprimibilidad», «Proyectar sobre Modelo», «Generar Molde 3D», «Módulos (sumar o restar)» u «Ojo de cerradura».

### Lote J, lo que pidieron los evaluadores (unido por excepción el 22-dic)

Código 82 y funcional 74 (ver `EVALUACIONES.md`). Se suma a la regla de «no retrocede» repetida, que está en «Deuda técnica». Lo del Corte, las exportaciones del bus, los análisis y «armar la escena» lo corrigió el lote 10 (28-dic).

- **Reloj atrasado más de 1 s:** 1 530 ms al abrir un proyecto de 5,6 millones de triángulos (el «Paso 2 de 2» de Abrir no llega a verse).
- **Comprobar encaje** no muestra porcentaje aunque cuenta pasos, y al cerrar el foco vuelve a «Volver».
- **Exportar:** el Esc de captura de `ExportDialog.tsx` queda activo toda la exportación y se salta la cadena de Esc; el diálogo se cierra antes de exportar y, si falla, se pierden los valores; estado de módulo en `ExportDialog` y `cancelPrompt`.
- **Abrir:** `captureProjectAsync` sin `signal`; `previous` obsoleto en `runEngine`.
- **Pruebas:** `test.skip` por tiempo y `waitForTimeout` en `e2e/qa29-avance-cancelar.spec.ts`. El tramo de escritura con Cancelar apagado no se pudo ver en la web, y lo nativo (cerrar con cambios, descartar borrador) falta probarlo en el ejecutable de Windows.

### Unión de los lotes J y M, lo que quedó anotado (22-dic)

- **Foco a 1280×720:** con dos avisos a la vista, la pila roza unos 12 px el primer botón de la barra flotante. El arreglo de Clásico (`useToastBarRoom`) no se aplica en Foco, que tiene su propio pie; lo ve quien lleva Foco.
- **Avisos de varias líneas:** cuando no caben entre la barra flotante y el Consejo, la pila sube sobre la barra y tapa parte del objeto hasta que se cierran.
- **Detalle tras un clic:** los pasos de Deshacer que se conservan al guardar un proyecto grande y los nombres de los archivos que no se pudieron importar ya no se leen en el aviso, sino en «Ver detalle» o en Mensajes.
- **Recorridos que ya fallaban, vistos al verificar la unión de J y M (22-dic):** (1) `dividir-zonas:27` y `detallar:26` buscan el botón de tema en la barra superior y a 1024 px está dentro de «Más» desde el 18-dic; cambiando el tema por otro camino las dos pasan completas, así que basta abrir «Más» en la prueba; (2) `qa23-arrastrar-asistentes:74`, vistas frontal y casi rasante, fija la cámara mientras sigue la transición de 380 ms al crear el cubo (falla 2 o 3 de 5): esperar el fin de la transición y comprobar que la cámara quedó donde se pidió; (3) `qa23-arrastrar-asistentes:417`: arrastrar el modelo pesado `Spiral+Phoenix` cuesta 7,2 a 7,7 s contra 1,2 a 1,4 s de orbitar, sobre el límite de la prueba, igual antes y después de la unión: es un tema de rendimiento del arrastre por revisar; (4) `import-export` se omite sola: faltan sus archivos de prueba y `.eval-tmp/qa-interfaz/gen.mjs`; (5) `qa25d-suavizar-orientar:171` (la pestaña se cayó una vez con la ocarina real) y `dividir-zonas:185` son intermitentes.
- **Dos botones con el mismo nombre accesible:** en el inspector, el icono de Operaciones y el botón del panel se llaman «Revisar si se puede imprimir» (`ObjectOperations.tsx` y `PrintCheckPanel.tsx`); un lector de pantalla no los distingue. Viene del nombre único del lote M.

### Lote K, lo que quedó anotado (23-dic)

Código 86 y funcional 93 en la tercera ronda (ver `EVALUACIONES.md`).

- **Lo que pidió `eval-codigo` (86):** que `useModalFocus` devuelva el foco también cuando el diálogo se desmonta abierto, y quitar los parches de `PlateStrip`; borrar `FocusLadder.selector`, que solo usa una prueba; corregir el comentario invertido de `watchUserMoved` (`modalFocus.ts:67`); un solo ayudante para volver tras un cálculo (Orientar, Suavizar y la guarda); compartir `actionLive` entre `ToastStack` y `ToastItem`; sacar la confirmación de `PrecisionNumberInput` a un hook; medir la guarda al orbitar; pruebas del desmontaje, de la guarda con un diálogo abierto y del plazo de 2 s.
- **Lo que pidió `eval-funcional` (93):** el anillo del cuerpo de Atajos se corta a los lados; recortes de 3 a 5 px en Acerca de y Ajustes; probar Detalles de la placa, Cama y el foco tras aplicar en Corte y Dividir.
- **Caída de la pestaña (Chromium):** fallo interno al empezar o terminar un hilo, de vez en cuando y con la memoria normal; falta comprobarlo en `main` y en otro equipo.
- **`qa29-avance-cancelar`:** con el equipo libre, Reparar, Corte por plano y Suavizar terminan antes de que la prueba lea el cuadro (igual en `main`); conviene un modelo más pesado o leer el cuadro de una sola vez.
- **Suavizar › Aplicar:** el foco pasó una vez unos 300 ms por la página antes de volver al botón (ronda 2); no se vio en la tercera.

Lo demás:

- **Anillo:** `focusRing.css` le gana por orden de carga al desplazamiento propio de la barra flotante y de Orientar; convendría una variable (`--focus-offset`) y bajar su especificidad. Faltan pasar a `focusWithRing` los `.focus()` de `PlateStrip`, `SimplifySection`, `RowContextMenuHost`, `SceneSearch` y `focusById`, con una prueba que vigile los nuevos.
- **Bucles de espera del foco:** además de `focusRetry` quedan cuatro, con plazos distintos (`ToastActionButton`, `usePanelFocus`, `floatingBarFocus`, `focusSceneTreeAfterCreate`).
- **Dos diálogos apilados:** si quien abrió el de arriba quedó apagado, el primer destino del foco puede caer fuera del diálogo de abajo; la guarda lo rescata unos 80 ms después. Deducido del código, sin prueba.
- **Paleta desde un campo:** Ctrl+K no abre la paleta con el foco en un campo numérico (ya era así; ahora se nota más, porque Enter ya no suelta el campo).
- **«Otra unidad…» cancelado con Esc:** el evaluador no pudo reabrirlo desde el aviso, que ya se había ido; el enlace sigue en el inspector completo.
- **Orientar sin base plana:** Enter lleva a «Aplicar de todos modos» (ya era así).
- **Duplicar:** conserva el foco, así que un segundo Enter duplica otra vez (permitido).
- **Ayuda emergente:** con una abierta en otro control, el primer Esc solo la cierra.
- **Foco (de Codex):** al cerrar Proyecto con Esc puede quedar el inspector completo en vez del dock.
- **Recorrido `qa29-foco-dialogos`:** 670 líneas con esperas fijas de 500 a 700 ms; en «acciones sobre la pieza» algunas comprobaciones solo exigen que el foco no quede en la página.

### Lote L, lo que quedó fuera (unido el 23-dic)

Código 87 y funcional 92 (ver `EVALUACIONES.md`).

- **Resta:** `useHoleScopeLines` y `applyHolesLabel` se calculan varias veces por render (falta un selector con memoria); `applyHoles` repite una resta completa para saber si un negativo habría cortado; en modelos de más de 50 000 triángulos la frase es siempre condicional.
- **Aviso de parámetros:** `markConsumed()` corre antes de la pregunta (`PlaneCutModal.tsx`, `SplitForBedPanel.tsx`); una acción síncrona que pregunta devuelve `false` o `null` sin distinguirse de un fallo; `groupsSlice.ts` no captura un error de Combinar tras aceptar; `repeatParamsLoss` repite reglas de `replay`; la regla de reemplazos de `parametersLost.ts` es gruesa.
- **Pruebas:** una que falle si una acción con `paramsLoss.confirm` no está en `createGuardedSlices` (`unattendedView.ts`); `reinforceSplitGroup` y `repairObjectMeshes`; `qa15-generadores` (`:45` y `:65`) busca rótulos que ya no existen en `main`.
- **Colocación:** un molde que solo cabría con 5 mm queda fuera de la cama con aviso; encuadrar el molde junto con su original.
- **Código:** listas de nombres duplicadas (`holeScopeLabel.ts` y `parametricLossGuard.ts`); lectura del DOM por cuadro al orbitar (`OffscreenPiecesTracker.tsx`); los comandos de lectura arman la vista completa; `storeContext.ts` y `quickActionsSlice.ts` pasan de 500 líneas.
- **Visto de paso:** el cortador de un ícono redondeado sobre blanco opaco quedó con 4 aristas abiertas.
- **Lo que pidió `eval-funcional` en la nota 92:** en Silueta y Cortador, cortar el alfa cerca del 50 % (hoy 12 %: un texto fino sale 20 % más grueso que sobre blanco), tratar como fondo la transparencia interior aunque no toque el borde (un marco a sangre con centro transparente da «No se detectó ninguna figura») y dejar fuera las sombras difusas; ver la lista completa cuando la frase de la resta dice «y 2 más»; con una malla abierta, decir antes de restar que hay que repararla; ofrecer «Repartir en placas» al duplicar un grupo que no cabe.
- **Recorrido que falla:** `qa29-avance-cancelar`, «Importar» (2 de 10 corridas el 23-dic; la noche del 24, 5 de 5 con el código del lote R y 3 de 3 con el de `main`): con el globo de ayuda a la vista el primer Esc lo cierra y la importación termina antes del segundo. Conviene un modelo más pesado o quitar el puntero del botón.

### Lote N, lo que quedó fuera (unido el 23-dic)

Código 88 y funcional 90 (ver `EVALUACIONES.md`).

- **Valores recomendados:** en un anillo, en horizontal recomienda Ø1 × 2,5 mm, difícil de imprimir.
- **Código:** `suggestCutConnectors`, `checkCutConnectorFit` y `cutConnectorCenters` solo las usan las pruebas; el botón «Reparar malla» está escrito tres veces (Corte, Simplificar, Detallar); `qa29-corte-pesado` y `planeCutHeavy.perf` buscan los modelos en una ruta fija de este equipo y en otro se omiten.
- **Foco:** si la operación termina sola con la pregunta «¿Cancelar?» abierta, el foco no vuelve al control que la lanzó (no se pierde en la página). Visto con Ahuecar.
- **Visto de paso:** `qa-interfaz-2` se omite entero porque faltan sus archivos de muestra; «Proyecto sin selección: Esc vuelve al botón» de `qa29-foco-dialogos` falló una vez en Clásico y no se repitió.

### Lote O, lo que quedó fuera (unido el 23-dic)

Código 86 y funcional 88 (ver `EVALUACIONES.md`).

- **Para Codex:** dos menciones a «Ver detalles» en `src/components/foco/` (un comentario y el título de una prueba): el rótulo ahora es «Ver detalle».
- **`qa29-corte-pesado`, malla abierta:** exige el motivo a la vista en 3 000 ms y el busto tarda de 2,8 a 3,3 s. Medido seis veces con el código de `main` y seis con el del lote: 3 038 y 3 034 ms de media, con 4 y 3 sobre el límite. Es un umbral sin holgura; decidir si se sube o se acelera la primera conversión.

### Lote P, lo que quedó fuera (unido el 23-dic)

Código 88 y funcional 87 (ver `EVALUACIONES.md`).

- **«Aplicar 1 resta» cuando ningún negativo toca una pieza:** el botón se ve igual; la línea de al lado aclara que no restará nada.
- **Código:** hay tres formas de atar un fallo a su malla (`useOperationFailure`, Detallar y Simplificar) que se pueden unir en una.

### Lote T, lo que quedó fuera (24-dic)

Código 89 y funcional 87 (ver `EVALUACIONES.md`).

- **Girar varias piezas en X con un número:** con más de una elegida, el panel de Rotar solo ofrece Z; en X hay que usar el manipulador.
- **OBJ sin normales:** el de la app no lleva líneas `vn`; la orientación va en el orden de las caras, que es correcto. Ya era así.
- **Nombres:** los espacios vuelven como guion bajo al reimportar un OBJ, y el ZIP por pieza de un grupo repite el nombre (`Grupo_Grupo_-_Base.obj`). Ya era así.
- **Asistente de IA de la app:** sus herramientas no conocen el eje del OBJ.
- **Recorrido `qa24-iman` 10:** falla igual con el código de `049332eb` (2 de 2), como 02, 03, 04 y 08. Para el lote V.

### Lote U, lo que quedó fuera (24-dic)

- **Corte por plano, máximos en secciones muy detalladas:** se puede cortar apenas se sabe si los conectores caben (0,5 a 1,5 s), pero los tres máximos siguen calculándose y pueden tardar varios segundos más; mientras tanto no se muestran.
- **Menú del clic derecho en Linux y macOS:** ahí el sistema lo pide al apretar y no al soltar, así que arrastrar con el botón derecho todavía puede abrirlo. Va con los instaladores de esos sistemas (2027).
- **Suavizar un cono** se detiene por el tope de volumen (mueve un vértice y pierde 6 %); no es nuevo.
- **Módulo Detallar:** pregunta por los parámetros antes de calcular, también si el resultado no cambiara nada.
- **Elegir otra herramienta con el panel de Cortar abierto** (Mover, por ejemplo) no cierra el panel: ya era así.
- **Profundidad de los conectores:** la comprobación mira tres cortes a lo largo del conector, así que una cavidad más baja que ese paso puede no verse. No es nuevo.
- **Doble clic en un botón que abre un cuadro:** el tope es de 500 ms, el que trae Windows; no sigue la configuración del sistema.
- **Recorridos que fallan igual con el código de `main`** (para el lote V): `qa24-iman` 02, 03, 04 y 08 (el punto de la vista previa y el del hueco creado difieren 0,3 a 0,9 mm) y `qa27-herramientas:141` (la paleta sigue abierta tras Escape al recargar). Varios recorridos usan el ratón cuando la portada de carga todavía está encima: `ux6-vista-barra:82` ya la espera, y conviene hacerlo en la ayuda común (`abrir`).
- **Lo que pidió `eval-funcional` (nota 92):** con varias medidas del Corte pasadas a la vez, el motivo es genérico y no dice hasta cuánto bajar cada una; soltar un arrastre derecho fuera del visor (inspector o barra) puede abrir el menú del navegador; un doble clic todavía abre y cierra los cuadros chicos del pie (mensajes, unidad e impresora) y los menús; y «No hay vértices que suavizar… (8 fijos)» podría decirlo sin términos técnicos.

### Lote S, lo que quedó fuera (24-dic)

- **Campo numérico con el foco puesto, en el resto de la app:** solo las medidas del Corte por plano muestran el valor nuevo que llega (`followsValue` en `PrecisionNumberInput`). En los demás, salir del campo sin escribir confirma el valor viejo, como antes; no se cambió para no alterar otros usos.
- **Aviso sobre el visor:** su texto ya no se puede seleccionar con el ratón (el clic va al visor); se puede leer y copiar desde Mensajes.
- **Medida escrita en Corte al mover el plano o la pieza:** se vuelve a la recomendada sin decirlo (Ø3 pasa a Ø8). Es a propósito, porque en otro lugar puede no caber; se podría conservar si cabe, o avisar.
- **Mejoras que pidió `eval-funcional`:** botón «Desbloquear» en el aviso de pieza bloqueada; que Mensajes diga también qué hacer cuando Reparar no pudo; que la etiqueta de una medida no tape el texto del aviso; copiar una pieza espejada acumula marcas («Cubo 1 (espejo) (copia)»).
- **Agregado en cara con la pieza elegida oculta:** igual que antes, se crea en la única otra pieza que sirve, sin decirlo (`addonFaceHost`, `AddonFacePlacer.tsx`). El lote solo corrigió la bloqueada.
- **Medida escrita y recomendaciones:** las demás medidas se recomiendan sin contar la escrita, así que una mezcla puede no caber aunque otra profundidad sí cabría; el panel lo dice.
- **Código:** hay dos textos casi iguales para «Reparar no pudo cerrar la malla» (`repair.leftOpen` y `dialog.cut.check.repairFailed`); `PrecisionNumberInput.tsx` pasa de 680 líneas y combina varias banderas de edición; el aviso mide su posición en cada movimiento del ratón (`usePointerOver.ts`).

### Lote R, lo que quedó fuera (unido el 24-dic)

Código 85 y funcional 91 (ver `EVALUACIONES.md`). Lo primero es lo que más se nota.

- **Código:** el botón «Reparar malla» sigue escrito tres veces (Corte, Simplificar, Detallar).

### Foco 19 a 22, lo que quedó fuera (unido el 23-dic)

Código 86 y funcional 90 en la segunda ronda (ver `EVALUACIONES.md`). Todo es de Codex (`CLAUDE-015`).

- **Esc dentro de un grupo con la lista abierta con clic** (los dos evaluadores): sale del grupo antes de cerrar la lista; desde el contador, el segundo Esc ya no la cierra. `takesEscape` en `useFocoPanelKeys.ts` solo exceptúa el árbol.
- **Foco que se pierde:** al cerrar la lista con O estando en el árbol, y al abrir la ficha con el ratón desde la tarjeta (`useFocoWorkspace.ts`); el lápiz de renombrar devuelve el foco a la barra y no a la tarjeta (`FocoDock.tsx:83`).
- **Proyecto caducado, lectores que faltan:** `ContextPanel.tsx:135` y `FloatingActionBar.tsx:126` leen `projectPanelPin` sin `isProjectPinned`; en la vista de impresión, abrir Proyecto con una pieza en Clásico, deseleccionar y pulsar F8 muestra Proyecto en vez de Placas. Deducido del código.
- **F8 en campos numéricos:** el aviso de valor inválido usa otro criterio que el que admite la tecla (`isLayoutShortcutField` en `dispatchShortcut.ts`).
- **Recientes:** «1/2» se puede leer como número de versión y dos homónimos del mismo peso solo se distinguen por la hora; `preferenceFailed` es un booleano aparte del estado, y un fallo de consulta puede pisar un guardado o borrado en curso; sin prueba de componente para el foco al quitar filas. La demora de 23,6 s al abrir Recientes con `llaveros.3mf` (medida por Codex) sigue sin aislar.
- **Rótulos:** con la lista abierta, la pestaña «Ocultar la escena» tapa el borde derecho de **Escalar**; a 1024 px con lista e inspector abiertos la tarjeta de la cama pierde el nombre de la impresora (también en Clásico); el ajuste de la barra depende de siete cortes de ancho fijos en `foco.css`, y entre 1024 y 1110 px el texto baja a 11 px.
- **Cambio de disposición:** la explicación de la primera vez se posterga si hay otro aviso a la vista; el anuncio visible solo aparece con el foco o el puntero en el selector.
- **Clásico, visto de paso:** con el cursor en un campo numérico, Esc necesita dos pulsaciones para cerrar Mover.
- **Sin correr sobre la unión:** el resto de los 98 recorridos que usan `e2e/ux-escena-helpers.ts`, que ahora pliega el aviso de recuperación en vez de descartar el borrador.

### Lote 8, defectos vistos al documentar (23-dic)

El lote 8 no cambia el comportamiento de la app. El lote O (23-dic) corrigió la vista de corte tras Ahuecar, los avisos al restar y el resumen de Patrón; queda esto:

- **Modelos recientes:** solo guarda lo importado estando en Foco (`ioSlice.ts`); lo importado en Clásico no aparece al cambiar. La guía lo dice; el autor decide si es lo que quiere.
- **Tecla O:** no hace nada con el foco en la casilla «Aplicar automáticamente» de Foco.
- **Foco:** la cama se ve cortada de golpe a los lados porque el lienzo no llega bajo los paneles flotantes. Para Codex, si no es a propósito.
- **Capturas:** `capturas-exportar-placas` se omite sin el 3MF de ejemplo (`KURA_SLICER_SAMPLE`), así que `exportar-04-laminador.png` no se regenera con el resto.

### Versión 0.6.0, lo que quedó anotado (23-dic)

- **`rustc` 1.96.0 se cae al compilar el instalador.** `STATUS_ACCESS_VIOLATION` al optimizar el crate `kura3d` en release, tres veces seguidas y también con un solo hilo; `cargo check` pasa. El mismo código compiló a las 10:55 con el número 0.5.0. Causa sin encontrar (puede depender del número de versión, que cambia los nombres internos, o del equipo). Se esquiva con `--config "profile.release.package.kura3d.codegen-units=1"`. Desde el lote O el valor está en `src-tauri/Cargo.toml` y no hace falta el parámetro. Falta probar con una versión más nueva de Rust y, si ya no se cae, quitarlo.
- **Instaladores 0.5.0** del 23-dic a las 10:55 siguen en `src-tauri/target/release/bundle/`, junto a los 0.6.0.

### Verificación final del 24-dic (lote Q)

Sobre `main` `1ba617e9`. Ningún bloqueo duro; corrieron los 237 archivos de recorridos (ver `EVALUACIONES.md`). Por gravedad:

- **Vista desde abajo (idea):** la cama opaca tapa la pieza y el visor se ve negro; con «Sin cama» (B) se ve, como dice la guía. Se podría aclarar la cama al mirar desde abajo.
- **Primera letra al renombrar: resuelto, no es del producto** (lote V, 25-dic). «ola» en vez de «hola» solo pasa en el servidor de desarrollo: ahí el campo se selecciona dos veces, con 1 a 10 ms de diferencia, y la segunda puede borrar la primera letra. En el build de producción se selecciona una sola vez y 10 de 10 dieron «hola». Calza con `React.StrictMode`, que repite los efectos solo en desarrollo. La prueba (`qa22-ajustes:212`) ahora espera 10 cuadros.
- **Arrastre de un modelo pesado:** sigue lento, 6,0 y 7,8 s con `Spiral+Phoenix` (`qa23-arrastrar-asistentes:417`), igual que lo ya anotado.
- **Rendimiento:** `meshRepairOpenModel`, `splitShellUnion` y `surfaceNormalDense` superan su tope de tiempo en `npm run test:perf` y no a solas, porque la suite corre varios archivos a la vez: conviene correrla de a un archivo. `splitShellUnion` y `simplifyMeshopt`, diagnosticadas en el lote V (más abajo).
- **Pruebas:** `qa23:74` y `qa24-iman` apuntan mientras la cámara todavía se mueve; `npm run test:e2e` corre también las capturas de `e2e/docs/`, porque el `testIgnore` del proyecto `chromium` reemplaza al general en `playwright.config.ts`.

### Lote 3b, lo que quedó fuera (26-dic)

Código 90 y funcional 87, unido en la tercera ronda (ver `EVALUACIONES.md`). Nada de esto es bloqueo.

- **`kura_mirror_object` puede reflejar otra pieza (lo más importante; ya estaba en `main`):** con `ids: [A]`, `axis: 'x'` y sin `plane`, la app refleja la pieza **seleccionada** y responde éxito. `ids` solo se lee en el espejo por plano. Sin la app responde `not-found ''`, que tampoco es el motivo. Con `objectId` y otro `ids`, `ids` se ignora. Arreglo: usar esas piezas o rechazar `ids` nombrándolo, y el mismo motivo en los dos modos cuando falta la pieza.
- **La misma pieza dos veces en la lista (`[A, A]`):** con la app responde `invalid-params`; sin ella es un éxito en `kura_convex_hull`, `kura_align_objects`, `kura_set_object_role`, `kura_check_fit` y `kura_fit_to_bed`. En `kura_validate_assembly` cambia el código.
- **Medidas que no hacen nada:** `bevel` del texto se acepta y ninguna función del motor lo lee (el parámetro ya existía); `depth` con `height` en un texto y `radius` con `outerRadius` en un tubo se tapan sin aviso; `kura_update_primitive_params` con `params: {}` responde éxito; `kura_hollow_object` ignora `drainHoleRadius` si no se pide `drainHole`.
- **Nombres por defecto que siguen distintos con la app y sin ella:** mitades del corte («·» y «—») y roscas («Thread M8×1.25» y «Threaded hole M8x1.25»).
- **`kura_combine_objects` con un sólido y un negativo** responde `failed`; debería ser `precondition`.
- **Recipiente con tapa y acople sin la app:** la primera pieza va al centro, encima de lo que haya; con la app busca un lugar libre.
- **Exportar con un negativo lejos de la pieza:** la app aconseja restarlo, y esa resta no tendría efecto.
- **Éxitos y motivos:** `separate_bodies` sobre un solo cuerpo responde éxito (sin la app, con una nota); `check_fit` y repartir en placas dan el error genérico si la escena cambió mientras corrían; un grupo con una sola pieza bloqueada dice que el bloqueado es el grupo; el bus directo ignora parámetros desconocidos (las herramientas MCP no).
- **Avisos del motor compartidos:** dos comandos a la vez pueden quitarse uno al otro un aviso como `THREAD_LOW_GRIP`.
- **`kura_transform_object`:** `dropToBed`, `centerOnBed` y `role` se rechazan; agregarlos necesita decisión. Enviar la misma posición suma un paso de deshacer vacío.
- **Contenido exportado:** se acepta un archivo con triángulos de más; del 3MF no se revisan los índices de color `p1`, `p2`, `p3` y `pindex`, un color que no es un color, una pieza repetida ni coordenadas absurdas (1e300), y del STL no se detecta un número cambiado por otro número.
- **Costo de revisar archivos grandes:** entre 3 y 4 s con un millón de triángulos, sin atender otras llamadas mientras tanto.
- **`.mtl` de un OBJ ajeno:** se leen completos todos los `.obj` de la carpeta en cada exportación; un `mtllib` con continuación `\`, solo CR, mayúsculas distintas o UTF-16 no se reconoce y su `.mtl` puede quedar reemplazado. Si falla el reemplazo del OBJ, el `.mtl` anterior se repone con una escritura que no es de una sola vez.
- **Rol negativo por comando** sobre una pieza creada en la app con otra seleccionada: puede moverla sin decirlo. Cortar un negativo devuelve mitades sólidas.
- **Diálogo Exportar:** avisa del negativo sin aplicar después de exportar, no antes. En hindi y chino el texto usa el singular aunque sean varios.
- **Orden del código:** dividir `headlessEngine.ts` y `tools.ts`; pasar a `src/core/bus` las reglas que el servidor toma de `src/store`; `reportNegatives` reconoce sus avisos comparando listas.
- **Sin probar:** laminador real, corte de energía, disco lleno, dos servidores MCP sobre la misma carpeta y el aviso con `reason: "unsure"` en una malla abierta importada.

### Lote 3 de correcciones, lo que quedó fuera (26-dic)

Código 90 y funcional 90 (ver `EVALUACIONES.md`). Nada de esto es bloqueo. Salvo donde se dice, ya pasaba antes del lote.

- **Comprobar encaje entre dos curvas depende de los segmentos:** dos cilindros o dos esferas iguales que se tocan salen «Bien» con 32 segmentos y «Justo» con 64. La guía lo dice; mejor que el motor dé lo mismo con cualquier cantidad. En los contactos curvos aconseja «agranda el hueco» aunque no haya hueco.
- **Reparar, una aleta pegada por una sola arista** se informa como «suelta o pegada a su reverso» (texto del lote).
- **Código, menores (del lote):** `mergeHoleWarnings` reconoce los avisos por sus campos y no por su código; `sameRotation` y `sameWatched` comparan lo mismo; y no hay una prueba fija de que la malla reparada sea idéntica a la de antes (se comprobó con mallas al azar).

### Lote 3d, lo que quedó fuera (26-dic)

Roscas. Código 87 y funcional 91, unido en la tercera ronda (ver `EVALUACIONES.md`). Nada de esto es bloqueo.

- **La última fracción de la vuelta no se prueba (lo más importante; por lectura, igual antes del lote):** `unscrewSteps` (`src/engine/screwFit.ts`) llega a 6/7 de vuelta y no a la vuelta completa. Perno M8×25 con cabeza, tuerca de 0,35 apoyada en ella (y = 6,25) y un collar de radio 6 unido al perno, entre 1,10 y 1,24 mm sobre la tuerca: responde `ok` y la tuerca no completa la vuelta. Con el collar a 1,0 mm lo detecta. Arreglo: medir también la posición `turns`, con su prueba.
- **Consejo que no sirve («Sube la holgura»):** una tuerca buena corrida 0,1 mm, a 0,1 mm de su altura en fase o inclinada 1° junto con el perno sale «Sin holgura suficiente»; lo que falta es ubicarla bien. Tampoco sirve en pasos de 0,25 mm o menos, donde con más ya no agarra. Arreglo: que el mensaje nombre la posición, o centrar la hembra antes de concluir.
- **Menos de una vuelta:** con `turns: 0.1`, una varilla con ranuras circulares, que no es rosca, sale `ok`; con una vuelta, choque.
- **Solo se mide lo que se pide desenroscar (una vuelta por defecto):** una tuerca atrapada entre dos topes más separados sale «Enrosca». La descripción de la herramienta lo dice; el mensaje no.
- **Algo del macho por dentro de la hembra:** `isPathClear` (`src/engine/screwPath.ts`) mira el espacio por fuera de la hembra. El tapón interior no redondo de una tapa que topara con nervios dentro del cuello se detecta solo en las posiciones que se prueban. Sin reproducir.
- **El eje no se puede indicar:** se prueban los centros de las dos cajas. Si no es ninguno, o están inclinadas, responde `unchecked` con `axis`.
- **Roscas izquierdas:** dos piezas espejadas, compatibles entre sí, salen como choque y el mensaje habla del eje y de la fase.
- **Descripción de `kura_create_screw_container` y `kura_create_pipe_coupling`:** dice que el estado es `ok`, `tight` o `interference`; ahora también puede ser `loose`. Lo aclara el texto de `MCP.md`; falta en la herramienta.
- **Recetas:** `screwContainerOp.ts` y `pipeCouplingOp.ts` no copian `reason`. No se alcanzó en unas 225 combinaciones.
- **M3×0,5 con todo por defecto sale «Sin holgura suficiente»** (0,078 mm; ya pasaba en `main`). Con 0,2 a 0,27 mm queda bien.
- **Pasos de 0,26 a 0,29 mm:** la holgura por defecto (0,15) casi no agarra. El encargo pedía no cambiar nada sobre 0,25; la guía dice que se baje a 0,1.
- **Roscas finas guardadas sin holgura escrita:** toman el valor por defecto nuevo aunque su malla se hizo con 0,15. Arreglo: guardar la holgura usada en `parametricOrigin`.
- **`kura_run_recipe` con `dryRun: true`** no trae `THREAD_LOW_GRIP` (no genera la pieza).
- **Costo:** cada comprobación arma los dos sólidos en cada etapa, y `solidSpans` (`src/engine/screwProfile.ts`) recorre todo el contorno por cada una de 36 direcciones. Un bloque de 509 mil triángulos tarda 40 s; un M8 normal, cerca de 1 s. No bloquea la interfaz.
- **Código, menores:** lo no medido se informa como 0 en vez de `null`; `kura_create_thread_pair` sin la app arma la pareja por su cuenta.

### Lote 3c, lo que quedó fuera (26-dic)

Restos del orificio de drenaje (ver `EVALUACIONES.md`). Nada de esto es bloqueo.

- **El radio se elige porque el orificio quepa más abajo, no por cuánto vacía (ya pasa en `main`, medido en tres piezas; lo más útil que sigue):** en un tallo con canal fino, el radio ofrecido puede llegar al fondo del canal y dejar lleno el sombrero, habiendo uno mayor que vacía casi todo. Dos hongos, 2/18,7/10/14,6 y 2,1/20,3/10,9/16,9 (tallo, alto, sombrero, alto), pared 1,8 y radio 4,5: ofrece 1 y no mejora; con 2 a 3 quedan 2 mm³ de 5.671. El aviso siguiente dice la verdad sobre lo que queda, pero no sugiere otro radio.
- **Con el orificio «más arriba» no se avisa lo que queda detrás de un paso angosto (misma línea en `main`, sin ejecutarlo ahí; lo más grave para quien imprime):** solo dice que no se vacía lo de abajo. Cuatro patas r2,6×8,5 en ±6, caja 20×20×16 desde z = 8, tallo r2,2 desde 23 y caja 30×30×26 desde 38; pared 2 y radio 3,5: quedan 14.904 de 18.040 mm³ y los 14.754 de la caja de arriba no se nombran. `poolsOf` en `hollowDrain.ts` salta los orificios `raised`; contar los charcos que quedan sobre el orificio.
- **Un hueco sin radio aunque haya uno (de este lote, reproducido por el evaluador de código):** `bestOffer` prueba un radio por objetivo; si ese vacía menos, no sigue bajando dentro del mismo objetivo, y no prueba lo que sirvió para el otro aviso. Pared 2, radio 4: un hueco sale sin radio y el otro ofrece 1,3, que resuelve los dos. Huecos: caja 5×5×10 en (−40, 0, 14); y caja 13×13×2 en (−4, 0, 10) + poste r0,3×5 en (0, 0, 11,5) + caja 36×26×16 en (0, 0, 16) + poste r0,9×15 en (14, 0, 2). Exterior: poste r1×12,5 en (−40, 0, 0), caja 9×9×14 en (−40, 0, 12), caja 44×4×2 en (−20, 0, 23), poste r1,5×8,5 en (−4, 0, 0), caja 17×17×6,5 en (−4, 0, 8), caja 40×30×20 en (0, 0, 14) y poste r2×14,5 en (14, 0, 0) (z de la base).
- **Tiempo con tres huecos o más:** la búsqueda del radio prueba cada hueco y después todos juntos. Con uno y dos huecos cumple el tope de 1,5 veces `main`; con tres difíciles el evaluador midió 4,2 veces ahuecar sin orificio (7 s), contra 1,8 en `main`.
- **Pérdida del piso en cajas altas:** el umbral del 80 % se mide sobre la sección completa, con paredes. Una caja de 130×50×60 con radio 20 pierde el mismo piso que una baja y no avisa. Medirla contra el piso.
- **Hueco en forma de anillo con aire arriba:** el aviso cuenta 6.370 mm³ y quedan 4.533, porque no considera que la resina se nivela entre brazos comunicados (igual en `main`).
- **Lo que queda dentro de una lámina delgada** que toca la zona vaciada no se cuenta (igual en `main`).
- **Código, menores:** `joinedParts` nota que `offset` perdió una parte solo si baja el área total, y los otros `offset` de la medición no tienen ese resguardo; `drainsLess` vuelve a perforar lo que ya se probó; la búsqueda de radio merece archivo propio (`hollowDrain.ts` tiene unas 320 líneas); probar los bordes de «piso o barra»; partir `poolsAt` (recorrido, unión de zonas y conteo) y `barLeft`; el «0.8 mm» está escrito a mano en la descripción de `kura_hollow_object` (los textos de la app sí se comparan con la constante); los topes de tiempo salen de medidas de `main` anotadas en la prueba.

### Lote Drenaje, lo que quedó fuera (25-dic)

Código 88 y funcional 87 (ver `EVALUACIONES.md`). Reemplaza la sección del lote W: sus puntos quedaron corregidos. Nada de esto es bloqueo. La rendija delgada, el radio con varios huecos, el texto del piso y las astillas se corrigieron en el lote 3c.

- **Un orificio por zona baja (mejora):** hoy va uno por hueco y se avisa cuántas zonas quedan sin vaciar; perforar cada pata sería lo que más ayuda a quien imprime en resina.
- **Huecos de menos de 1 mm de alto:** la rejilla del ahuecado los deja con columnitas o partidos en restos cerrados (trofeo de base 5,4 y columna r3: cinco). Se avisa cuántos quedan, pero lo mejor sería que el ahuecado no los dejara; ya pasa en `main`.
- **El panel no explica por qué no ofrece radio** cuando no se supo o cuando uno menor vaciaría menos; `docs/MCP.md` sí lo dice.
- **Costo:** cada intento recorre toda la malla; en piezas densas con varios huecos y búsqueda de radio el evaluador midió hasta 2,5 veces ahuecar sin orificio. Las pruebas del área toman unos 2,5 min de `npm test`; varias podrían llamar a `drillDrains` directamente.
- **Código, menores:** partir `drainClearance.ts` (`drainStart` y `FloorMap`) y `PieceSections.effectOf`; una sola constante para el radio mínimo del panel (está en `drainDrill.ts` y en `HollowPanel.tsx`; el motor acepta desde 0,3).
- **La nota del orificio se pierde al recargar:** queda en el panel si se ahueca desde la app; guardarla con la pieza pide un campo nuevo en el proyecto.
- **Suite completa:** el proceso de `engineMemoryFailure`, que agota memoria a propósito, se cayó una vez con el equipo cargado; pasó 5 de 5 solo y la suite entera se repitió limpia. Sin causa confirmada; mirarlo si se repite.

### Lote W2, lo que quedó fuera (25-dic)

Código 88 y funcional 90 (ver `EVALUACIONES.md`). Nada de esto es bloqueo.

- **Volumen aproximado muy alejado:** con más de 1 000 huecos ligados no se reparte y se da la suma: 2 × 512 huecos muestran 1 236 816 mm³ y son 656 015. Convendría una cota mejor, o decir que puede estar muy por encima.
- **Volumen, huecos cruzados en una parte que además cruza a otra (cambia respecto de `main`):** antes daba la unión, 107 500, y ahora la suma, 122 000, marcada como aproximada.
- **Dividir por zonas con huecos que se cruzan dentro de una parte:** se detiene y pide reparar, igual que antes; Dividir por rejilla sí corta y avisa que el volumen es aproximado.
- **Comprobar encaje, piezas cóncavas:** si solo comparten una arista pero sus envolventes convexas se cruzan (un cubo girado dentro de una caja, una L y un cubo en su rincón), siguen «Justo». Es a propósito: no se puede descartar que una trabe a la otra.
- **Comprobar encaje, menores:** que el contacto en arista sea un campo del resultado y no se deduzca del texto; la etiqueta «Bien» junto a «no encajan entre sí» confunde; `separateContacts` barre solo en X.

### Lote Y, lo que quedó fuera (25-dic)

Código 93 y funcional 88 (ver `EVALUACIONES.md`). Nada de esto es bloqueo.

Los avisos y códigos que se perdían por MCP, el informe que se ocultaba, «Estudio libre», `split`, el contenido vacío al exportar y «Error: undefined» se corrigieron en el lote Y2.

- **Mensajes, menores:** con huecos cruzados ya confirmados el volumen dice «se cruzan o no se alcanzaron a comprobar».
- **Otros mensajes con volumen siguen en mm³** aunque se elija otra unidad: fragmentos y piezas de Dividir (`SPLIT_FRAGMENT_*`), interferencia del armado, moldes, Comprobar encaje, Detallar y Dividir por zonas.
- **Imagen a 3D:** el ancho y el radio iniciales del diálogo no son los del motor (70 y 42 mm contra 60 y 30). Base y relieve se resuelven en tres lugares del motor; falta una sola función. No hay comando ni herramienta MCP de imagen a 3D.
- **Exportar OBJ por MCP:** dos servidores MCP sobre la misma carpeta no ven los nombres que apartó el otro.
- **Informe de imprimibilidad:** un selector único para `PrintCheckPanel.tsx` y `SceneContent.tsx`, que arman el mismo estado a mano; y una prueba de componente del aviso y su botón (hoy la cubre el recorrido `qa38`). `printerProfileId` del MCP sigue siendo la impresora del proyecto aunque la placa tenga cama propia: la cama medida está en `bed`.
- **Ajustar a la impresora:** los motivos de una alternativa no disponible son textos sueltos, sin tipo (`fitOperations.ts`).

### Lote Y2, lo que quedó fuera (25-dic)

Código 89 y funcional 87 (ver `EVALUACIONES.md`). Nada de esto es bloqueo.

Las respuestas equivocadas por MCP, los códigos que faltaban, el 3MF dañado y el aviso del negativo sin aplicar se corrigieron en la rama del lote 3b.

- **Informe de imprimibilidad:** una vez quedó oculto tras borrar una placa, deshacer, pintar y deshacer; no se pudo repetir por separado. Al elegir otra pieza y volver, el panel queda cerrado y parece que el informe se perdió. `samePiece` es una lista a mano de lo que se mide.
- **«Estudio 3D Libre» en `kura_fit_to_bed`** sigue midiendo contra 400 mm. La regla «sin cama» está en tres lugares (`isUnlimitedBed`, `viewportHelpers.ts`, `FitToBedDialog.tsx`), y `fitsInBed: true` no dice que no se comprobó.
- **`split` por MCP** nombra la herramienta de la app y no `kura_split_for_bed`, que solo está en la descripción.
- **`String(err)` sigue en otros caminos** que muestran texto: `documentSlice.ts`, `modelIoActions.ts`, `storeContext.ts`, `simplifyPreviewSlice.ts`, `smoothSlice.ts`, `AiChatDrawer.tsx` y `toolDispatch.ts`.

### Lote V, lo que quedó anotado (25-dic)

- **`simplifyMeshopt.perf.test.ts` no se cuelga: es larga.** Son 10 modelos con 13 simplificaciones cada uno. Sumando las mediciones que la propia prueba guarda en `.eval-tmp/medicion-simplificar/`, solo simplificar toma unos 75 minutos: tinker 23, tinker crudo 23, anubis 10, frieren 10, fénix 5 y el resto 3. El 12-dic llegó hasta el último modelo; el 24-dic se cortó a los 38 min, con tinker recién terminado. Conviene correrla por modelo (`KURA_MODELS=tinker`) y darle unos 90 minutos si va completa.
- **Simplificar tinker por tolerancia, al borde de su tope:** «0,5 mm» con la versión segura toma 244 s (183 mil triángulos) y la prueba admite 300. Es tiempo del producto, no de la prueba; se midió en Node, no en la app.
- **`splitShellUnion` queda justo (9,0 de 10 s con 3,8 millones de triángulos) por el producto, no por la prueba.** El tiempo crece en proporción a los triángulos. Medido con 1,9 millones (4,1 s): separar la malla en partes 1,05 s, comprobar que se cruzan 1,2 s, unirlas 2,0 s y el resto 0,04 s. Idea sin probar: con dos partes, unir primero y sacar el cruce de la diferencia de volúmenes ahorraría la comprobación, casi un tercio.

### Lote X, lo que quedó fuera (25-dic)

Lo que encontraron los evaluadores tras la segunda y última ronda. Todo es de gravedad media o baja.

- **Girar a mano varias piezas en X:** el aviso manual lo pide, pero con más de una pieza elegida el panel de Rotar solo ofrece Z; en X hay que usar el manipulador. La guía lo explica; el aviso no.
- **Reemplazar una geometría ya girada:** la pieza conserva su giro, así que «−90° en X» no siempre la deja parada. Razonado por el evaluador, sin probar.
- **Foco a la vista:** si la disposición cambia con el botón del ratón apretado, el panel todavía se desplaza (visto en jsdom; en navegador no se comprobó que se pierda el clic). Sin medir en Dividir para la cama, Texto 3D y Patrones.
- **Rehacer Ahuecar encuadra la pieza** si estaba fuera de la vista; es el encuadre general de deshacer y rehacer.
- **Repartir en placas** se alcanza completo, pero el contenido mide cerca del doble del alto visible: se podría compactar.
- **Aviso informativo de caras reorientadas:** en un OBJ sin eje declarado queda en Mensajes, porque a la vista caben dos avisos y tiene prioridad el de «Enderezar».

### Lote 4, lo que quedó fuera (26-dic)

Volumen y partes. Unido el 27-dic en su cuarta ronda (código 86, funcional 93, ver `EVALUACIONES.md`). Los tres primeros puntos los corrigió el lote 4b y se quitaron de aquí.

- **Un hueco que se sale de su parte y entra en otra que se cruza con ella** da una cifra errada sin aviso (está en `main`, medido): cubo de 8 sin la caja `[4,0,4]+[4,8,4]`, bloque `[4,1,3]+[3,6,4]` y hueco `[2,3,5]+[3,2,2]`: 430 y son 426. Con `united`, `realVolume.ts` no comprueba los huecos. Las cabeceras de `realVolume.ts` y `cavityAssignment.ts` dan reglas distintas; falta fijar una.
- **Un hueco pegado a la pared, junto a otro cuerpo que se cruza y con las caras mezcladas** (igual en `main` según el evaluador, no repetido): cubo de 8 por celdas, caja `[5,5,6]+[3,3,2]` y hueco `[3,4,0]+[1,4,1]`: 12 de 61 órdenes dan 509,33 y son 508, sin nota. `areWellBuilt` acepta ese reparto.
- **Agrandar la malla para medir corre en pantalla (lo introdujo el lote):** `useRealVolume.ts` llama a `meshForVolume` al dibujar: 265 ms con 1,4 millones de triángulos en metros y ×1000, y otra vez en cada potencia de dos nueva. Contradice el comentario de `realVolumeRequest.ts`.
- **Aviso falso de malla abierta (lo introdujo el lote; raro):** una malla sin soldar, con ruido de 1,2e-7 y escala 1000, sale «no cerrada», porque la tolerancia de cierre no crece con `enlargedBy`. El STL importado llega soldado.
- **Miles de huecos de mucho detalle tardan** (igual en `main` por lectura): 1.100 esferas huecas, 13 s; 4.000, 38 s, en `decompose()` de Manifold, aunque el tope ya decidió. Falta mirar la cantidad antes.
- **Texto mientras calcula:** con un solo cuerpo y un hueco que se sale dice por un momento que las partes podrían cruzarse.
- **Código, de la cuarta evaluación:** `failed` se recalcula aunque dé siempre lo mismo; `bodies` de `holeCoverage.ts` se libera fuera de un `finally`; `PARTS_UNDECIDED` también sale por el tope de costo, y su comentario dice que no.
- **Más de 1 000 huecos cercanos que no se cruzan salen aproximados (cambia respecto de `main`):** la cifra es la correcta, pero ahora lleva aviso. `anyCross` (`src/engine/cavityAssignment.ts`) cuenta los huecos cuyas cajas se tocan, no los que se cruzan. Un bloque con 1 458 poros separados en red alternada salía exacto. Arreglo: un tope por costo, no por cantidad.
- **Separar avisa de más (`PARTS_UNDECIDED`)** si las partes se cruzan y un hueco bien contenido toca la pared: se toma por «parte al revés suelta» porque `cavityHosts` mira un solo vértice. El volumen ya salía aproximado antes en ese caso.
- **Caras de dos cuerpos con un contorno común, mezcladas al azar:** casi siempre quedan aproximadas (la suma puede superar mucho a la real: 81 411 contra 48 847 mm³) y el texto no dice que la cifra es la suma. Seguidas, intercaladas o por superficies salen exactas.
- **La cifra marcada puede quedar lejos:** con uno solo de dos cubos al revés muestra 0 mm³ (son 12 000).
- **Una pieza que se cruza a sí misma** da su suma, sin nota.
- **Mallas abiertas con varios agujeros en planos distintos:** la cifra es aproximada y así se marca; no se intenta la real.
- **Motivo impreciso:** con cientos de huecos cruzados el resultado puede ser `failed`, cuya línea habla de «las partes»; la cifra va marcada.
- **Paredes casi tocándose con decenas de miles de triángulos** (un tubo de 48 000 con caras de la altura completa): la comprobación llega a su tope a los 2 s y el volumen queda aproximado.
- **`percentBasis` no se ve en la app:** el panel de partes muestra solo el porcentaje, sin decir si es por volumen o por área.
- **Costo:** si nada se cruza y hay huecos, `holesTakeMaterial` repite lo que `uniteCrossedShells` acaba de armar (686 poros, de 2,1 a 4,4 s, en el Worker), y ahí no se aplica `MAX_SOLID_PAIRS`.
- **Ramas sin prueba que falle si se quitan:** `MAX_SOLID_PAIRS`, el control de dos huecos encimados en `holesTakeMaterial`, `pairsBudget === 0` con huecos en `closedParts.ts`, «unión mayor que la suma» en `realVolume.ts`, y cada control de `areWellBuilt` por separado.
- **Código, menores:** `mayHaveCrossingParts` (`realVolumeRequest.ts`) ya no describe lo que hace y además guarda resultados; `realVolumeNeedsCheck` solo lo usan pruebas; el volumen por tetraedros está escrito en cuatro archivos; `closureAndRim` repite parte de `isMeshClosed`.
- **Medir tras importar:** Escape no cierra el panel si el foco quedó en «Importar». Ya era así; es del carril de interfaz.
- **Tope de costo de los huecos:** `MAX_SOLID_PAIRS` no se aplica si dos partes comparten caja sin cruzarse y hay un hueco (747.000 triángulos: 5,3 s, en el Worker o en el servidor MCP).
- **Código, de la tercera ronda:** `meshForVolume` recuerda una malla por cada potencia de dos de la escala.
- **Guía pendiente:** `docs/guia/medir.md` no explica los motivos nuevos.

### Lote 4b, lo que quedó fuera (27-dic)

Separar y Dividir. Unido el 27-dic (código 89, funcional 89, ver `EVALUACIONES.md`). Nada de esto sale peor que antes: si la malla tal cual da piezas que suman, esas se entregan.

- **Figuras de píxeles: un cuerpo que se toca a sí mismo en una arista puede perder material al separar, con aviso (media; antes pasaba más y sin aviso).** Según el evaluador, figuras de 10 × 10 celdas de 3 mm con las caras agrupadas por dirección: 23 de 60 no suman; la peor entrega 1.552,5 de 1.566 mm³. `withOwnVertices` reparte los vértices entre cuerpos, no dentro de uno. Falta repartirlos también donde un cuerpo se toca a sí mismo.
- **Muchos cubos que se tocan por aristas pueden salir pegados, sin aviso (baja, según el evaluador).** Con 14 cubos en tablero de 3 × 3 × 3, 4 de 40 órdenes entregan 9 a 12 piezas; la suma cuadra y por eso no avisa. En 22.032 modelos de cubos al azar falla el 1,6 % (24 sin aviso); `main`, el 39 %, todos sin aviso. En una arista de más de dos caras, si la conectividad no decide, se emparejan por orden del archivo; falta hacerlo por ángulo.
- **La acción dice que hay dos cuerpos y Separar entrega uno, con aviso (baja; repetido por la sesión).** Celdas de 3 mm en `0,0,2 0,1,1 0,2,0 0,2,1 1,0,1 1,2,0 1,2,1 2,0,0 2,0,1 2,1,0 2,2,0`, caras agrupadas por dirección: en 180 de 720 órdenes sale una pieza de 297 mm³ («Separado en 1 piezas») y deben ser 270 y 27. El primer intento da 265,5 y 27, que no suman; el segundo da una pieza que sí suma. En `main` da lo mismo, con la acción deshabilitada; y en otros 180 órdenes entrega 265,5 y 27 sin aviso (ahora avisa en los dos casos). Tiene la misma causa que el punto anterior.
- **Un hueco con su primer vértice justo en la pared sale como pieza suelta, con aviso (igual en `main`, repetido):** cubo de 40 y hueco en tetraedro `(0,0,0) (20,5,5) (5,20,5) (5,5,20)`: la cuenta dice 1 y salen 64.000 y −1.125 mm³ con `PARTS_UNDECIDED`. `cavityHosts` (`src/engine/cavityAssignment.ts`) mira siempre el primer vértice; la cuenta ya elige uno que no toque la pared (`ownVertices`), pero si el hueco solo tiene vértices sobre la pared puede contarlo como cuerpo: cubo de 40 con un hueco triangular en (40,17) (20,30) (22,11), de z 10 a 30, en 10 de 20 órdenes (igual en `main`, según el evaluador).
- **Dos de 400 contornos comunes con las caras mezcladas** no suman (45,8 y 13.022,2 de 12.976,4 mm³; 36,2 y 10.649,2 de 10.613,0). Igual que antes, pero ahora avisa. La acción sigue deshabilitada en esos dos.
- **Una pieza de Dividir que se toca a sí misma, exportada a STL y vuelta a importar, sale «no cerrada»:** su volumen está completo, pero al soldar quedan aristas de cuatro caras. Según el evaluador, 17 piezas en 400 divisiones (2 en `main`, que en otras 15 perdía material).
- **Contar cuerpos corre en pantalla y cuesta entre 2 y 3,5 veces más que antes** cuando la malla no trae la cuenta hecha (al importar la hace el Worker): 0,12 s con 478 mil triángulos y cerca de 1 s con 1,2 millones, con el equipo cargado. Falta pasarla al Worker sobre un millón; el comentario del tope de 3 millones («sin trabar la interfaz») ya no es cierto.
- **Una lámina pegada se entrega como pieza de volumen cero** aunque la cuenta no la incluya (igual en `main`): en la pelusa cuenta 2 y salen 3.
- **`SHEET_THICKNESS_MM` es una medida fija (0,001 mm):** en un modelo en metros, un cuerpo muy fino pegado a otro podría contarse como lámina. Leído, sin reproducir.
- **`SPLIT_PART_LESS_MATERIAL` sin un modelo que lo dispare:** su prueba usa un cierre inyectado. Falta probar directamente el último recurso de `closeSplitMesh`, declarar el código también en `kura_split_zones`, y decidir qué se dice si la malla sale con material de más (hoy solo se informa el volumen real).
- **Código:** `pinchedShells.ts` y `partsByEdges.ts` reparten caras por aristas con reglas distintas; `countMeshBodies` ronda las 90 líneas; `splitDisconnectedParts` solo la usan pruebas; `rebuildParts` no retira los avisos viejos de pieza abierta o reparada (igual en `main`).

### Placas del 3MF y el laminador, lo que quedó fuera (30-dic)

- **Exportar «Selección» con varias placas no se reabre igual (media; ya pasaba).** Las piezas vuelven juntas por placa, con nombre y color, pero cada placa queda recentrada, una placa vacía se pierde y los números se corren. Aceptado por el autor el 30-dic y dicho en la guía. Con un perfil de otra cama y 10 placas, los grupos sin convertir pueden quedar en otro orden sobre la mesa que en la 0.6.9. La selección no lleva los datos de escena de Kurra Studio; agregarlos cambia el archivo, que en ese lote debía salir byte a byte igual.
- **Perfil con una cama más chica que la del proyecto:** una pieza lejos del centro puede quedar entera en la celda de otra placa (cama de 300, perfil de 180, pieza a 140 mm). Se avisa que está fuera de la cama, no que saldrá en otra placa.
- **Con un perfil ya cargado,** un proyecto importado que trae otro distinto no lo ofrece ni lo dice.
- **El ZIP con un archivo por placa** no lleva el perfil aunque esté cargado, y pone el centro de la cama en el origen del archivo, no la esquina como el 3MF único. Es la salida que se recomienda para Bambu Studio y Cura: probarla en un laminador real.
- **Un 3MF exportado por Kurra Studio con perfil no dice la cama,** así que al reabrirlo no se ofrece ese perfil. Se podría guardar en los datos de escena propios.
- **El perfil ofrecido sigue disponible después de deshacer la importación** que lo trajo; se quita al abrir o crear un proyecto.
- **Por MCP con la app y con perfil, una placa con cama propia más chica no da señal:** «fuera de la cama» se mide contra la del perfil y `export_3mf` no devuelve `otherBedPlates`, que sí da el servidor sin app.
- **Al exportar solo se ven dos mensajes:** el aviso de una sola placa puede dejar «Exportado correctamente» y el de cama propia solo en Mensajes, y su texto no dice que el archivo sí se guardó.
- **Un archivo por pieza** no lleva perfil, pero la sección Laminador sigue a la vista y dice que las placas se ubican con su cama.
- **`t()` interpreta `$&` y `$'` en los valores** (ya pasaba): un nombre de impresora con esos signos deforma el texto; no ejecuta ni filtra nada.
- **Código:** `exportModel` y `export_3mf` repiten la secuencia perfil, escena, informe, opciones y avisos; conviene una función común. Sin prueba propia: el ancho de «Disposición de impresión» con la cama del perfil, el tope de tamaño del perfil al importar y la vista previa del diálogo con perfil.
- **Mensajes con dos o tres botones en la esquina del visor:** se corrigió el texto de una letra por línea solo dentro de los diálogos.

### Lote 5, lo que quedó fuera (26-dic)

- **Las placas no llegan al laminador del autor: resuelto el 30-dic** (código 89, funcional 93). La causa era exportar sin el perfil del laminador; ahora se avisa y se ofrece. Lo que quedó fuera, en «Placas del 3MF y el laminador, lo que quedó fuera».
- **El archivo repite mallas (punto 5, sacado con evidencia).** `llaveros.3mf`: 1,1 MB el original, 27,6 MB el nuestro. El original de Elegoo comparte mallas con la extensión de producción (`p:path`, `requiredextensions="p"`, un archivo por malla, 60 ítems y 95 componentes). Hacerlo aquí pide `transform` en cada `<component>`, repetir ids de `<part>` entre objetos de `model_settings.config` y cambiar `kura_scene.json`, donde cada entrada nombra un `<object>` con malla propia. La forma verificada en laminadores es otra: un objeto con su malla en mundo por parte y componentes sin `transform`. Se retoma cuando alguien pueda abrir un prototipo en Bambu Studio, Orca, PrusaSlicer y Cura.
- **Cama propia de una placa más chica que la del proyecto:** no cuenta para decidir si se centra, solo para avisar. Cama de 180 en un proyecto de 256 y una bandeja de 100 × 40 corrida hasta X 125: cabe, no se centra y avisa. El comentario de `slicerPlatesOf` dice «su cama» y ahí compara con la del proyecto.
- **Parte sin grupo muy lejos de su pieza, en la escena completa con varias bandejas:** ensancha la caja de su bandeja y saca de la cama piezas que antes cabían, con aviso (4 de 500 escenas al azar).
- **Pieza suelta en la escena completa con varias bandejas:** va con la primera placa sin moverse y puede quedar encima de una bandeja centrada, sin aviso. Ya pasaba.
- **Dos grupos hechos a mano, uno fuera de la cama:** la selección pasa de una placa a dos y la app no lo dice.
- **Restar a una pieza de la bandeja un cubo sin grupo** deja el resultado sin grupo, y la bandeja ya no se centra (con aviso). Cortar, duplicar, vaciar y unir sí lo conservan.
- **Un 3MF por placa (ZIP)** no centra bandejas corridas, avisa; **un archivo por pieza** no se revisa. La altura no cuenta en el aviso.
- **Un cono vaciado, girado y escalado** avisó «orientación mezclada» al reabrir, en 3MF y en STL, en una evaluación; en la siguiente, un cono vaciado no avisó. Sin investigar.
- **Código:** el dato de la escena se arma a mano en `exportCommands.ts`, `modelIoActions.ts` y `headlessEngine.ts`; sin la app, el escritor no recibe `trays` (hoy no hay grupos ahí). `exactWorldBounds` recuerda un solo giro por malla: con 4 copias giradas de 1 millón de vértices, el informe toma unos 150 ms por exportación. Faltan pruebas del aviso en «Disposición de impresión» y de la vista previa del diálogo con bandejas corridas.
- **Caída suelta del proceso de pruebas (3221225477)**, esta vez en `splitConnectorMatrix.test.ts`: pasa sola las dos veces. Ya se había visto en `splitAutoSize.test.ts`.
- **Otra intermitente, del servidor MCP (27-dic):** `mcp-server/src/__tests__/mcpScrewFit.test.ts`, «la tapa armada sobre el cuerpo enrosca; corrida 1 mm, interfiere», falló una vez en la corrida completa de `npm run mcp:test` sobre `f5e0c50a` y pasó sola 8 de 8 (el archivo tarda unos 16 s). Parece de tiempo; sin investigar.
- **Otra intermitente, de la app (28-dic):** `src/components/__tests__/PlaneCutConnectorCheck.test.tsx`, «la cantidad admite hasta 8, el tope del motor y del máximo que se anuncia», falló una vez en `npm test` completo sobre la 0.6.6 y pasó sola dos veces, 32 de 32. El equipo estaba cargado por otro proyecto; no se guardó el mensaje de error.

### Lote 6, lo que quedó fuera (27-dic)

- **Uniones inclinadas que podrían llevar conector (media, experimental).** Si el primer lugar cae donde la pieza termina en cuña, no se busca otro: caras de 600 a 2.900 mm² quedan para pegar. Casi todas ya quedaban así.
- **Pared de 0,47 mm (muy raro, ya pasaba):** tarugo suelto en un cono con tres cortes inclinados: Z 35,49 [41, −25], X −14,41 [32, −26], Y 1,66 [2, −8].
- **Fragmentos junto a un plano inclinado:** el contacto entre vecinos se mide en la posición recta del plano, así que casi nunca se funden.
- **El resumen previo no dice la causa** cuando falta fondo o lugar: solo «No lleva conector: se pega». El motivo aparece al dividir.
- **Tapas bajas sin conector (ya pasaba):** con una tapa de 8 mm y un tarugo de 6 mm la unión queda para pegar, aunque el hueco con su pared mide 7 mm; con 11 mm sí lo pone. Con imanes de 3 mm pasa en tapas de 4,6 a 6 mm. La comprobación de pared cuenta el fondo como una punta redonda. El aviso ahora sugiere un conector más corto.
- **Unión pegada sin motivo con `validateAssembly: false`** en un corte inclinado cruzado: `SPLIT_MANUAL_TILT_GLUED` no lleva la etiqueta de la unión. Esa opción no está en la interfaz.
- **«Demasiado delgada» en barras de 12 × 20 mm:** es la regla de pared mínima de 8 mm (dos veces el área partida por el perímetro), aunque un conector chico quepa. Subir o bajar ese umbral es decisión aparte.
- **Volumen con diferencia de 1 a 3 mm³** en 4 de 143 modelos al azar con cortes rectos, y una pieza con una arista de 4 triángulos que se relee con otro volumen. Igual que antes.
- **Código:** `buildJoint` sigue siendo muy larga.
- **Un fragmento que solo toca lo que otra pieza absorbió queda como pieza propia (como en `main`):** cuerpo de 30 × 20 × 40 mm con dos tiras seguidas, de 2 y 2,3 mm, y cortes X0 y X2: 2 piezas y una unión para pegar, en vez de una pieza de 27.440 mm³.
- **Una tira puede no fundirse por un redondeo de 1e-7 mm (como en `main`):** con el objeto fuera del origen, la cara del modelo no calza justo con el corte. En 200 modelos en L con tiras de 0,6 a 2 mm, las tiras quedan sueltas, para pegar. Dos salidas para las dos: dejarlas así, o hacer la fusión de otra forma. Rellenar la rendija con una lámina dañó 11 de 200 mallas (hasta 5.613 mm³ menos, sin aviso) y simplificar después no lo arregló (10 de 200). La prueba que mide la malla entregada ya está en `splitJointContact`.
- **«Demasiado delgada» en secciones compactas:** columnas de hasta unos 15 × 17 mm y cilindros de Ø15 quedan para pegar con ese motivo, y el detalle no muestra ninguna medida (`isThin`, `splitJointReason.ts`). Con 16 × 16 ya llevan tarugo. Falta usar el ancho útil o cambiar el texto, y que la prueba de 12 × 20 fije el motivo.
- **«Sin fondo» cuando quizás lo que falta es distancia a otro corte:** 19 de 118 uniones con ese motivo tenían un lugar con fondo y pared.
- **Contacto rectangular inclinado con un fragmento absorbido (experimental):** `splitJointFace.ts` recorta por celda si hay más de una, aunque formen un rectángulo; en un cuerpo de 24 × 48 × 60 la espiga se corre 4 mm. Usar `missingCells` como en el corte recto.
- **Código, de la cuarta ronda:** `placeConnectors` devuelve el motivo con una señal ambigua (`unplaced ?? 'narrow'`); `contactHas` no libera las islas si la prueba lanza; el umbral de «plano inclinado» está repetido.
- **Solape junto a otro corte (media, ya pasaba):** bloque de 40 × 20 más una columna de x = 51 a 69, cortes Z30 y X60: dice «demasiado delgada» en una pared de 9 mm que admite solape. A veces salen dos avisos para la misma unión.
- **El solape de borde asoma del modelo en algunos cortes inclinados (ya pasaba):** en general mejoró; en una cruz, 452 mm³ contra 380.

### Lote 7, lo que quedó fuera (27-dic)

- **Una copia que no cabe puede quedar sobre la cama de la placa vecina (media, con aviso; la posición ya se calculaba así).** `besideBed` (`freeSpot.ts`) mira las piezas y no las otras camas: 17 de 200 duplicados en Imprimir (25 en `main`) y 5 de 200 en Armado. Con A de 200 mm en la placa 1 y B de 100 mm en la 2, la copia de A ocupa la cama 2 y deja fuera a la de B, que sola cabría. Distribuir e importar ya lo evitan.
- **Bandejas: el reparto depende del orden.** Con una placa de 256 mm y otra de 150, las bandejas de 100 y 240 mm dejan fuera la de 240; al revés caben las dos. Se arregla ubicando primero las grandes (`trayPlacement.ts`). Tampoco se mira la altura propia de la placa, ni si está bloqueada la placa donde la bandeja ya caía bien (esto último, leído y no probado).
- **Un 3MF de una sola bandeja no se reparte:** con la placa activa ocupada queda al costado aunque haya otra vacía, y puede quedar entre dos placas.
- **«No cabe en la cama» al duplicar cerca del borde en Imprimir:** la copia se corre 15 mm y, si no pisa nada, no se le busca hueco aunque salga de la cama. La posición es la de siempre; el aviso es nuevo y ahí no es cierto.
- **Distribuir una parte de las piezas** puede dejarlas sobre otra no seleccionada y sin bloquear (24 de 200 casos; 25 en `main`). Con una pieza demasiado alta, el aviso habla de ancho y fondo.
- **Patrón con «Unir en una sola pieza»** más grande que la cama: no avisa. Igual que antes.
- **Un `.kura` con un nombre de placa de más de 80 se rechaza entero.** Igual que antes; la app no genera ese archivo.
- **Nota larga solo en el historial:** el aviso dice que se recortó la nota de la placa aunque la visible esté intacta.
- **Código:** tres buscadores de «hueco libre o al costado» con reglas distintas (`settleUnplaced`, `settleInBed`, `placeTrays`); `settleInBed` compara cajas de bloque y a veces mueve copias que ya estaban libres; `overlapsXZ` sigue repetida en `keptHalf.ts`; falta comentar por qué `modelIoActions.ts` apaga `platesExceedBed` al repartir bandejas; falta probar el recorte de nombres sin `Intl.Segmenter`.

### El hueco suelto sigue en su pieza: lo que quedó fuera (30-dic)

Lote 7b, rehecho según [HUECO_SUELTO.md](diseno/HUECO_SUELTO.md) en la rama `fix/lote-7b-dueno`. Reemplaza a `fix/lote-7b-hueco`, que no se une; lo que se encontró en ella está en `EVALUACIONES.md` (27-dic). Unido el 30-dic. Lo trae el cambio:

- **«Quitar el giro» en Armado deja el hueco girado (media). Lo trae el lote.** Pasos: en Armado, gira una pieza dejando su hueco suelto en 0, elige los dos y quita el giro. El hueco queda girado al revés que la pieza; si repites la orden, queda en 0 pero corrido. En `main` queda en 0 y en su lugar. Causa: la operación salta lo que ya está en 0 y las reglas entienden que no lo incluyó. Salida: que las operaciones pasen los objetos incluidos en vez de deducirlos.
- **Al dividir, un hueco sobre la costura puede quedar de la parte que menos perfora (media). Ya estaba:** en `main` esas partes también salen mal. Pasos: caja de 60 × 24 × 40, hueco de 6 × 6 a 9 mm del centro, dividir en tres en Armado y volver a Imprimir. Le quita 96 mm³ a una parte y 768 a otra; queda de la primera, y la otra sale entera sin aviso. Remedio, en la guía: aplicar la resta antes de dividir. Salida: elegir la que más perfora cuando no hay otra señal, o que perfore todas las que cruza, como al dividir en Imprimir.
- **Los botones Espejar X, Y y Z dejan el hueco atrás. Ya estaba.** Pasos: en Armado, refleja con un botón una pieza asimétrica con su hueco; el hueco no se mueve y puede dejar de perforarla. Patrón › Espejo sí lo lleva. Falta llevarlo también ahí, en la app y en el MCP.
- **Un hueco sin pieza, pero agrupado,** puede quedar en lugares distintos en las dos vistas. No perfora nada; falta ver si `main` hace lo mismo.
- **Código:** `exactPose` y `matrixOf` repetidas en `core/scene`, y `looseHoleInAssembly.store.test.ts` con cerca de 800 líneas.
- **Una parte de Dividir convertida en hueco** conserva sus dos lugares y no sigue a ninguna pieza: al imprimir puede cortar otra. Ya estaba: la semilla 20278 da lo mismo en `main` con los mismos pasos. El diseño la deja fuera de las siete reglas.
- **Una pieza a más de 100 m del centro impide guardar. Ya estaba.** Pasos: lleva una pieza a X 99.990 y refléjala, repítela con un patrón, córtala, divídela o duplícala. Al guardar aparece «No se pudo guardar el proyecto. El archivo .kura no es válido o está dañado», con el nombre de la pieza; se arregla acercándola. En 1.500 secuencias al límite fallan 41, y las mismas 41 fallan en `main` (55 allá); ninguna por un hueco.
- **Un hueco llevado al borde de los 100 m queda corrido respecto de su pieza.** Lo trae el lote, a cambio de que el proyecto se pueda guardar.
- **Mallas abiertas:** un hueco fuera de su pieza puede pasar a otra que solo cruza por cajas.
- **La copia sola de un hueco que cruza dos piezas sigue siendo de la misma,** aunque la pongas para perforar la otra, y esa sale maciza sin aviso. Si la copia pasa antes por donde toca solo la otra, funciona; así lo dice la guía.
- **Un proyecto con huecos sueltos usa la versión 9 del `.kura`:** la 0.6.9 y las anteriores no lo abren (decidido por el autor el 30-dic: guardar siempre de qué pieza es). Su mensaje dice que requiere una versión compatible, sin decir cuál. Un borrador de recuperación con ese dato tampoco se recupera en ellas.
- **Una pieza convertida en hueco que no perfora ninguna conserva dos lugares,** el de Imprimir y el de Armado.
- **Abrir muchas piezas y huecos todos encimados es lento:** 100 pares, 1 s; 200 pares, 3,6 s.
- **Un hueco que perdió su pieza puede perforar otra al imprimir (media-baja, sin aviso).** Si en Armado borras la pieza y dejas su hueco, queda donde se ve en las dos vistas; si ahí hay otra pieza en la cama, la perfora. En `main` la copia de un hueco conservaba su lugar aparte. Seis casos en 8.000 secuencias: semillas 60182, 60306, 60566, 60857, 61464 y 71468. En los seis el hueco se ve sobre la otra pieza al volver a Imprimir, antes de aplicar la resta.
- **Un hueco que cruza dos piezas armadas se imprime solo en la suya,** sin aviso (decisión 2A). Está en la guía de Placas.
- **Un hueco apartado conserva la distancia a su pieza,** así que al imprimir puede caer sobre otra.
- **Separar una pieza de su hueco en Imprimir (moverla sola o repartir) los separa también en Armado** (media). En `main`, Armado conservaba el corte y ahí todavía se podía aplicar la resta. Es la regla 4 junto con la 3; al imprimir el resultado es el mismo que en `main`. Está en la guía. Se resuelve si el hueco va con su pieza también en Imprimir.
- **Proyectos viejos con pilas de copias ya dañadas:** al abrirlos, un hueco que toca dos copias puede quedar en la que solo roza, y esa copia sale con un agujero ciego. En `main` esas copias salían enteras. Salida posible: preferir la que corta más volumen.
- **Mallas de más de 50.000 triángulos:** un hueco cercano que no la toca puede quedar como suyo, porque se decide por cajas.

Ya pasaba en `main`, o quedó fuera del lote:

- **Unir o restar en Armado:** la pieza que nace no trae lugar propio al imprimir y puede caer sobre otra. Cuatro casos en 8.000 secuencias difieren de `main` por esto: semillas 60011, 61841, 70637 y 71745. En tres sale un corte de más; en la 60011 la pieza sale casi entera (38.398 de 38.400 mm³; 36.864 en `main`), porque la cortaba un hueco que en Armado ya no la tocaba.
- Con placas, aplicar huecos o restar en Armado deja la pieza sin placa, y exportar la escena dice «No hay objetos visibles».
- Que el hueco vaya con su pieza al cambiarla de placa o repartir en Imprimir.
- Mostrar en el árbol de quién es cada hueco.
- Aplicar huecos en Imprimir también deja la pieza sin placa. El corte plano y separar cuerpos dejan los huecos donde estaban.
- Un hueco hecho para la pieza de encima que entra 1 mm en la de abajo puede quedar como de la de abajo (en `main` se imprime igual).
- El recorrido del modelo pesado (`qa23-arrastrar-asistentes`) falla también en `main`: arrastrarlo toma más de 7 s y el tope sale de comparar con orbitar, que ahora toma 0,6 s. Falta ver si el arrastre es lento o el tope quedó mal.
- Alt y arrastrar copia solo la pieza elegida, nunca su hueco.
- Cancelar una importación por tandas (`importInsertion.ts`) no usa la reposición de escena del historial.

### Lote 9, segunda entrega: lo que quedó fuera (29-dic)

Unido a `main` local el 29-dic, código 89 y funcional 88 (ver `EVALUACIONES.md`). Lo trae el cambio:

- **Un relleno tenue con algo opaco encima queda fuera** (un disco al 45 % con letras opacas, un degradado): avisa, pero no hay cómo incluirlo. Salidas posibles: una opción en el panel, o no descartar lo tenue cuando rodea a lo opaco.
- Una rayita suelta desde 1 × 12 puntos, junto a un disco de 40 de radio, entra y achica la figura sin aviso. Salida posible: avisar cuando una parte suelta chica define el tamaño.
- Una raya de 1 punto puede cortarse junto al cruce con otra en ángulo cerrado, y dos rayas casi pegadas pueden juntarse.
- El cortador de ruido puro toma 5,1 s (0,06 s en `main`).

Menores, varios también en `main`:

- La raya de 1 punto que cae justo entre dos filas mide 1,7. Un texto chico pierde puntos y tildes, con aviso: se podrían conservar los que están cerca de una letra.
- Quedan triángulos de superficie cero en 4 de 96 cortadores de texto, y un tablero de ajedrez de 1 punto (17 × 35) deja 4 aristas sin pareja a 1e-7 mm; la app los da por cerrados.
- **Una imagen muy alargada sale estirada**, sin aviso: el panel fija un fondo mínimo de 20 mm (1200 × 150 da letras de 15,4 mm donde corresponden 6,5).
- El cortador de un dibujo con agujeros sale en varios cuerpos sueltos, sin aviso.
- `summarizeFigure` lee sin el tope de 256 puntos que usa la pieza; no se nota mientras el panel mande 140.
- `scripts/comparar-figura` queda fuera de `tsc -b`, se engancha a un comentario de `generators.ts`, y sus excepciones dependen del contorno exacto y de la versión de Chrome.

### Lote 9, primera entrega, sin unir: lo que quedó fuera (28-dic)

La segunda entrega resuelve los dos bloqueos, el alisado y el tiempo con 2.048 puntos, y deja sin efecto lo que nombra `lostStrokes.ts` e `imageOpacity.ts`.


- **El cortador con 4 aristas abiertas no se pudo reproducir** en `main`: 11.376 siluetas y cortadores de íconos al azar y la batería de 200 figuras en los dos modos, ninguno abierto (677 de 4.560 con caras degeneradas, pero cerrados). Falta la imagen original.
- **Al alisar se rellenan los huecos y las separaciones de hasta unos 7 px** (en la imagen ya reducida a 140 px): letras muy juntas salen unidas y el hueco de la «a» se tapa. Es el cierre de `smoothStaircase` (`CLOSE_K`); achicarlo cambia el contorno de todas las piezas.
- **Bloqueo 1:** una rayita opaca suelta de 1 × 4 px o más larga entra en la pieza y achica la figura (70 % de opacidad o más, también sobre blanco). Salida posible: que `lostStrokes.ts` devuelva un trazo solo si toca la figura o tiene un largo que se note; hay que decidir ese largo.
- **Bloqueo 2:** una mota opaca en la punta de un trazo tenue o dentro de una parte de 4 × 4 px borra píxeles de la figura. Salida posible: que `blendDust` no borre los píxeles del borde que tienen la opacidad de la figura.
- Seis cambios que ninguna prueba detecta: `DUST_PX` de 6 a 5; `dust` entero en vez de `dust.slice(0, largest.dustCount)`; no reiniciar la fila al cambiar de línea (dos lugares de `imageOpacity.ts`); quitar `!dust?.[i]` de `isFaint`; y `MIN_TRANSPARENT_FRACTION` de 1 a 3 % (`imageInput.ts`).
- Una mancha o raya suelta de menos de unos 4 px desaparece, y un saliente de 1 px pierde hasta 3 px.
- Un ícono a sangre sobre blanco opaco, con el borde de la imagen casi todo oscuro, da las esquinas como figura.
- **Mejora posible:** una opción para incluir las partes tenues, que hoy quedan fuera con aviso (regla del autor, consulta 67).
- Un círculo de 8 px de diámetro, centrado en medio píxel, sale de 9 × 7 px sobre transparente: Chrome no reparte igual el borde a lo ancho y a lo alto, y el corte está justo en la mitad. En `main` sale de 9 × 9.
- El motor llamado directo con imágenes de 2.048 px o más y miles de motas opacas tarda de 0,7 a 2,7 s más (`imageOpacity.ts`). El panel no llega ahí: reduce a 140 px.
- Un logo sobre blanco opaco con 1 % o más de transparencia adentro da la tarjeta completa, también sin aviso.
- `signedArea` y `locate` viven en `drainSpot.ts` y los usa también `lostStrokes.ts`: su lugar es un módulo común de polígonos.
- La base y el relieve por defecto se resuelven en tres lugares del motor, y el diálogo abre con ancho y radio distintos (70 y 42 mm contra 60 y 30); no hay comando ni herramienta MCP de imagen a 3D.
- Una figura al 15 % de opacidad pierde algo de borde (manda el mínimo de 32 de 255); una de color sobre blanco sale hasta 1 mm más grande que sobre transparente (umbral fijo de claridad). Las dos cosas pasan en `main`.
- El cortador de una rejilla de 256 px con trazos de 1 px, llamando al motor directo, toma cerca de 40 % más que en `main` (6,5 contra 9,7 s y 9,3 contra 13,3 s, según el evaluador).

### Lote 10, Cancelar y avance: lo que quedó fuera (28-dic)

Lo introdujo el lote:

- **Mecanismos sin una prueba que falle al quitarlos** (evaluador de código): `warmShading` y la segunda espera de `resultPlacing.ts`; el tope de 250 ms de `nextFrame` con la ventana oculta; que los avisos de la exportación de la interfaz no lleguen al comando; `reportEngineWarnings` propio de `unattendedView.ts`; y `holdRelease` en `takePendingCancel`. Ningún recorrido mide el tiempo sin responder del Corte.
- `cancelSequences` no exige valor nulo cuando la cancelación se aceptó y admite el aviso dos veces.
- **Claridad:** `exportModel(request, run = {})` sin `run` exporta en el hilo principal, sin avisos ni cancelación y sin error de tipos; `nextFrame` vive en `saveProgress.ts` y lo usan también Corte y Abrir; `storeContext.ts` tiene 556 líneas.

Ya pasa en `main`:

- **Las demás operaciones del motor** (Reparar, Ahuecar, Suavizar y otras) tienen el mismo tramo que tenía el Corte: Cancelar sigue encendido mientras se coloca el resultado. Sirve `beginPlacing` (`resultPlacing.ts`). Importar apaga Cancelar al colocar, sin decir por qué (`ioSlice.ts`).
- **Un comando de exportar puede responder con un aviso ajeno:** si mientras corre el usuario duplica una pieza y la copia no cabe en la cama, el aviso de esa copia llega en la respuesta. `reportCopiesOutside` (reproducido) y `refuseWithWarnings` (leído en el código) escriben en la lista común `busWarnings`.
- **Colocar las mitades del Fénix** sigue tomando unos 300 ms seguidos (hasta 494, y una vez 550, con el equipo ocupado): es el dibujo de React y Three.
- `analyzeFitToBed` no vuelve a mirar si se canceló después de la tarea; con clics reales es muy improbable.
- **Comprobar encaje justo después de importar un modelo de 1,2 millones de triángulos** espera unos 16 s sin decir la fase: el Worker sigue con el cálculo que dejó la importación. Medido en la rama; ese código es el de `main`.

### Lote 11, Deshacer: lo que quedó fuera (28-dic)

Código 87 y funcional 93 (ver `EVALUACIONES.md`).

Lo dejó el lote:

- **El paso se entrega por un argumento opcional:** si un envoltorio no lo reenvía, el aviso pierde «Deshacer» sin error de tipos (pasó con mover a placa y lo encontró una prueba). Más seguro: que cada operación devuelva su paso, como Recalcular.
- **Ramas sin una prueba que falle al quitarlas** (evaluador de código): el paso al actualizar un asistente (`updateRecipeRun`), Repetir sobre varias piezas (`past.at(-2) === before`) y «Aplicar de todos modos» en Simplificar (`!applying`).
- **Sin probar en navegador:** el botón de reforzar uniones con una unión débil, y Dividir con otra operación entre su paso y su aviso.
- `quickActionsSlice.ts` tiene 520 líneas; imports de `historyStepIdentity` al final del bloque en varios archivos.

Ya pasa en `main`:

- **Alinear por comando no devuelve la selección al deshacer:** con una pieza elegida, `align_objects` con tres piezas y deshacer deja elegidas las tres. Las posiciones vuelven bien. El comando elige antes de registrar el paso (`commandBus.ts`).
- **Una advertencia ligada a una pieza, pero sin botón de malla, no vuelve** al borrar la pieza y deshacer (`toastCenter.ts`).

### Lote 12, menores de interfaz: lo que quedó fuera (28-dic)

Código 89 y funcional 91 (ver `EVALUACIONES.md`).

**Decidido por el autor el 28-dic:** la primera pieza importada más grande que la cama queda centrada, como hoy, y además avisa («déjala centrada, pero sí advierte el mensaje»). Hecho en el lote 13 (31-dic).

Lo dejó el lote:

- **Dos piezas sin una prueba que falle al quitarlas** (evaluador de código): el foco tras «Calcular de nuevo» (`FitToBedDialog.tsx`; la prueba usa `.click()`, que no cuenta como interacción) y F4 con aplicar huecos y agregar pieza (`ANNOUNCE_THEMSELVES` en `useFunctionKeys.ts`, una lista a mano).
- **`withFreePlacement` quedó redundante** (`aiClient.ts`): además, un negativo pedido en el chat no va sobre el sólido elegido, y el mismo comando directo sí.
- **Texto duplicado en los 6 idiomas:** `engineWarning.EXPORT_OUTSIDE_BED.placed` y `toast.placedOutsideBed`; solo se compara el inglés.
- `headlessQueue.ts` se describe como la cola sin app y ahora también ordena el puente; `draft` en `GroupTransformCard` podría ser obligatorio.
- **Motivo de «Enderezar» al girar la pieza en Armado:** dice «Ya no aplica: la escena cambió», pero al volver a Imprimir sirve. Correspondía «Disponible en la vista Imprimir».

Ya pasa en `main`:

- **Piezas fuera de la cama sin aviso en la respuesta:** con la cama ocupada, `create_thread_pair`, `create_screw_container` y `create_pipe_coupling` dejan sus dos piezas fuera sin `EXPORT_OUTSIDE_BED`; la pareja de roscas tampoco lo muestra en pantalla (`screwFitSlice.ts`, `recipesSlice.ts`). `generate_mold`, igual en la respuesta (`partsSlice.ts`, `headlessEngine.ts`).
- **F4 sobre varias piezas** registra un paso por pieza; el aviso que queda deshace solo la última.
- **X desde un botón del panel de corte** («Invertir lado») apaga la vista, pero el foco cae en un título.
- **Escape con el submenú abierto por el ratón** y el foco en la entrada cierra el menú completo.
- **Foco no muestra lo escrito a medias para un grupo en Clásico** (`FocoGroupControls.tsx` tiene su borrador propio); al volver a Clásico sigue ahí.
- **Recorridos que fallan en `main` con el equipo quieto:** `qa14-hueco-y-reparar:50` pedía el volumen anterior de una malla abierta: prueba actualizada el 28-dic, pasa. `qa23-arrastrar-asistentes:411` (fluidez con un modelo pesado) y `qa29-corte-pesado:88` (motivo en menos de 3 s; tarda hasta 3,5) superan su tope.
- **Recorridos con ruta relativa a `.eval-tmp/modelos`** (`foco-recientes`, `qa26-formas`, `qa26-laminador-3mf`, `qa26-proyecto`): en una copia de trabajo se omiten sin avisar.
- **El submenú «Más» se cerró tras un clic** una vez, con el equipo cargado (`paso-cable:116`); no se repitió.
- MCP, pruebas que agotan los 5 s con el equipo cargado (29-dic; solas pasan): `mcpScrewFit` «la tapa armada sobre el cuerpo enrosca» y `mcpThreadsExport3mf` «el texto fuente de mensajes al cliente». Convendría darles un tiempo propio.

### Foco 34 y 35: lo que quedó fuera (29-dic)

- **F8 no responde si el texto se crea con Intro (baja, código compartido; ya pasaba).** El foco sigue en el campo de texto, donde F8 se excluye a propósito, sin aviso.
- Lo que toca a Codex va en `CLAUDE-032`; el detalle, en `EVALUACIONES.md`.

### Visor bajo demanda: lo que quedó fuera (29-dic)

- **Todavía despiertan el visor medio segundo sin que cambie la escena:** escribir en «Nombre» del inspector, y abrir Proyecto, la paleta, Atajos o el menú de la lista de escena. No atrasa nada; sin tarjeta gráfica cuesta un par de dibujos. Antes de callarlos hay que ver si la barra flotante depende de ellos.
- **`ViewportWake.tsx` no tiene prueba unitaria** de sus oyentes, el reloj y la inercia: lo cubren los recorridos `e2e/visor-reposo` y `e2e/visor-al-dia`.
- **`src/store/focoLayout.ts` sigue con el `create` de zustand** y se vigila desde `ViewportWake`: es del diseño Foco. Cambiar su import elimina esa segunda vía.
- **`connectViewport(null)` no comprueba quién estaba conectado:** con un solo lienzo no falla; con dos, el segundo podría quedar sin avisos.
- **Al importar, el visor sigue dibujando un rato después de que la cámara se detiene** (Codex, Foco 32, con las 95 piezas): 1,6 s en Clásico y 3,0 s en Foco con tarjeta; dos y cuatro dibujos sin ella. Después descansa. Falta saber qué lo mantiene despierto.
- **Aperturas seguidas del menú Importar sin tarjeta** (Codex): unos 0,12 s cada una, contra 0,01 s si el visor alcanzó a descansar; en `main` eran 3,3 s.
- **`visor-al-dia` no exige por sí sola que el visor haya descansado** (lo hace `visor-reposo`), y su modo puro busca el paso por cuadro por el texto `settleInertia`.

Ya pasa en `main`:

- **La vuelta del cubo de vistas puede detenerse a menos de medio grado de la cara** (tolerancia de `GizmoHelper`, de drei).
- **Un «soltar» perdido deja la cámara girando** con el ratón hasta el próximo clic (`OrbitControls`; visto con un evento simulado en la rama, que no cambia esos controles).
- **Con el tema «Sistema», el cubo de vistas no cambia de colores** cuando el sistema pasa de claro a oscuro.

### Anotado por el orquestador (30-dic)

- **Rutas equivalentes de Clásico y Foco** en la guía, y un solo nombre para Distribuir (lo sugiere Foco 41 de Codex). Carril de interfaz.
- **Pulsar una cara del cubo cambia la distancia si la pieza está lejos del origen** (evaluación de Foco 42): con una pieza de 20 mm en X=100, la cámara pasa de 89,7 a 171,2 mm. Según la evaluación, la librería del cubo mide desde el origen.
- **«Ya se aplicó» junto a un paso que sigue vigente** (evaluación de Foco 38): deshacer X desde Mensajes, rehacer X e Y, volver a X y espejar en Z. El lote 13 no lo resuelve: la falla está en cómo se atan los pasos rehechos (`toastActionBlock`), no en Mensajes.

### Lote 13: lo que quedó fuera (31-dic)

Ya estaba, según el evaluador funcional (no se midió en la versión anterior):

- **En Foco, la barra de desplazamiento de la pila de avisos se ve pero no responde (media).** La rueda sobre ella, o en los 4 px entre dos avisos, acerca la cámara; arrastrarla la gira. La pila no recibe el puntero, solo cada aviso.
- **Con el foco en un botón de un aviso, Av Pág y las flechas mueven la pieza (media)** en vez de desplazar los avisos: cinco Av Pág la dejaron 5 mm bajo la cama. Fin, Inicio y Tab sí funcionan.
- **En Clásico, dos avisos de siete líneas a 1280 × 640 tapan la barra flotante entera (baja).** No hay sitio ni arriba ni abajo.
- **«Color base» de la barra flotante pide tres Esc para salir del grupo:** el segundo devuelve el foco al visor. Falta decidir si se quiere así.

Nace en el lote, menor:

- **Rehacer una importación no devuelve el aviso de que no cabe en la cama.**
- **Repetir unas 50 veces la misma operación saca de Mensajes las advertencias anteriores:** cada paso ocupa un lugar y salen los más antiguos.
- **La ayuda puede salir tras un clic si antes hubo un Esc con el cursor quieto.** Esc, aparece un control bajo el cursor, clic sin mover y luego mover 2 px: la ayuda se abre. Falta borrar la espera en `onDown` (`HelpTooltipLayer.tsx:225`). Lo reprodujo `eval-codigo` fuera del navegador.
- **Textos del aviso de cama:** con dos piezas dice «Viga A, Viga B» en vez de «Viga A y Viga B» (`listNames`), y con varios archivos que caben por separado no dice que lo que no cabe es el conjunto.
- **Sin placas, el aviso mira si lo importado cabe por tamaño, no dónde quedó.** Una pieza que cabe pero llega corrida (una escena guardada así, o una pieza al borde de un hueco más grande que la cama, que se centran juntos) queda fuera sin aviso; el visor la marca. Con placas sí avisa.
- **Otros avisos de la misma importación pueden sacar el de la cama de la pantalla.** Queda en Mensajes. Leído en el código, sin comprobar.

Ya estaba, leído en el código:

- **Un hueco que no cabe sigue avisando si no es lo primero que se importa** («quedó junto a la cama»), o si es una placa del laminador con solo huecos en un proyecto con placas.
- **Con «Estudio 3D Libre» y la posición del archivo,** el aviso de varias placas del laminador aún puede decir que no caben en la cama.

Código:

- **La política de repetidos de `addToast` (`uiSlice.ts`)** cabe como función pura en `toastCenter.ts`.
- **Aviso de cama:** decidir cuándo callar fuera de `importModelFiles`; separar medida y formato en `exceededSize`; mover `outsideOwnBed` a un módulo neutro; dar medidas también con placas.
- **`connectorCheckSlice.test.ts` («una ráfaga larga…») depende del reloj** y falló una vez con el equipo cargado.
- **Una caída de la pestaña sin explicar** («Target crashed») en la evaluación funcional, al crear una caja tras varias escenas con placas. No se repitió; anotada por si reaparece.

### Cambio de nombre a Kongroth: lo que quedó fuera (31-dic)

De las dos evaluaciones. Ninguno bloquea; el código no se tocó después de las notas.

- **Una variable antigua escrita en minúsculas no se reconoce (baja, seguridad).** En Windows da lo mismo `kura_bridge_read_only` que `KURA_BRIDGE_READ_ONLY`, pero `mcp-server/src/renamed.ts` solo mira las mayúsculas: el servidor arranca sin aviso y sin solo lectura. Pasa igual si la variable nueva existe vacía. Se arregla comparando sin distinguir mayúsculas y tratando lo vacío como ausente, con sus dos pruebas.
- **Comentarios con el sentido invertido por el reemplazo.** Dicen `.kongroth` donde corresponde `.kura`: `projectFiles.ts:52`, `documentSlice.ts:181`, `:258` y `:334`, `projectRecoveryStorage.ts:4`, `recoveryDraftStore.ts:7` y `:163`. En Rust, `validate_project_file` y `recent_projects.rs` nombran una sola extensión y valen las dos.
- **El proyecto del doble clic podría perderse sin aviso (leído, sin comprobar).** `useStartupProject.ts` lo da por pedido antes de abrirlo; si en ese instante no se puede cambiar de documento, no reintenta.
- **Sin prueba propia:** `useStartupProject`, `dialog_extensions` (Rust) y la salida con código 1 del servidor MCP con variables antiguas, que se comprobó a mano.
- **Con `/S`, el instalador `.exe` podría quitar un MSI de Kongroth diciendo «Kurra Studio» (leído, sin comprobar),** y no mira si está abierto: los dos nombres comparten el código de actualización.
- **El aviso al soltar un archivo inválido no nombra `.kura`.**
- **Detalles de código:** el `0.19` sin explicar de `creationOperations.ts`; nombre y versión a mano en `mcp-server/src/index.ts`; `startup_project.rs` repite la canonicalización de `project_files.rs`.
- **`qa6-ui` («solo mitad positiva») puede exportar antes de que termine el corte** con el equipo cargado: espera «1 objs», que ya se leía antes de cortar. Sola pasa.
