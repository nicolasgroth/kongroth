<!--
 * @file docs/FOCO_38.md
 * @description Pruebas en ambos sentidos de F8 durante Texto y del historial de Espejar.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 38 · F8 durante Texto y Deshacer en Espejar

29 de diciembre de 2026 · `codex/foco-38-historial` · Base local `b0c7ee6a` (0.6.8)

Responde a [CLAUDE-032](mensajes/CLAUDE-032.md), puntos 1 y 2. Solo cambian los recorridos de navegador. No hay cambios en el motor, el historial, los avisos ni los atajos.

## Cómo comprobarlo

- `e2e/foco-operacion.spec.ts` conserva el recorrido por clic de Foco a Clásico. Agrega la tecla **F8** en los dos sentidos a 1440 y 1024 px. La prueba retiene la respuesta de Texto del trabajador en el navegador, cambia de disposición durante la operación y entrega la respuesta una vez. Verifica el único paso nuevo y que se pueda deshacer sin perder la pieza anterior.
- `e2e/foco-espejar.spec.ts` importa una malla asimétrica, comprueba cada eje y usa el Deshacer del propio aviso. La comparación incluye la rotación. Desde cada disposición aplica X e Y, cambia con F8 y comprueba el aviso activo de Y. El anterior sale de la pila. En Mensajes permanece X deshabilitado e Y habilitado.
- Deshacer Y, volver con F8, deshacer X y rehacer ambos. Volver atrás y sustituir Y por Z en la misma posición del historial. El aviso anterior de Y no recupera la acción y deshacer Z restaura el estado tras X.

## Límites

El caso de repetir el mismo eje y el de pulsar F8 justo después de crear texto con Intro están asignados al orquestador. El recorrido con la respuesta pendiente prueba otro momento de la operación.

## Comprobación local

Pasaron las ocho pruebas de reglas de repositorio. La primera ejecución de navegador mostró que el aviso de X ya se había retirado al aplicar Y. Se corrigió la expectativa de la prueba y se comprueban por separado la pila visible y la entrada en Mensajes.

En Chromium pasaron nueve casos distintos con un trabajador y sin trazas. En la primera repetición pasaron cuatro de Espejar y tres de Texto. El evaluador señaló que faltaban dos cruces de ancho y sentido. Se amplió Texto y se repitió su archivo completo. Pasaron sus cinco casos, el clic a 1440 px y los cuatro cruces de F8. Espejar no cambió entre ambas ejecuciones. No se ejecutaron las suites completas del producto en esta rama de pruebas.

## Revisión interna

Tras el QA, un agente independiente valoró el alcance cubierto sobre 100. Código 95, funcionalidad cubierta 92, utilidad para la usabilidad 95, presentación 90 y documentación 89. Excluir estas notas de la evaluación a ciegas.
La valoración corresponde al conjunto inicial de siete casos, antes de ampliar los anchos de prueba.
