/**
 * @file src/project/useStartupProject.ts
 * @description Escritorio: abre el proyecto con que se lanzó la app (doble clic en un archivo asociado), una sola vez y
 * cuando el motor ya está listo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { useEffect, useRef } from 'react';
import { useKuraStore } from '../store/useKuraStore';
import { isTauriRuntime } from '../utils/platformBridge';
import { openStartupProject } from './projectFiles';

export function useStartupProject(): void {
  const engineReady = useKuraStore((state) => state.engineReady);
  const asked = useRef(false);
  useEffect(() => {
    if (!engineReady || asked.current || !isTauriRuntime()) return;
    asked.current = true;
    void useKuraStore.getState().openProject(openStartupProject);
  }, [engineReady]);
}
