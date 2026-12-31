/**
 * @file src/components/foco/RecentModelImports.test.tsx
 * @description Distingue homónimos y comprueba el foco al borrar desde el menú.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useKuraStore } from '../../store/useKuraStore';
import { clearRecentModels, removeRecentModel, useRecentModels } from '../../store/recentModelImports';
import { RecentModelImports } from './RecentModelImports';

vi.mock(import('../../store/recentModelImports'), async original => ({
  ...await original(),
  hydrateRecentModels: vi.fn(),
  clearRecentModels: vi.fn(),
  removeRecentModel: vi.fn(),
}));

const models = ['a', 'b', 'c'].map((id, i) => ({
  id, file: { name: 'pieza.stl', size: 123, read: async () => new Blob() },
  time: i === 2 ? 1000 : 2000, saved: true, materials: [], asReference: false,
}));

function setup(items = models) {
  useKuraStore.setState({ language: 'es', aiBusy: false });
  useRecentModels.setState({ items, status: 'idle' });
  const deleting = async () => {
    useRecentModels.setState({ status: 'deleting' });
    return true;
  };
  vi.mocked(removeRecentModel).mockImplementation(deleting);
  vi.mocked(clearRecentModels).mockImplementation(deleting);
  render(<div className="kura-import-popover">
    <button>Importar archivo</button>
    <button>Importar referencia</button>
    <RecentModelImports onClose={vi.fn()} />
  </div>);
  return userEvent.setup();
}

function finish(items: typeof models) {
  act(() => useRecentModels.setState({ items, status: 'idle' }));
}

describe('Modelos recientes', () => {
  it('distingue ambos botones incluso si coinciden nombre, tamaño y fecha en los seis idiomas', () => {
    setup([models[2], models[0], models[1]]);
    for (const language of ['es', 'en', 'de', 'fr', 'hi', 'zh'] as const) {
      act(() => useKuraStore.setState({ language }));
      expect(screen.getAllByText('pieza.stl')).toHaveLength(3);
      const labels = screen.getAllByRole('button', { name: /pieza\.stl/ }).map(el => el.getAttribute('aria-label'));
      expect(new Set(labels).size).toBe(6);
      for (const label of labels) expect(label).toMatch(/123/);
    }
    act(() => useKuraStore.setState({ language: 'fr' }));
    expect(screen.getAllByText(/ sur 3$/).map(el => el.textContent)).toEqual([
      'Plus ancien · 3 sur 3', 'Le plus récent · 1 sur 3', 'Plus ancien · 2 sur 3',
    ]);
    act(() => useKuraStore.setState({ language: 'es' }));
    const fecha = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'medium' }).format(models[0].time);
    const peso = new Intl.NumberFormat('es-CL', { style: 'unit', unit: 'byte', unitDisplay: 'narrow' }).format(123);
    const detalle = `pieza.stl · Más reciente · 1 de 3 · ${peso} · ${fecha}`;
    screen.getByRole('button', { name: `Volver a importar ${detalle} · Guardado localmente` });
    screen.getByRole('button', { name: `Quitar «${detalle}» de recientes` });
    expect(screen.getAllByText(/ de 3$/).map(el => el.textContent)).toEqual([
      'Anterior · 3 de 3', 'Más reciente · 1 de 3', 'Anterior · 2 de 3',
    ]);
  });

  it('pasa a la siguiente fila, a la anterior si está ocupado y al menú al quitar la única', async () => {
    const user = setup();
    screen.getAllByRole('button', { name: /Anterior · 2 de 3/ })[1].focus();
    await user.keyboard('{Enter}');
    expect(removeRecentModel).toHaveBeenCalledWith('b');
    finish([models[0], models[2]]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Volver a importar.*Anterior/ }));
    await user.tab();
    act(() => useKuraStore.setState({ aiBusy: true }));
    await user.keyboard(' ');
    expect(removeRecentModel).toHaveBeenCalledWith('c');
    finish([models[0]]);
    expect(document.activeElement).toBe(screen.getAllByRole('button', { name: /pieza\.stl/ })[1]);
    await user.keyboard('{Enter}');
    finish([]);
    expect(document.activeElement).toBe(screen.getByText('Importar archivo'));
  });

  it('mantiene el foco para reintentar y respeta la salida durante el borrado', async () => {
    const user = setup([models[0]]);
    const remove = screen.getAllByRole('button', { name: /pieza\.stl/ })[1];
    await user.click(remove);
    act(() => useRecentModels.setState({ status: 'error' }));
    expect(document.activeElement).toBe(remove);
    await user.keyboard('{Enter}');
    const outside = screen.getByText('Importar referencia');
    outside.focus();
    finish([]);
    expect(document.activeElement).toBe(outside);
  });

  it('vuelve al menú al vaciar la lista', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: 'Borrar lista de modelos' }));
    expect(clearRecentModels).toHaveBeenCalled();
    finish([]);
    expect(document.activeElement).toBe(screen.getByText('Importar archivo'));
  });
});
