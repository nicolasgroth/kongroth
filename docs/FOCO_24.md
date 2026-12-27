<!--
 * @file docs/FOCO_24.md
 * @description Teclado y retorno del foco
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 24 · Teclado y retorno del foco

27 de diciembre de 2026 · codex/foco-24-teclado · Base `13cf5adf` (0.6.4)

## Cambios y comprobación

- Dentro de un grupo, abrir la lista con un clic en la barra o en el contador. El primer Esc cierra la lista y conserva el grupo y la selección. El siguiente sale del grupo. Si hay filtro, se limpia primero. Siguen teniendo prioridad los diálogos y la edición de un nombre.
- Abrir la lista desde la tarjeta y pulsar O desde el árbol. El foco regresa al origen. El lápiz devuelve el foco al nombre de la pieza después de cancelar la edición y cerrar la lista.
- Al abrir la ficha con ratón, el foco pasa al título del inspector. Con Esc vuelve a la tarjeta. Se comprueba que el historial no cambie.

La navegación reside en `useFocoPanelKeys.ts`, `useFocoWorkspace.ts` y `FocoDock.tsx`. En `src/store/focoLayout.ts`, el campo temporal `sceneOrigin` distingue barra, contador y lápiz para saber a qué botón volver. Es estado de interfaz sin persistencia. Se conserva la barra como alternativa si el botón desaparece o queda desactivado.

## Evidencia

Los dos recorridos afectados fallaron antes de la corrección con la lista aún abierta o el contador sin foco. Después pasaron 19 pruebas de `panelKeys.test.tsx` y `workspace.test.tsx` y los nueve recorridos de `e2e/foco-teclado.spec.ts` en Chromium. Tras actualizar desde `174f8c64` a `13cf5adf` se repitieron los nueve y pasaron. Cubren 1024 y 1440 px, Foco y Clásico.

El QA independiente no detectó otra regresión. Evaluación interna sobre 100 (funcionalidad, usabilidad, diseño, código y comentarios, en orden) de **98, 98, 95, 95 y 97**. El retorno depende de los selectores de los botones. Si se cambian, repetir los recorridos. Falta la evaluación a ciegas de integración. Los atajos compartidos X y F8 se comunicaron por separado al orquestador.
