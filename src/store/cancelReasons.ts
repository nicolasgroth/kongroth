/**
 * @file src/store/cancelReasons.ts
 * @description Motivos (claves i18n) por los que el cuadro de operación apaga Cancelar en un tramo
 * (`BusyProgress.cancelBlocked`): escribir un archivo (guardar y exportar), colocar un resultado (Corte) y armar la escena
 * de un proyecto (Abrir).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

/** Se está escribiendo un archivo: cortar a medias lo dejaría roto. */
export const WRITE_BLOCKED_REASON = 'progress.blocked.write';
/** El resultado ya está listo y se está colocando en la escena: cortar ahí dejaría piezas a medias. */
export const APPLY_BLOCKED_REASON = 'progress.blocked.apply';
/** El proyecto leído reemplaza al anterior: cortar ahí dejaría una mezcla de los dos. */
export const SCENE_BLOCKED_REASON = 'progress.blocked.scene';
