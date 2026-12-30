/**
 * @file src/store/viewportWake.test.ts
 * @description Aviso de dibujo del visor: cualquier dato nuevo lo despierta, salvo el reloj de tiempo trabajado y los
 * porcentajes de avance; y ningún almacén de la app se crea sin ese aviso.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useKuraStore } from './useKuraStore';
import { connectViewport, create, wakeViewport } from './viewportWake';

const wake = vi.fn();
beforeEach(() => {
  wake.mockClear();
  connectViewport(wake);
});
afterEach(() => connectViewport(null));

it('sin visor montado, avisar no hace nada', () => {
  connectViewport(null);
  wakeViewport();
  expect(wake).not.toHaveBeenCalled();
});

it('un dato que nadie consideró despierta el visor; repetir el mismo valor, no', () => {
  const store = create<{ nuevo: number }>()(() => ({ nuevo: 1 }));
  store.setState({ nuevo: 1 });
  expect(wake).not.toHaveBeenCalled();
  store.setState({ nuevo: 2 });
  expect(wake).toHaveBeenCalledTimes(1);
});

it('el reloj de tiempo trabajado se calla, y no tapa otro cambio que venga con él', () => {
  const { projectWorkSeconds, snapGridMm } = useKuraStore.getState();
  expect(projectWorkSeconds, 'el nombre del dato sigue siendo el de la excepción').toBeTypeOf('number');
  useKuraStore.setState({ projectWorkSeconds: projectWorkSeconds + 15 });
  expect(wake).not.toHaveBeenCalled();
  useKuraStore.setState({ projectWorkSeconds: projectWorkSeconds + 30, snapGridMm: snapGridMm + 1 });
  expect(wake).toHaveBeenCalledTimes(1);
  useKuraStore.setState({ projectWorkSeconds, snapGridMm });
});

it('escribir en «Buscar objeto…» no despierta: filtra la lista, no la escena', () => {
  expect(useKuraStore.getState().sceneFilter, 'el nombre del dato sigue siendo el de la excepción').toBe('');
  useKuraStore.getState().setSceneFilter('llav');
  expect(wake).not.toHaveBeenCalled();
  useKuraStore.getState().setSceneFilter('');
});

it.each(['busyProgress', 'backgroundProgress'] as const)('%s: empezar y terminar despiertan; el porcentaje, no', (key) => {
  const paso = (value: object | null) => useKuraStore.setState({ [key]: value } as never);
  expect(useKuraStore.getState()[key], 'el nombre del dato sigue siendo el de la excepción').toBeNull();
  paso({ done: 0 });
  expect(wake).toHaveBeenCalledTimes(1);
  paso({ done: 40 });
  paso({ done: 90 });
  expect(wake).toHaveBeenCalledTimes(1);
  paso(null);
  expect(wake).toHaveBeenCalledTimes(2);
});

it('los almacenes de la app se crean con el `create` que avisa', () => {
  const sources = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!../**/*.test.*', '!../**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const direct = Object.keys(sources).filter((file) => /import\s*\{[^}]*\bcreate\b[^}]*\}\s*from 'zustand'/.test(sources[file])).sort();
  expect(direct, 'usa `create` de store/viewportWake, o anota aquí por qué ese almacén no se ve en el visor').toEqual([
    // La ayuda del control bajo el puntero: mover el ratón no despierta el visor.
    '../components/shell/HelpTooltipLayer.tsx',
    // La distribución de Foco: la mira `ViewportWake` con `watchStore`.
    './focoLayout.ts',
    './viewportWake.ts',
  ]);
});
