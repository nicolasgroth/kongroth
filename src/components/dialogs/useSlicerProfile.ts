/**
 * @file src/components/dialogs/useSlicerProfile.ts
 * @description Perfil del laminador con que exporta el diálogo 3MF: el cargado en este equipo, cómo cargar otro desde un
 * .3mf del laminador, aceptar el que traía un proyecto importado y quitarlo. Solo se guarda lo que la persona carga o
 * acepta, y solo los nombres de perfil y la cama (`slicerProjectSample.ts`).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { useEffect, useState } from 'react';
import { extractSlicerProjectSample, type SlicerProjectSample } from '../../engine/io/slicerProjectSample';
import { t } from '../../i18n';
import { clearSlicerProjectSample, loadSlicerProjectSample, saveSlicerProjectSample } from '../../store/slicerProjectPreference';
import type { LanguageCode } from '../../types/kura';
import { LocalFileError, openLocalFiles } from '../../utils/platformBridge';

/** Un proyecto del laminador con miniaturas pesa unos MB; más de esto no es un proyecto razonable. */
const MAX_SAMPLE_FILE_BYTES = 256 * 1024 * 1024;

export interface SlicerProfileControl {
  profile: SlicerProjectSample | null;
  error: string | null;
  busy: boolean;
  /** Pide un .3mf del laminador y guarda su perfil. */
  load: () => Promise<void>;
  /** Guarda un perfil que la persona aceptó. */
  accept: (profile: SlicerProjectSample) => void;
  remove: () => void;
}

/** `open`: el diálogo está abierto; al abrirse vuelve a leer lo guardado. */
export function useSlicerProfile(language: LanguageCode, open: boolean): SlicerProfileControl {
  const [profile, setProfile] = useState<SlicerProjectSample | null>(() => loadSlicerProjectSample());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProfile(loadSlicerProjectSample());
    setError(null);
  }, [open]);

  const accept = (next: SlicerProjectSample) => {
    if (!saveSlicerProjectSample(next)) {
      setError(t(language, 'dialog.export.slicer.error.save'));
      return;
    }
    setError(null);
    setProfile(next);
  };

  const load = async () => {
    setError(null);
    setBusy(true);
    let name = '';
    try {
      const [file] = await openLocalFiles('.3mf', MAX_SAMPLE_FILE_BYTES);
      if (!file) return;
      name = file.name;
      const data = await file.read();
      const result = extractSlicerProjectSample(new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data));
      if (result.ok) accept(result.sample);
      else setError(t(language, `dialog.export.slicer.error.${result.reason}`, { name }));
    } catch (e) {
      setError(t(language, 'dialog.export.slicer.error.unreadable', { name: e instanceof LocalFileError ? e.fileName : name }));
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    clearSlicerProjectSample();
    setProfile(null);
    setError(null);
  };

  return { profile, error, busy, load, accept, remove };
}
