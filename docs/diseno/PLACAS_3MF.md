<!--
 * @file docs/diseno/PLACAS_3MF.md
 * @description Diseño corto: que un 3MF con varias placas llegue con sus placas al laminador, o que Kongroth avise antes de exportarlo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# 3MF: que las placas lleguen al laminador

Estado: **aprobado por el autor el 29-dic-2026, con la opción A en las tres decisiones** (consulta 73). Antes de programar falta que el autor abra el archivo de «Para que lo abras» y vea dos placas. Responde al punto «Las placas no llegan al laminador del autor» del lote 5. Carril funcional.

## El problema

Abriste `2-dos-placas-con-colores.3mf` en Elegoo Slicer: figuras y colores bien, pero una sola placa en vez de dos.

**La muestra se exportó sin el perfil de tu impresora.** Kongroth ya sabe entregar las placas: lo probaste el 26-nov (30 variantes) y el 17-dic (dos bandejas). Para eso hay que cargar una vez un proyecto guardado desde el laminador, en Exportar › 3MF › Laminador. La muestra del lote 5 se hizo sin ese paso, igual que las del 16-dic.

El defecto del producto es otro: **Kongroth exporta igual y no avisa al terminar**. Solo lo dice un texto de ayuda en el diálogo. Si se nos pasó dos veces a nosotros, le va a pasar a cualquiera.

## La causa, con evidencia

Leí el código publicado de ElegooSlicer 1.5.3.5, OrcaSlicer 2.5.5 y Bambu Studio 2.9.2.65.

| Causa | Certeza |
|---|---|
| **1. Falta el perfil.** Sin `Metadata/project_settings.config`, ElegooSlicer carga solo la geometría y descarta las placas, aunque estén bien escritas | Demostrada |
| **2. Cama distinta.** Si la cama de Kongroth no mide lo mismo que la del perfil, las piezas llegan corridas o fuera de su placa. No es tu caso: las dos son de 256 | Demostrada en el código; sin ver en un laminador |
| **3. Bambu Studio** ignora el perfil si el archivo no dice que lo hizo Bambu Studio. Hoy nuestro 3MF abre ahí en una sola placa, con o sin perfil | Demostrada en el código; sin ver en el programa |

**Dónde se decide:**
- **Causa 1:** `Plater.cpp`, `Plater::priv::load_files`. Con archivos de otros programas y sin perfil, apaga la carga del proyecto (líneas 6331 a 6337 en ElegooSlicer; 9380 a 9384 en OrcaSlicer). Las placas se crean solo si sigue encendida (6389 a 6404; 9437 en adelante).
- **Causa 2:** `PartPlate.cpp`, `reload_all_objects` (5283) y `compute_shape_position`. La placa de cada pieza sale de **su posición**, no de la lista del archivo. El paso entre placas es 1,2 veces la cama de la impresora del perfil.
- **Causa 3:** `bbs_3mf.cpp` de Bambu Studio (2270 a 2281 y 4626 a 4633).

**Comparación con archivos reales.** Revisé los 12 `.3mf` de `.eval-tmp/modelos`; 4 traen varias placas.

| | `llaveros` (2 placas) | `Nero` (3), `DAFFY` (4), `AT-AT` (6) | Nuestra muestra |
|---|---|---|---|
| Lista de placas y piezas | Sí | Sí | Sí, igual |
| Piezas ubicadas en la celda de su placa | 60 de 60 | 11, 19 y 13: todas | 4 de 4 |
| Perfil (`project_settings.config`) | Sí | Sí | **No** |
| Programa que lo generó | ElegooSlicer | ElegooSlicer | Kurra Studio |
| Miniaturas y `slice_info.config` | Sí | Sí | No; no deciden las placas |

`pack_fidget_NG.3mf` trae una sola placa. `1-seleccion-bandeja-2-de-llaveros.3mf` tampoco lleva perfil, y abrió bien porque es de una placa.

**Prueba.** Rehíce el proyecto con el exportador actual. Sin perfil, los cinco archivos del paquete salen idénticos a los de tu muestra. Con el perfil de `llaveros.3mf` se agrega solo el que falta, y los otros cinco no cambian.

## Para que lo abras

`.eval-tmp/placas-3mf-diseno/1-dos-placas-con-perfil-de-tu-impresora.3mf`: el mismo proyecto, con el perfil de tu Centauri Carbon 2 (boquilla 0,4).

- Si el laminador pregunta, elige cargar **el archivo completo** (*Load Whole File*). Con *Load Model Only* se pierden las placas.
- Deberías ver «Placa 1» (roja y azul) y «Segunda placa» (verde y amarilla), con las piezas centradas.
- Si aparece una sola placa, hay otra causa y este diseño se detiene.

Kongroth lo reabre con sus dos placas, nombres y colores. **No tengo un laminador: que abra bien está por comprobar.** Hay una sola variante porque hay una sola causa en tu archivo.

## Qué se propone

1. **Avisar antes de exportar.** Con piezas en dos o más placas, un solo 3MF y sin perfil, el diálogo dice: «El laminador abrirá todo en una sola placa». Al lado van dos salidas: cargar el perfil o exportar un archivo por placa.
2. **Ofrecer el perfil que ya pasó por Kongroth.** Si importaste un proyecto de tu laminador, el diálogo ofrece usar ese perfil y nombra la impresora. Nunca lo toma solo: un archivo bajado de internet trae la impresora de otra persona (decisión 1).
3. **Avisar también al terminar.** Si se exporta igual, el aviso final lo repite. La herramienta MCP lo devuelve como advertencia, con la app y sin ella.
4. **Ubicar las placas según la cama del perfil.** Del proyecto de ejemplo se lee un dato más, el tamaño de la cama, y con él se calcula el paso entre placas (decisión 2). Si la cama no es un rectángulo con origen en cero, no se usa y se avisa.
5. **Decir la verdad por programa.** La interfaz, la guía y `docs/MCP.md` dejan de prometer placas en Bambu Studio (decisión 3).
6. **Las muestras para ti llevan perfil.** Una prueba falla si una muestra con varias placas sale sin él.

Sin perfil, el archivo sigue siendo el mismo de hoy, byte a byte. De tu laminador se siguen tomando solo nombres de perfil, más la cama: ningún parámetro de impresión ni dato de conexión.

**Lo que se descartó:**
- **Un perfil inventado, solo con colores y cama.** Según el código, el laminador crea una impresora genérica y la deja elegida en lugar de la tuya.
- **Una tabla propia de nombres de perfil.** Obliga a suponer la boquilla y a seguir cada versión de cada laminador.
- **El modo «publicado» de OrcaSlicer 2.5.** Trae valores sin reemplazar tu impresora, pero ElegooSlicer 1.5.3.5 no lo tiene.

## Qué cambia en cada programa

| Programa | Hoy | Con la propuesta |
|---|---|---|
| Elegoo Slicer | Placas solo con perfil | Igual, y Kongroth avisa si falta |
| OrcaSlicer | La misma regla en el código de 2.5.5 | Igual |
| Bambu Studio | Una sola placa, según el código | Igual; Kongroth lo dice y sugiere un archivo por placa |
| PrusaSlicer 2.9.8 | Su lector no usa esta lista de placas | Sin cambio. No se sabe cómo reparte piezas tan separadas |
| Cura 5.14.1 | Su lector no usa esta lista de placas | Sin cambio. No se probó |

## Criterios de aceptación (fijos)

1. Con dos o más placas, un solo 3MF y sin perfil, el aviso aparece antes de exportar y también al terminar. Con una placa, con perfil o con un archivo por placa, no aparece.
2. Con perfil, el paquete lleva la lista de placas, el perfil y cada pieza en la celda de su placa, con 1, 2, 3, 5 y 10 placas, incluida una vacía.
3. Con cama de Kongroth de 180, 220, 256 y 300 y perfil de 256, toda pieza que cabe queda en su placa y a la misma distancia del centro (error de hasta 0,01 mm).
4. Sin perfil, o con camas iguales, el 3MF sale byte a byte como en `main`.
5. Importar `llaveros.3mf` y exportar con dos placas ofrece su perfil con el nombre de la impresora. Si no se acepta, no se usa ni se guarda.
6. Del proyecto de ejemplo salen solo los seis nombres y la cama: una prueba con claves de conexión y de impresión comprueba que no pasa ninguna otra.
7. Un perfil guardado antes de este cambio sigue sirviendo, con la ubicación de hoy.
8. Kongroth reabre cada archivo con sus placas, nombres, colores y posiciones.
9. `kongroth_export_3mf` devuelve la advertencia con la app y sin ella.
10. Textos en los 6 idiomas, y ninguno promete placas en Bambu Studio.
11. Abres en Elegoo Slicer un archivo hecho con la app y ves sus placas. Lo compruebas tú: aquí nadie puede.

## Costo, impacto y riesgos

- **Costo:** un lote de unas 2 horas, con dos evaluaciones. Tope: una ronda de corrección.
- **Archivos:** `slicerProjectSample.ts`, `threeMfExport.ts`, `plateExportFlow.ts`, `modelIoActions.ts`, `exportCommands.ts`, `headlessExport.ts`, `SlicerProjectSection.tsx`, los textos, `docs/guia/exportar.md`, `docs/guia/placas.md` y `docs/MCP.md`. No toca el formato `.kongroth`.
- **Pruebas que toca:** `threeMfSlicerPlates`, `threeMfSlicerProject`, `slicerProjectSample`, `slicerProjectExport.store`, `SlicerProjectSection`, `ExportDialogPlates` y `headlessEquivalence`.
- **Recorridos que toca:** `qa25e-exportar-placas`, `qa26-laminador-3mf` y `capturas-exportar-placas`.
- **Riesgo: perfil no instalado.** Si el laminador no tiene esa impresora, crea una genérica con cama de 200 mm y las placas quedan corridas. Por eso el diálogo nombra la impresora.
- **Riesgo: pieza que no cabe.** Con una cama del perfil más chica que la de Kongroth, puede quedar fuera. El aviso de «fuera de la cama» pasa a medir contra la del perfil.
- **Riesgo: otra versión del laminador.** Las reglas se leyeron en las versiones indicadas y pueden cambiar.
- **Licencias:** los tres laminadores son AGPL-3.0. Solo se leyó cómo deciden; no se copió código ni se suma ninguna librería.

## Decisiones que te tocan

**1. ¿De dónde sale el perfil si no lo has cargado?**
- **A (recomendada):** Kongroth avisa y ofrece el del proyecto que importaste, con el nombre de la impresora. Lo aceptas con un clic.
- **B:** solo avisa, y lo cargas a mano como hoy.
- **C:** lo toma solo, sin preguntar. Es lo más cómodo, pero puede cambiarte la impresora si el archivo era de otra persona.

**2. Si la cama de Kongroth y la del perfil no miden lo mismo, ¿qué hace?**
- **A (recomendada):** ubica las placas según la cama del perfil. Sin esto, con una cama de 180 y un perfil de 256, 4 de 10 piezas caen fuera de su placa en un cálculo con 5 placas.
- **B:** exporta como hoy y avisa.
- **C:** no exporta hasta que elijas la misma impresora en Kongroth.

**3. ¿Qué hacemos con Bambu Studio?**
- **A (recomendada):** decirlo claro y sugerir un archivo por placa.
- **B:** firmar el archivo como si lo hubiera hecho Bambu Studio. Podría abrir con placas, sin comprobar, pero contradice tu decisión del 26-nov de firmar siempre como Kurra Studio.
- **C:** dejar los textos como están, aunque prometen algo que no ocurre.
