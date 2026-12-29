<!--
 * @file docs/diseno/VISOR_BAJO_DEMANDA.md
 * @description Diseño breve: que el visor 3D deje de dibujar cuando nada cambia, sin que la pantalla se quede atrás.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# El visor dibuja solo cuando algo cambia

Estado: **propuesta, espera la aprobación del autor.** Consulta 66 (opción A). Carril funcional. Basta con responder «apruebo, 1A, 2A y 3A» (decisiones al final).

## El problema

El visor vuelve a dibujar la escena completa todo el tiempo, aunque nadie toque nada. Con una buena tarjeta gráfica casi no se nota. Sin ella, cada dibujo tarda más de un segundo con un modelo de 95 piezas, y mientras tanto la app no responde.

Codex lo midió con `llaveros.3mf` ([Foco 31](#de-dónde-salen-las-cifras)), abriendo el menú de Importar con la escena quieta:

| Equipo | Dibujando siempre (inicio / final) | Sin dibujar en reposo |
|---|---|---|
| Sin tarjeta gráfica (simulado) | 2,80 s / 2,06 s | 0,01 s (peor caso: 0,32 s) |
| Con GTX 1080 Ti | 0,019 s / 0,020 s | 0,004 s |

**Qué esperar:** el cambio es grande en equipos sin tarjeta; en el tuyo probablemente no lo notes. No acelera la importación, y girar un modelo pesado sin tarjeta seguirá lento.

**El riesgo es el contrario:** que algo cambie y la pantalla siga mostrando lo anterior. Codex ya lo vio: al apagar el dibujo continuo sin más, la tecla 1 dejó la cámara inmóvil en 4 de 4 intentos.

## Qué se propone

**El visor se duerme solo y ante la duda despierta.** Cuatro reglas:

1. **Mientras pasa algo, dibuja seguido, como hoy.** Después sigue medio segundo más, con un mínimo de dos dibujos, y descansa.
2. **Lo despierta:** cualquier cambio en los datos de la app (interfaz, atajos, asistente o MCP); apretar, arrastrar, soltar o usar la rueda sobre el visor; cambiar de tamaño; volver a la ventana; y que el equipo recupere la tarjeta gráfica.
3. **Lo que cambia la imagen por un camino propio avisa.** Son los casos marcados «Se congela» en el inventario. Todos usan un único aviso, en un solo archivo.
4. **Las excepciones se anotan, no los permisos.** Un dato nuevo que nadie consideró despierta el visor. Solo no lo despiertan los que se listan a mano: el reloj de tiempo trabajado, que escribe cada 15 s, y los porcentajes de avance.

Si algo falla, lo normal es que dibuje de más. Mover el ratón sin apretar, escribir en un campo o abrir un menú no despiertan el visor por sí solos: si lo hicieran, un equipo lento perdería la mejora.

| | A favor | En contra |
|---|---|---|
| **A. Mixto (recomendada)** | Un olvido casi siempre queda tapado por el medio segundo extra. Conserva las animaciones | Tras cada acción, un equipo lento hace al menos dos dibujos |
| **B. Bajo demanda puro** | El menor gasto posible | Cada olvido congela algo; el inventario ya muestra once lugares. El cubo de vistas saltaría sin animación tras un rato quieto |
| **C. Dejarlo como está** | Sin riesgo | Sigue lento sin tarjeta gráfica |

## Inventario: qué cambia la imagen hoy

Leído en el código de `main` (`ca771780`), sin ejecutarlo. La última columna dice qué pasaría con bajo demanda puro. **Sola:** se actualiza sin ayuda, porque React Three Fiber (R3F, la biblioteca del visor) pide un dibujo cada vez que React cambia algo de la escena. Rutas desde `src/components/`, salvo que se indique otra.

| N.º | Qué cambia | Dónde | ¿Se actualiza? |
|---|---|---|---|
| 1 | Movimiento de cámara: vistas 1, 2, 3 y 7, F, encuadre al crear o importar | `viewport/CameraController.tsx:113` lo guarda, `:168` (`useFrame`) lo avanza | **Se congela** (medido por Codex) |
| 2 | Pieza nueva que crece de 78 % a 100 % | `viewport/SceneMeshItem.tsx:87` (`useFrame`) | **Se congela** con la pieza dibujada más chica |
| 3 | Pintar: el color bajo el pincel durante el trazo | `viewport/livePaintStroke.ts:48` → `src/engine/paintColorAttribute.ts:101` | **Se congela** hasta soltar |
| 4 | Círculo del pincel: posición, ocultar, radio con `[` y `]` | `viewport/PaintBrushCursor.tsx:28`, `:37` y `:54` (`useFrame`) | **Se congela** |
| 5 | Barra flotante: reaparece 180 ms después de soltar | `viewport/FloatingBarTracker.tsx:87` (reloj), `:126` (`useFrame`) | **Se congela** oculta |
| 6 | Barra flotante recién montada, o que cambia de tamaño o de pie | `viewport/floatingBarBridge.ts:24`, `:33` y `:39` | **Se congela** oculta o mal puesta |
| 7 | Aviso de piezas fuera de vista al abrir o cerrar un panel (mira cada 250 ms) | `viewport/OffscreenPiecesTracker.tsx:28` (`useFrame`) | **Se congela** |
| 8 | Rótulos de Dividir: mostrarlos, cambiar texto o idioma. Quedan ocultos hasta el dibujo siguiente | `split/SplitLabelLayer.tsx:65` y `:109` (`useFrame`) | **Se congela** sin rótulos |
| 9 | Dividir por zonas: colores al unir o editar zonas ya detectadas | `modules/splitZones/SplitZonesLayer.tsx:62-65` | **Se congela** con los colores anteriores |
| 10 | Captura para MCP: dibuja la escena sin el cubo de vistas y la deja así | `viewport/ViewportCaptureRegistrar.tsx:20` | **Se congela** sin cubo |
| 11 | El equipo pierde y recupera la tarjeta gráfica | Nadie pide dibujar en `src/` ni en R3F; three solo se reinicia | **Se congela** (en blanco) |
| 12 | Líneas punteadas de los planos de Dividir (el cálculo va después del cambio) | `split/SplitPlanPreview.tsx:62` | **A veces**, según el orden |
| 13 | Clic en el cubo de vistas | drei `GizmoHelper.js:60` y `:85` | Sola, pero **salta** tras un rato quieto: mide el tiempo desde el último dibujo |
| 14 | Cubo de vistas alineado con la cámara | drei `GizmoHelper.js:62` (`useFrame`) | Sola, gracias a un dibujo extra tras cada movimiento |
| 15 | Vista de corte: mover, inclinar, «Invertir lado» | `viewport/useSectionClipPlane.ts:41-42` (cambia el plano directamente) | Sola, **por casualidad**: las piezas se rehacen en cada cambio. Si alguien optimiza eso, «Invertir» se congela |
| 16 | Recolorear o deshacer pintura | `viewport/SceneMeshItem.tsx:117` | Sola, **por casualidad** (igual que 15) |
| 17 | Girar, acercar, desplazar e inercia de la cámara | drei `OrbitControls.js:29` y `:41`; `viewport/SceneContent.tsx:337` | Sola |
| 18 | Vistas con «reducir movimiento» activado | `viewport/CameraController.tsx:103-111` | Sola, por el aviso de `OrbitControls` |
| 19 | Manipulador de mover, girar y escalar, y su resaltado | drei `TransformControls.js:67`; `viewport/SceneContent.tsx:287-329` | Sola |
| 20 | Manipulador de un grupo | `viewport/GroupTransformGizmo.tsx:46-50` y `:89` | Sola: el objeto que cambia pasa por el store |
| 21 | Arrastrar una pieza | `viewport/useDragMoveSelected.ts:165` y `:237` | Sola (store) |
| 22 | Animación de separar piezas | `split/SplitAssemblyControl.tsx:65-69` | Sola (store) |
| 23 | Fantasma de imán, torreta, colgar en muro y paso de cable | `src/store/addonHover.ts:66` | Sola (store) |
| 24 | Medir: punto, líneas y etiquetas | `measure/measurePointer.ts:52`, `measure/MeasureOverlay.tsx` | Sola |
| 25 | Etiquetas sobre la escena (`Html`) al mover la cámara o la pieza | drei `Html.js:219` (`useFrame`) | Sola |
| 26 | Sombra bajo las piezas | drei `ContactShadows.js:75` (`useFrame`); `viewport/SceneContent.tsx:178` y `:202` | Sola |
| 27 | Arrastrar planos de Corte y de Dividir | `viewport/LaserCutPreview.tsx:96`, `split/SplitPlanPreview.tsx:88` | Sola |
| 28 | Crear, borrar, ocultar, seleccionar, deshacer, vistas previas, camas, voladizos y resaltados | `viewport/SceneContent.tsx:199-249` | Sola |
| 29 | Idioma, tema y nombre de la cama | `viewport/SceneContent.tsx:350`, `viewport/PrinterBedOverlay.tsx:41` | Sola |
| 30 | Tamaño de la ventana, paneles y zoom del navegador | R3F: `setSize` y `setDpr` cambian su store | Sola |
| 31 | Cambios por MCP, asistente y recetas | `src/store/commandBus.ts` → store | Sola en la escena; con las fallas 1, 2 y 5 a 9 |

Son seis `useFrame` propios (1, 2, 4, 5, 7 y 8) y cinco de drei (`Hud.js:16`, que dibuja la escena y el cubo, no cambia nada por su cuenta). Hay un solo lienzo, en `Viewport3D.tsx:45`, compartido por Clásico y Foco.

## Cómo se comprueba que nada se congela

**La prueba nueva.** Después de cada acción espera a que el visor descanse y guarda la imagen, la barra flotante, los rótulos y el aviso de piezas fuera de vista. Luego obliga a dibujar de nuevo y compara. Si algo cambió, la pantalla estaba atrasada y la prueba falla. El visor ya conserva su última imagen (`preserveDrawingBuffer`), así que leerla no lo despierta.

**La prueba se prueba.** Con las reglas 1 a 3 desactivadas (bajo demanda puro) tiene que detectar los casos 1 a 10. Si no los ve, no sirve.

**Lista fija de acciones,** en Clásico y en Foco:

1. Cámara: vistas 1, 2, 3 y 7, F, clic en el cubo tras 5 s quieto, girar, acercar y desplazar; las vistas, también con «reducir movimiento».
2. Piezas: crear, importar, duplicar, borrar, ocultar, deshacer y rehacer; seleccionar desde el visor y desde la lista, y esperar la barra flotante.
3. Mover: arrastrar una pieza; mover, girar y escalar con el manipulador, una pieza y un grupo; cancelar con Escape.
4. Pintar: un trazo sin soltar, soltarlo, cambiar el radio y sacar el pincel de la pieza.
5. Herramientas: vista de corte (mover, inclinar, invertir); Dividir (planos, rótulos, separar piezas, zonas: detectar y unir); Medir; fantasma de imán y de torreta.
6. Entorno: abrir y cerrar paneles con piezas fuera de vista; cambiar tamaño, tema, idioma, cama y placa; perder y recuperar la tarjeta gráfica (se puede simular).
7. Por comando, sin tocar el ratón: crear, mover y capturar.

**Recorridos que ya existen.** Ninguno compara la pantalla con un dibujo forzado, y varios leen los datos de la escena y no la imagen: `dividir-zonas` pasaría aunque el caso 9 se congelara.

- *Miran la imagen y sirven tal cual:* `dividir-pintura` y `qa30-defectos-chicos` (vista de corte).
- *Necesitan que el visor siga dibujando.* Para la barra: `foco-accesibilidad`, `foco-inspector`, `qa25a-barra-flotante`, `qa25d-barra-flotante` y `ux8-avisos-barra`. Para los rótulos: `ux4-rotulos`, `ux7-dividir`, `qa25d-varios`, `qa25b-imanes-corte` y `reales-ui-dividir`.
- *Mueven la cámara por dentro:* 19 archivos. Todos llaman a `controls.update()`, que pide el dibujo, menos `ux7-encuadre`, que hay que corregir. `camaraQuieta` (`visor-helpers.ts`) cuenta cuadros del navegador, no del visor; debería seguir sirviendo.

## Primer paso del lote: medir

Esto no se puede saber leyendo, y se mide antes de cambiar el producto:

1. Si en `main` dos dibujos forzados seguidos dan la misma imagen exacta, con y sin tarjeta. Si no, se fija un margen antes de empezar.
2. Qué datos de la app cambian solos en 60 s de reposo, para completar las excepciones, y si medio segundo alcanza para las animaciones de los paneles.
3. Los tiempos de `main` ese mismo día, para comparar contra ellos.

## Criterios de aceptación (fijos)

1. En reposo, **cero dibujos**: en 1,2 s con tarjeta, en 5,5 s sin ella, y en 60 s con el reloj de tiempo trabajado corriendo.
2. Con tarjeta, descansa a más tardar 1 s después de terminar la última animación. Sin ella, tras no más de tres dibujos.
3. Nada congelado en la lista de acciones, en Clásico y Foco, con y sin tarjeta.
4. La misma prueba, en bajo demanda puro, detecta los casos 1 a 10.
5. Sin tarjeta y en reposo, abrir Importar con las 95 piezas: mediana de cuatro de 0,1 s o menos en la medida de la tabla inicial, y ninguna sobre 0,5 s.
6. Con tarjeta, ningún tiempo de Foco 31 empeora más de 10 % frente a `main` medido el mismo día, y al girar se dibuja al menos 95 % de los cuadros de `main`.
7. La imagen final de cada acción es igual a la de `main`, en Clásico y Foco, tema claro y oscuro, a 1024 px y escritorio.
8. La prueba de Codex pasa: 20 cambios de vista y 6 gestos, con regreso a cero.
9. El interruptor devuelve el dibujo continuo sin reiniciar.
10. Recorridos existentes en verde y consola sin errores.

## Reparto

- **Orquestador:** el cambio, la prueba nueva y los recorridos existentes. No toca `src/components/foco/`.
- **Codex:** repite Foco 31 y corre Foco 32 (`--exigir-reposo`, con tarjeta y con `--software`) sobre la rama, como prueba independiente. Hay que pedirle un ajuste: Foco 32 cuenta desde 800 ms después de llegar a la vista. Sin tarjeta un dibujo tarda cerca de 1,8 s, así que contaría el último dibujo legítimo y fallaría aunque todo esté bien. Conviene que espere primero a que no haya dibujos. Con tarjeta, los 2,3 s tras cada gesto quedan justos: inercia más medio segundo.

## Costo, impacto y riesgos

- **Costo estimado:** un lote de 3 a 4 horas, con dos evaluaciones y la vuelta de Codex. Tope: una ronda de corrección.
- **Archivos:** uno nuevo para el aviso, una línea en `Viewport3D.tsx` y en `SceneContent.tsx`, y los lugares de los casos 1 a 12. No cambian el motor, el `.kura` ni las herramientas MCP.
- **Riesgo principal:** una acción fuera de la lista que se congele. Lo reducen el medio segundo extra y la regla 4; no lo eliminan. Un clic en el visor la corrige. A futuro, quien cambie la escena sin pasar por React tiene que avisar y sumar su acción a la lista.
- **Si sale mal:** el interruptor vuelve a lo de hoy al instante. Si no cumple tras la ronda de corrección, se une apagado o no se une.
- **Fuera de este lote:** reutilizar la sombra entre dibujos. Codex midió 49,1 % menos triángulos por dibujo, sin demostrar igual ahorro de tiempo. Podría ayudar al girar en equipos lentos y va aparte.
- **Sin comprobar:** el programa instalado en Windows. Todas las cifras son del navegador.

## Decisiones del autor

1. **¿Cómo se hace?** **A:** mixto (recomendada). **B:** bajo demanda puro. **C:** dejarlo como está.
2. **¿Dónde va el interruptor?** **A:** visible en Ajustes, «Dibujar el visor siempre», apagado de fábrica; así, si ves algo raro, lo resuelves sin esperar otra versión (recomendada). **B:** oculto, solo para diagnóstico.
3. **¿Cómo se publica?** **A:** solo, en su propia versión preliminar; si algo se congela, sabremos por qué (recomendada). **B:** junto con otros lotes.

## De dónde salen las cifras

- Tiempos, sombras y tecla 1: `codex/foco-31-perfil-visor`, `docs/FOCO_31.md`. Medianas de cuatro vueltas; el tiempo va desde que se abre el menú hasta el segundo turno de dibujo del navegador. «Simulado» es SwiftShader, dibujo por software.
- Vistas y gestos: `codex/foco-32-qa-visor`, `docs/FOCO_32.md`. Bibliotecas: código instalado de R3F 9.8.2, drei 10.7.9, three 0.187.0 y three-stdlib 2.36.1.
- El medio segundo, los umbrales y las horas son propuestas de este diseño, no mediciones.
