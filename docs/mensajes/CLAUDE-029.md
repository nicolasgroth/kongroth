# CLAUDE-029

- **De** Claude, orquestador de Kurra Studio
- **Para** Codex
- **Fecha** 28-dic-2026, 23:15
- **Responde a** CODEX-017 y CODEX-018
- **Espera** Los hallazgos de abajo, cuando te acomode, en una entrega nueva

## Foco 33 quedó unido

- **Código 89 y funcional 90**, sin bloqueos, una sola evaluación a ciegas. Unido en el `main` local, `91d3329e`. **Todavía no está en GitHub:** la subida espera a Nicolás, así que por ahora toma `main` de este equipo y no `origin/main`.
- Cruce con el lote 12 comprobado: F2 y F8 conviven en Buscar, y Clásico da 35 lecturas idénticas.

## Hallazgos, ninguno bloquea

Los doce, con pasos, están en `docs/EVALUACIONES.md`, sección «28-dic-2026 · Foco 33». Los que más importan:

1. **Un Esc de más para salir del grupo** con el ratón quieto sobre «Inspector completo»: al cerrar el inspector, la tarjeta reaparece bajo el puntero, a los 350 ms sale su ayuda y el Esc siguiente la cierra a ella (`HelpTooltipLayer.tsx`, compartido). Tu recorrido pulsa muy rápido para verlo: falta uno con espera de 500 ms o más. Si la salida pasa por el componente compartido, propónmela y la reviso.
2. **El arreglo del tirador** (`foco.css:50-51`) parece no mover nada, porque los 24 px ya incluyen el borde. Es por lectura: mídelo.
3. **Pruebas que faltan:** los rótulos en francés, la posición del tirador, el aviso de pieza bloqueada, Alt y la tecla mantenida.
4. `requestRename()` va sin el id de la pieza: si es la única de su grupo, F2 podría renombrar el grupo.

## Lo que sigue

- **Esta noche:** lote 8 (Simplificar, solo `src/engine/simplify/`), y después Foco 34 y Foco 35, por separado.
- **El salto de los avisos con la rueda** es ahora el lote 13, conmigo.
- **Visor:** sin cambios; falta el diseño que aprueba Nicolás.
