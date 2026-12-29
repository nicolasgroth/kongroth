/**
 * @file src/components/viewport/viewportRest.ts
 * @description Cuenta de cuándo descansa el visor (docs/diseno/VISOR_BAJO_DEMANDA.md): tras el último cambio sigue dibujando medio
 * segundo y al menos dos veces. No sabe de React ni de la escena; `ViewportWake` le avisa y le obedece.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

/** Tiempo que sigue dibujando después del último cambio: cubre las animaciones de los paneles y los efectos tardíos. */
export const AWAKE_MS = 500;
/** Donde un solo dibujo tarda más que ese tiempo, igual hace dos: el segundo muestra lo que el primero dejó calculado. */
export const MIN_DRAWS = 2;

export class ViewportRest {
  private until = 0;
  private draws = 0;
  /** El próximo dibujo lo pidió el propio visor para seguir despierto. */
  private asked = false;
  private paused = true;

  /** El último dibujo dejó el visor descansando y todavía no hay otro. */
  get resting(): boolean {
    return this.paused;
  }

  /** Algo cambió: pide un dibujo y vuelve a contar. */
  wake(now: number): void {
    this.until = now + AWAKE_MS;
    this.draws = MIN_DRAWS;
    this.asked = true;
  }

  /** El visor dibuja ahora: ¿hace falta otro dibujo? Uno que no pidió nadie de aquí significa que la escena cambió. */
  drawing(now: number): boolean {
    if (!this.asked) this.wake(now);
    this.draws -= 1;
    this.asked = this.draws > 0 || now < this.until;
    this.paused = !this.asked;
    return this.asked;
  }
}
