/**
 * @file src/components/SplashScreen.tsx
 * @description Ventana de inicio, en web y escritorio. El gorila parte como malla de cobre y se completa por capas de
 * abajo hacia arriba, como una impresión; el fondo prolonga sus aristas: malla a la izquierda, piedra a la derecha.
 * Muestra el estado real del motor geométrico Manifold WASM, se cierra sola ~900 ms después de quedar listo y
 * se descarta al instante con un clic o Escape. La animación no alarga esa espera.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import React, { useCallback, useEffect, useState } from 'react';
import { t } from '../i18n';
import { BRAND } from '../brand';
import { useKuraStore } from '../store/useKuraStore';
import { SPLASH_BACKDROP, SPLASH_GORILLA, SPLASH_LETTERING, SPLASH_WIREFRAME } from '../brandAssets';
import { useResolvedDarkScheme } from './dialogs/useResolvedDarkScheme';

type SplashPhase = 'visible' | 'leaving' | 'done';

export const SplashScreen: React.FC = () => {
  const language = useKuraStore((s) => s.language);
  const scheme = useResolvedDarkScheme(useKuraStore((s) => s.colorScheme)) ? 'dark' : 'light';
  const engineReady = useKuraStore((s) => s.engineReady);
  const engineError = useKuraStore((s) => s.engineError);

  const [phase, setPhase] = useState<SplashPhase>('visible');

  // Inicia la transición de salida suave y desmonta el overlay al completar el fade-out
  const dismiss = useCallback(() => {
    setPhase((prev) => (prev === 'visible' ? 'leaving' : prev));
  }, []);

  // Auto-oculta el splash ~900 ms después de que el motor Manifold WASM termine de inicializar
  useEffect(() => {
    if (phase !== 'visible') return;
    if (!engineReady && !engineError) return;

    const timer = window.setTimeout(() => {
      dismiss();
    }, 900);

    return () => window.clearTimeout(timer);
  }, [engineReady, engineError, phase, dismiss]);

  // Desmontaje definitivo tras la animación CSS de desvanecimiento
  useEffect(() => {
    if (phase !== 'leaving') return;

    const timer = window.setTimeout(() => {
      setPhase('done');
    }, 280);

    return () => window.clearTimeout(timer);
  }, [phase]);

  // Permite cerrar el splash al instante con la tecla Escape sin esperar el temporizador
  useEffect(() => {
    if (phase !== 'visible') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, dismiss]);

  if (phase === 'done') {
    return null;
  }

  const isReady = engineReady || Boolean(engineError);

  return (
    <div
      className={`kura-splash-overlay ${phase === 'leaving' ? 'is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={`${BRAND.name} v${BRAND.version}`}
      onClick={dismiss}
    >
      <div className="kura-splash-stage">
        <div className="kura-splash-gorilla">
          <img src={SPLASH_BACKDROP[scheme]} alt="" className="kura-splash-backdrop" />
          <img src={SPLASH_WIREFRAME} alt="" />
          <div className="kura-splash-print">
            <img src={SPLASH_GORILLA} alt={t(language, 'app.emblemAlt', { name: BRAND.name })} />
          </div>
        </div>
        <img
          src={SPLASH_LETTERING[scheme]}
          alt={`${BRAND.name}. ${BRAND.descriptor}. ${BRAND.motto}`}
          className="kura-splash-lettering"
          width={SPLASH_LETTERING.width}
          height={SPLASH_LETTERING.height}
        />
      </div>

      <div className="kura-splash-foot">
        <span className="kura-splash-status-text">
          {isReady ? t(language, 'splash.ready') : t(language, 'splash.loadingEngine')}
        </span>
        <span className="kura-splash-skip">{t(language, 'splash.skip')}</span>
        <span className="kura-splash-org">
          {BRAND.organization} <span className="kura-splash-version">v{BRAND.version}</span>
        </span>
      </div>
      <div
        className={`kura-splash-progress ${isReady ? 'is-ready' : 'is-loading'}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isReady ? 100 : 58}
      />
    </div>
  );
};
