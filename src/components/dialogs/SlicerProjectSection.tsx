/**
 * @file src/components/dialogs/SlicerProjectSection.tsx
 * @description Sección «Laminador» del diálogo de exportación 3MF: muestra el perfil cargado (impresora, filamentos y con
 * qué cama se ubican las placas), permite cargarlo desde un .3mf guardado por el laminador y quitarlo. Si el archivo
 * lleva varias placas y no hay perfil, avisa que el laminador abrirá todo en una sola, con las salidas al lado. Si un
 * proyecto importado traía perfil, lo ofrece con el nombre de la impresora; nunca lo toma solo.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import React, { useEffect, useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { platesNeedProfile } from '../../core/scene/threeMfReport';
import { t } from '../../i18n';
import type { SlicerProjectSample } from '../../engine/io/slicerProjectSample';
import type { ImportedSlicerProfile } from '../../store/slicerProjectPreference';
import type { LanguageCode } from '../../types/kura';
import type { SlicerProfileControl } from './useSlicerProfile';

/** Filamentos distintos, en orden, para mostrarlos sin repetir. */
const uniqueNames = (names: readonly string[]) => [...new Set(names)].join(', ');

interface SlicerProjectSectionProps {
  language: LanguageCode;
  slicer: SlicerProfileControl;
  /** Perfil que traía un proyecto importado, o null. */
  offer: ImportedSlicerProfile | null;
  /** Cama del proyecto: con ella se ubican las placas si la del perfil no se sabe o no sirve. */
  projectBed: { widthMm: number; depthMm: number };
  /** Placas que llevará el archivo; con dos o más y sin perfil, el laminador abre todo en una. */
  plateCount: number;
  /** Cambia a un archivo por placa; ausente si las placas del archivo son grupos sin convertir. */
  onPerPlate?: () => void;
}

/** Con qué cama se ubican las placas: la del perfil o, si no se sabe o no sirve, la del proyecto. */
function bedNote(language: LanguageCode, profile: SlicerProjectSample, projectBed: SlicerProjectSectionProps['projectBed']): string {
  const mm = (value: number) => new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(value);
  const { widthMm, depthMm } = profile.bed ?? projectBed;
  const key = profile.bed ? 'dialog.export.slicer.bed' : profile.bed === null ? 'dialog.export.slicer.bedUnused' : 'dialog.export.slicer.bedUnknown';
  return t(language, key, { w: mm(widthMm), d: mm(depthMm) });
}

export const SlicerProjectSection: React.FC<SlicerProjectSectionProps> = ({ language, slicer, offer, projectBed, plateCount, onPerPlate }) => {
  const { profile, error, busy } = slicer;
  const hintId = useId();
  const loadRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const onePlate = platesNeedProfile(plateCount, profile);
  // También si el cargado no dice su cama (es de una versión anterior): el ofrecido sí la trae.
  const offered = profile && profile.bed !== undefined ? null : offer;

  // El botón que se usó puede desaparecer (usar el perfil ofrecido, quitar): el foco sigue en el que queda en su lugar.
  const hadProfile = useRef(profile !== null);
  useEffect(() => {
    if (hadProfile.current === (profile !== null)) return;
    hadProfile.current = profile !== null;
    if (document.activeElement === null || document.activeElement === document.body) (profile ? removeRef : loadRef).current?.focus();
  }, [profile]);

  return (
    <fieldset className="kura-export-scope kura-export-slicer" aria-describedby={hintId}>
      <legend>{t(language, 'dialog.export.slicer.legend')}</legend>
      <div aria-live="polite">
        {onePlate && (
          <div className="kura-export-one-plate" data-testid="export-one-plate">
            <TriangleAlert size={14} aria-hidden="true" />
            <p>
              <strong>{t(language, 'dialog.export.slicer.onePlate')}</strong>{' '}
              {t(language, onPerPlate ? 'dialog.export.slicer.onePlate.plates' : 'dialog.export.slicer.onePlate.groups', { count: plateCount })}
            </p>
          </div>
        )}
        <p className="kura-export-info">
          {profile
            ? t(language, 'dialog.export.slicer.loaded', {
              printer: profile.printerSettingsId,
              count: profile.filamentSettingsIds.length,
              filaments: uniqueNames(profile.filamentSettingsIds),
            })
            : t(language, 'dialog.export.slicer.none')}
        </p>
        {profile && <p className="kura-export-info">{bedNote(language, profile, projectBed)}</p>}
      </div>
      <p id={hintId} className="kura-export-info">{t(language, 'dialog.export.slicer.hint')}</p>
      {offered && (
        <p className="kura-export-info">
          {t(language, 'dialog.export.slicer.offer', { name: offered.fileName, printer: offered.profile.printerSettingsId })}
        </p>
      )}
      <div className="kura-export-slicer-actions">
        {offered && (
          <button type="button" className="kura-btn" onClick={() => slicer.accept(offered.profile)} disabled={busy}>
            {t(language, 'dialog.export.slicer.useOffer', { printer: offered.profile.printerSettingsId })}
          </button>
        )}
        <button ref={loadRef} type="button" className="kura-btn" onClick={() => void slicer.load()} disabled={busy}>
          {t(language, 'dialog.export.slicer.load')}
        </button>
        {onePlate && onPerPlate && (
          <button type="button" className="kura-btn" onClick={onPerPlate} disabled={busy}>
            {t(language, 'dialog.export.slicer.onePlate.perPlate')}
          </button>
        )}
        {profile && (
          <button ref={removeRef} type="button" className="kura-btn" onClick={slicer.remove} disabled={busy}>
            {t(language, 'dialog.export.slicer.remove')}
          </button>
        )}
      </div>
      {error && <p className="kura-export-info kura-export-error" role="alert">{error}</p>}
    </fieldset>
  );
};
