<!--
 * @file docs/FOCO_27.md
 * @description Tarjeta accesible y avisos a 1280 px
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
-->
# Foco 27 · Tarjeta accesible y avisos a 1280 px

27 de diciembre de 2026 · codex/foco-27-accesibilidad · Base `13cf5adf` (0.6.4)

## Cambios y evidencia

- Al pulsar M, la tarjeta muestra un contorno de teclado. El contador anuncia su función y la pieza, y el lápiz incluye el nombre y F2. Una pieza bloqueada pierde el atajo y anuncia el bloqueo. Se reutilizan los textos ya traducidos. El comentario y la prueba de Uniones dicen «Ver detalle» como la interfaz.
- En la reproducción de Proyecto se partió de la tarjeta visible. Al pulsar Esc se recuperaron la tarjeta y el foco en Proyecto sin crear historial. Si el inspector estaba abierto antes, se respeta esa preferencia. El recorrido de teclado de Foco 24 comprueba esa segunda ruta. No se forzó el cierre de un inspector que el usuario dejó abierto.
- Con la cámara centrada no se reprodujo el roce. A 1280 × 720, al elevar cámara y objetivo 50 y 55 unidades, los avisos largos invadieron respectivamente 7 y 22 px de la barra. La prueba fija 52 y conserva la geometría. Ahora la pila se apoya en la altura medida del pie de Foco también por encima de 1240 px. La altura máxima descuenta el espacio adicional cuando se expande Consejo. No se modificó el posicionamiento en Clásico.

El QA independiente señaló que con Consejo expandido había que reservar 62 px más y verificar el bloqueo de pieza. Se incorporaron ambos controles. Pasaron 4/4 recorridos de `e2e/foco-accesibilidad.spec.ts`, incluidos dos avisos cortos, dos largos y el Consejo expandido a 1280 × 640. Las pruebas miden la geometría y comprueban qué elemento recibe el clic en los botones.

Evaluación interna sobre 100 (funcionalidad, usabilidad, diseño, código y comentarios, en orden) de **98, 98, 97, 96 y 97**. La medida del pie cubre el caso reproducido. No se verificaron todas las posiciones de cámara o anchuras, ni un lector de pantalla físico. La detección dinámica de colisiones del componente compartido sigue excluyendo Foco. Falta la evaluación externa.
