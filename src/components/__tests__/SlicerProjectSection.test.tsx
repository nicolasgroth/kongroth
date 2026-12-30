/**
 * @file src/components/__tests__/SlicerProjectSection.test.tsx
 * @description Sección «Laminador» del diálogo de exportación 3MF: cargar un proyecto de ejemplo muestra impresora,
 * filamentos y cama y guarda solo la lista blanca; un archivo sin perfil da un error claro; «Quitar» lo borra. Con varias
 * placas, un solo 3MF y sin perfil avisa que se abrirán en una sola, con las salidas al lado; con una placa, con perfil o
 * con un archivo por placa, no. El perfil de un proyecto importado se ofrece con el nombre de su impresora y no se usa ni
 * se guarda hasta aceptarlo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../i18n';
import type { SlicerProjectSample } from '../../engine/io/slicerProjectSample';
import { saveSlicerProjectSample, STORAGE_SLICER_PROJECT_KEY } from '../../store/slicerProjectPreference';
import { useKuraStore } from '../../store/useKuraStore';
import { fakeBox } from '../../test/fakeObjects';
import type { ScenePlate } from '../../types/plates';
import { openLocalFiles } from '../../utils/platformBridge';
import { ExportDialog, openExportDialog } from '../ExportDialog';

vi.mock('../../utils/platformBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platformBridge')>()),
  openLocalFiles: vi.fn(),
}));

const text = (key: Parameters<typeof t>[1], params?: Record<string, string | number>) => t('es', key, params);
const button = (key: Parameters<typeof t>[1], params?: Record<string, string | number>) => screen.queryByRole('button', { name: text(key, params) });
const fileOf = (name: string, entries: Record<string, string>) => {
  const bytes = zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(v)])));
  return { name, size: bytes.byteLength, read: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
};
const PROFILE = {
  version: '1.5.3.5', printer_settings_id: 'Elegoo CC2 0.4 nozzle', print_settings_id: '0.20mm Standard', filament_settings_id: ['PLA+', 'PLA+', 'Silk'],
  printer_model: 'Elegoo Centauri Carbon 2', default_print_profile: '0.20mm Standard', print_host: '192.168.0.9', printhost_apikey: 'SECRETO',
};
const projectFile = (extra: Record<string, unknown> = {}) => fileOf('proyecto.3mf', { 'Metadata/project_settings.config': JSON.stringify({ ...PROFILE, ...extra }) });
const SAMPLE: SlicerProjectSample = {
  version: '1.5.3.5', printerSettingsId: 'Elegoo CC2 0.4 nozzle', printSettingsId: '0.20mm Standard', filamentSettingsIds: ['PLA+'],
  printerModel: 'Elegoo Centauri Carbon 2', defaultPrintProfile: '0.20mm Standard', bed: { widthMm: 256, depthMm: 256 },
};
const OFFER = { fileName: 'llaveros.3mf', profile: { ...SAMPLE, printerSettingsId: 'Elegoo Centauri Carbon 2 0.4 nozzle' } };
const PLATES: ScenePlate[] = [{ id: 'p1', name: 'Placa 1', origin: [0, 0] }, { id: 'p2', name: 'Placa 2', origin: [300, 0] }];

/** Abre el diálogo con una pieza por cada placa de `refs`. */
function openDialog(format: '3mf' | 'stl', refs: string[] = ['p1'], state: Record<string, unknown> = {}) {
  const exportModel = vi.fn(async (_request: unknown) => true);
  useKuraStore.setState({
    objects: refs.map((plateRef, i) => ({ ...fakeBox(`o${i}`, `Pieza ${i}`), plateRef })), selectedIds: [], groups: [], plates: PLATES, language: 'es', activeDialog: null,
    importedSlicerProfile: null, customBedDimensions: { width: 220, depth: 220, height: 250 }, exportModel, ...state,
  } as never);
  openExportDialog(format, 'scene');
  render(<ExportDialog open onClose={() => undefined} />);
  return exportModel;
}
const warned = () => screen.queryByTestId('export-one-plate');

beforeEach(() => {
  localStorage.clear();
  vi.mocked(openLocalFiles).mockReset();
});

describe('sección Laminador', () => {
  it('cargar, mostrar y quitar el proyecto de ejemplo', async () => {
    openDialog('3mf');
    expect(screen.getByText(text('dialog.export.slicer.none'))).toBeTruthy();
    vi.mocked(openLocalFiles).mockResolvedValue([projectFile({ printable_area: ['0x0', '256x0', '256x256', '0x256'] })] as never);
    fireEvent.click(button('dialog.export.slicer.load')!);
    const loaded = text('dialog.export.slicer.loaded', { printer: 'Elegoo CC2 0.4 nozzle', count: 3, filaments: 'PLA+, Silk' });
    await waitFor(() => expect(screen.getByText(loaded)).toBeTruthy());
    expect(screen.getByText(text('dialog.export.slicer.bed', { w: 256, d: 256 }))).toBeTruthy();
    const stored = localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)!;
    expect(stored).toContain('Elegoo Centauri Carbon 2');
    expect(stored).not.toMatch(/SECRETO|192\.168|print_host/);
    fireEvent.click(button('dialog.export.slicer.remove')!);
    expect(screen.getByText(text('dialog.export.slicer.none'))).toBeTruthy();
    expect(localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)).toBeNull();
  });

  it('un 3MF sin perfil da un error claro y no guarda nada', async () => {
    openDialog('3mf');
    vi.mocked(openLocalFiles).mockResolvedValue([fileOf('pieza.3mf', { '3D/3dmodel.model': '<model/>' })] as never);
    fireEvent.click(button('dialog.export.slicer.load')!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(text('dialog.export.slicer.error.no-profile', { name: 'pieza.3mf' })));
    expect(localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)).toBeNull();
  });

  it('aparece en el diálogo con 3MF y no con STL', () => {
    openDialog('stl');
    expect(screen.queryByText(text('dialog.export.slicer.legend'))).toBeNull();
  });

  it('una cama que no es un rectángulo con origen en cero no se usa y se avisa', async () => {
    openDialog('3mf');
    vi.mocked(openLocalFiles).mockResolvedValue([projectFile({ printable_area: ['-100x-100', '100x-100', '100x100', '-100x100'] })] as never);
    fireEvent.click(button('dialog.export.slicer.load')!);
    await waitFor(() => expect(screen.getByText(text('dialog.export.slicer.bedUnused', { w: 220, d: 220 }))).toBeTruthy());
  });

  it('un perfil guardado antes de leer la cama sirve y dice con cuál se ubican las placas', () => {
    const { bed: _bed, ...old } = SAMPLE;
    expect(saveSlicerProjectSample(old)).toBe(true);
    openDialog('3mf', ['p1', 'p2']);
    expect(warned()).toBeNull();
    expect(screen.getByText(text('dialog.export.slicer.bedUnknown', { w: 220, d: 220 }))).toBeTruthy();
  });
});

describe('aviso «El laminador abrirá todo en una sola placa»', () => {
  it('con piezas en dos placas y sin perfil aparece, con las dos salidas; exportar un archivo por placa lo quita', async () => {
    const exportModel = openDialog('3mf', ['p1', 'p2']);
    expect(warned()!.textContent).toContain('El laminador abrirá todo en una sola placa');
    expect(warned()!.textContent).toContain(text('dialog.export.slicer.onePlate.plates', { count: 2 }));
    expect(button('dialog.export.slicer.load')).toBeTruthy();
    expect(screen.getByTestId('export-one-plate-foot').textContent).toBe(text('dialog.export.slicer.onePlate'));
    fireEvent.click(button('dialog.export.slicer.onePlate.perPlate')!);
    expect(warned()).toBeNull();
    expect(screen.queryByTestId('export-one-plate-foot')).toBeNull();
    const perPlate = screen.getByRole('radio', { name: text('dialog.export.plates.perPlate') }) as HTMLInputElement;
    expect(perPlate.checked).toBe(true);
    expect(document.activeElement).toBe(perPlate);
    fireEvent.submit(document.querySelector('form')!);
    await vi.waitFor(() => expect(exportModel).toHaveBeenCalled());
    expect(exportModel.mock.calls[0][0]).toMatchObject({ format: '3mf', plateMode: 'perPlate' });
  });

  it('con las piezas en una placa no aparece', () => {
    openDialog('3mf', ['p2', 'p2']);
    expect(warned()).toBeNull();
  });

  it('con perfil no aparece; al quitarlo, sí', () => {
    expect(saveSlicerProjectSample(SAMPLE)).toBe(true);
    openDialog('3mf', ['p1', 'p2']);
    expect(warned()).toBeNull();
    fireEvent.click(button('dialog.export.slicer.remove')!);
    expect(warned()).toBeTruthy();
  });

  it('con las placas de un 3MF aún en grupos también aparece, sin ofrecer un archivo por placa', () => {
    const groups = [{ id: 'g1', name: 'Placa 1' }, { id: 'g2', name: 'Placa 2' }];
    openDialog('3mf', [], { plates: [], groups, objects: groups.map((g, i) => ({ ...fakeBox(`o${i}`, `Pieza ${i}`), groupRef: g.id })) });
    expect(warned()!.textContent).toContain(text('dialog.export.slicer.onePlate.groups', { count: 2 }));
    expect(button('dialog.export.slicer.onePlate.perPlate')).toBeNull();
  });
});

describe('perfil de un proyecto importado', () => {
  const printer = OFFER.profile.printerSettingsId;

  it('se ofrece con el nombre de la impresora y solo se guarda al aceptarlo', () => {
    openDialog('3mf', ['p1', 'p2'], { importedSlicerProfile: OFFER });
    expect(screen.getByText(text('dialog.export.slicer.offer', { name: 'llaveros.3mf', printer }))).toBeTruthy();
    expect(warned()).toBeTruthy();
    expect(localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)).toBeNull();
    fireEvent.click(button('dialog.export.slicer.useOffer', { printer })!);
    expect(warned()).toBeNull();
    expect(JSON.parse(localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)!)).toEqual(OFFER.profile);
    expect(button('dialog.export.slicer.useOffer', { printer })).toBeNull();
  });

  it('sin aceptarlo, exportar no lo guarda', async () => {
    const exportModel = openDialog('3mf', ['p1', 'p2'], { importedSlicerProfile: OFFER });
    fireEvent.submit(document.querySelector('form')!);
    await vi.waitFor(() => expect(exportModel).toHaveBeenCalled());
    expect(localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)).toBeNull();
  });

  it('con un perfil cargado que no dice su cama, sí se ofrece', () => {
    const { bed: _bed, ...old } = SAMPLE;
    expect(saveSlicerProjectSample(old)).toBe(true);
    openDialog('3mf', ['p1', 'p2'], { importedSlicerProfile: OFFER });
    fireEvent.click(button('dialog.export.slicer.useOffer', { printer })!);
    expect(JSON.parse(localStorage.getItem(STORAGE_SLICER_PROJECT_KEY)!)).toEqual(OFFER.profile);
  });

  it('con un perfil ya cargado no se ofrece otro', () => {
    expect(saveSlicerProjectSample(SAMPLE)).toBe(true);
    openDialog('3mf', ['p1', 'p2'], { importedSlicerProfile: OFFER });
    expect(button('dialog.export.slicer.useOffer', { printer })).toBeNull();
  });
});
