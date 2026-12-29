/**
 * @file src/store/viewportWake.ts
 * @description Único aviso para que el visor 3D vuelva a dibujar (`wakeViewport`), y el `create` de los almacenes de la app,
 * que lo da solo ante cualquier cambio de datos. El visor descansa cuando nada cambia (docs/diseno/VISOR_BAJO_DEMANDA.md):
 * quien cambie la imagen sin pasar por un almacén ni por React avisa aquí y suma su acción a `e2e/visor-al-dia.spec.ts`.
 * Las excepciones se anotan, no los permisos: un dato nuevo despierta el visor salvo que esté en `QUIET_KEYS`.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { create as createStore, type StateCreator, type StoreApi } from 'zustand';

let wake: (() => void) | null = null;

/** El visor montado se anota aquí; con `null` los avisos no hacen nada. */
export function connectViewport(listener: (() => void) | null): void {
  wake = listener;
}

/** Algo que se ve en el visor cambió: dibuja ahora y sigue medio segundo más. Se puede llamar en cada cuadro. */
export function wakeViewport(): void {
  wake?.();
}

/** El avance cambia muchas veces por segundo y no se ve en la escena; empezar y terminar una operación sí despierta. */
const onlyProgress = (before: unknown, after: unknown): boolean => before != null && after != null;

/** Datos que cambian solos y no se ven en el visor: clave → ¿este cambio se calla? */
const QUIET_KEYS: Readonly<Record<string, (before: unknown, after: unknown) => boolean>> = {
  // Reloj de tiempo trabajado: escribe cada 15 s.
  projectWorkSeconds: () => true,
  // Lo escrito en «Buscar objeto…»: solo filtra la lista de escena.
  sceneFilter: () => true,
  busyProgress: onlyProgress,
  backgroundProgress: onlyProgress,
};

/** ¿Cambió algún dato que no esté entre las excepciones? */
export function changesViewport(before: object, after: object): boolean {
  const [a, b] = [before as Record<string, unknown>, after as Record<string, unknown>];
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!Object.is(a[key], b[key]) && !QUIET_KEYS[key]?.(a[key], b[key])) return true;
  }
  return false;
}

/** Despierta el visor con cada cambio del almacén. Devuelve cómo dejar de hacerlo. */
export function watchStore<T extends object>(store: Pick<StoreApi<T>, 'subscribe'>): () => void {
  return store.subscribe((after, before) => {
    if (changesViewport(before, after)) wakeViewport();
  });
}

function createAwake(initializer: StateCreator<object>) {
  const store = createStore(initializer);
  watchStore(store);
  return store;
}

/** `create` de zustand para los almacenes de la app: igual en todo, y además cada cambio de datos despierta el visor. */
export const create = ((initializer?: StateCreator<object>) =>
  (initializer ? createAwake(initializer) : createAwake)) as typeof createStore;
