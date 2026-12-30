/**
 * @file src/components/settings/ViewportLoopSetting.tsx
 * @description Ajuste «Dibujar el visor siempre» (apagado de fábrica): vuelve al dibujo continuo si algo se ve atrasado.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import React, { useId } from 'react';
import { t } from '../../i18n';
import { useKuraStore } from '../../store/useKuraStore';
import { useViewportLoopPrefs } from '../../store/viewportLoopPrefs';

export const ViewportLoopSetting: React.FC = () => {
  const language = useKuraStore((s) => s.language);
  const always = useViewportLoopPrefs((s) => s.always);
  const setAlways = useViewportLoopPrefs((s) => s.setAlways);
  const id = useId();
  const hintId = useId();
  return (
    <div className="kura-form-field">
      <label htmlFor={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input id={id} type="checkbox" checked={always} aria-describedby={hintId} onChange={(e) => setAlways(e.target.checked)} />
        <span>{t(language, 'viewportLoop.setting')}</span>
      </label>
      <small id={hintId} className="kura-field-hint">{t(language, 'viewportLoop.setting.hint')}</small>
    </div>
  );
};
