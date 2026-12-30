/**
 * @file src/store/viewportLoopPrefs.ts
 * @description Preferencia «Dibujar el visor siempre» (apagada de fábrica; se guarda en este equipo, no en el proyecto).
 * Apagada, el visor descansa cuando nada cambia; encendida, dibuja en cada cuadro como antes. Se aplica sin reiniciar.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { readStorage, writeStorage } from './preferencesStorage';
import { create } from './viewportWake';

export const STORAGE_VIEWPORT_ALWAYS_KEY = 'kura3d-viewport-always-draw';

interface ViewportLoopPrefs {
  always: boolean;
  setAlways: (always: boolean) => void;
}

export const useViewportLoopPrefs = create<ViewportLoopPrefs>((set) => ({
  always: readStorage(STORAGE_VIEWPORT_ALWAYS_KEY) === '1',
  setAlways: (always) => {
    writeStorage(STORAGE_VIEWPORT_ALWAYS_KEY, always ? '1' : null);
    set({ always });
  },
}));
