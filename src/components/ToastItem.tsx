/**
 * @file src/components/ToastItem.tsx
 * @description El emergente del centro de mensajes: informativos y de éxito pasan solos al histórico a los 6 s, con el
 * temporizador en pausa mientras el cursor o el foco están sobre el aviso; errores, advertencias y mensajes con acción vigente esperan a que el
 * usuario los cierre. Todo emergente se cierra con el botón o con Escape estando enfocado, y no se pierde: queda en el
 * histórico de su tipo (iconos de la barra de estado).
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { t } from '../i18n';
import type { LanguageCode } from '../types/kura';
import type { ToastAction, ToastMessage } from '../store/storeTypes';
import { useKuraStore } from '../store/useKuraStore';
import { indexObjects, repairAlreadyFailed, toastActionOff, toastIsSticky } from '../store/toastActionState';
import { summarizeToastText } from '../store/toastSummary';
import { ToastActionButton } from './ToastActionButton';
import { restoreFocusAfter } from './toastFocus';
import { usePointerOver } from './usePointerOver';

/** Tiempo a la vista de un informativo o de éxito antes de pasar solo al histórico. */
export const TOAST_AUTO_MS = 6000;
/** Un mensaje con una acción transitoria («Deshacer») conserva más tiempo para usarla. */
export const TOAST_ACTION_MS = 9000;

interface Props {
  toast: ToastMessage;
  language: LanguageCode;
  /** Cierre explícito del usuario (botón o Escape). */
  onDismiss: (id: string) => void;
  /** Cierre por tiempo: no cuenta como descartado por el usuario. */
  onExpire?: (id: string) => void;
  /** Hay un diálogo modal abierto: sus botones salen del orden de Tab. */
  skipTab?: boolean;
}

/** Errores y advertencias no caducan: esperan al usuario. */
const staysUntilClosed = (toast: ToastMessage) => toast.kind === 'error' || toast.kind === 'warning';

export const ToastItem: React.FC<Props> = ({ toast, language, onDismiss, onExpire = onDismiss, skipTab = false }) => {
  const tabIndex = skipTab ? -1 : undefined;
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Elemento que tenía el foco antes de entrar al emergente: al cerrarlo o usar su acción el foco vuelve ahí.
  const returnTo = useRef<HTMLElement | null>(null);
  const remaining = useRef(toast.action || toast.secondaryAction ? TOAST_ACTION_MS : TOAST_AUTO_MS);
  const isError = toast.kind === 'error';
  const objects = useKuraStore((s) => s.objects);
  // `past` entra para reevaluar la validez de «Deshacer» (ver `actionLive`).
  const past = useKuraStore((s) => s.past);
  const runToastAction = useKuraStore((s) => s.runToastAction);
  const openToastDetail = useKuraStore((s) => s.openToastDetail);
  // Un aviso largo sale resumido a la vista; el texto completo (el del store) se lee en Mensajes con «Ver detalle».
  const shownText = useMemo(() => summarizeToastText(toast.text), [toast.text]);
  const summarized = shownText !== toast.text;
  // Un mensaje con una acción vigente tampoco caduca solo: espera a que se use, se cierre o la acción deje de valer.
  const objectIndex = useMemo(() => indexObjects(objects), [objects]);
  const actionSticky = useMemo(
    () => toastIsSticky([toast.action, toast.secondaryAction].filter((a): a is ToastAction => Boolean(a)), objectIndex),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toast.action, toast.secondaryAction, objectIndex, past],
  );
  const sticky = staysUntilClosed(toast) || actionSticky;

  // Una acción que ya no es aplicable (su paso se deshizo por otra vía o el historial avanzó) deja de ofrecerse:
  // «Deshacer» nunca debe revertir otra cosa.
  // Tampoco la reparación que ya se probó sin cerrar la malla: en su lugar el aviso dice qué hacer.
  // Con selector: la reparación pudo lanzarse desde un panel, y entonces este aviso no recibe ningún dato nuevo (ver `useRepairLeftOpen`).
  const repairFailed = useKuraStore((s) =>
    [toast.action, toast.secondaryAction].some((a) => a?.repairs && repairAlreadyFailed(a, indexObjects(s.objects))));
  const actionLive = (a: ToastAction) => (!a.applicable || a.applicable()) && !(a.repairs && repairFailed);

  // Las que siguen ofreciéndose pero ahora no sirven (otra vista, piezas ya giradas a mano): apagadas y con su motivo, como en Mensajes.
  const layout = useKuraStore((s) => s.layout);
  const reasonBase = useId();
  const offers = [toast.action, toast.secondaryAction].map((a) => (a && actionLive(a) ? { action: a, off: toastActionOff(a, false, objectIndex, layout) } : null));
  const reasons = [...new Set(offers.flatMap((o) => (o?.off ? [o.off.key] : [])))];
  /** El botón de una de las dos acciones. */
  const offerButton = (offer: (typeof offers)[number], className: string) => offer && (
    <ToastActionButton
      tabIndex={tabIndex}
      action={offer.action}
      className={className}
      disabled={offer.off !== null && !offer.off.waiting}
      waiting={offer.off?.waiting}
      reason={offer.off && t(language, offer.off.key)}
      reasonId={offer.off ? `${reasonBase}-${offer.off.key}` : undefined}
      onRun={() => leave(() => runToastAction(toast.id, offer.action))}
    />
  );

  // El cuerpo del aviso deja pasar el puntero al visor (`toastZone.css`): la pausa se mide por posición.
  usePointerOver(rootRef, setPaused);

  /** Ejecuta un cierre o una acción y, si el foco estaba dentro del emergente, evita que caiga a `<body>`. */
  const leave = (run: () => void) => {
    const inside = Boolean(rootRef.current?.contains(document.activeElement));
    run();
    if (inside) restoreFocusAfter(returnTo.current);
  };

  useEffect(() => {
    if (paused || sticky) return undefined;
    const started = Date.now();
    const timer = window.setTimeout(() => onExpire(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(800, remaining.current - (Date.now() - started));
    };
  }, [paused, sticky, toast.id, onExpire]);

  return (
    <div
      ref={rootRef}
      className={`kura-toast ${toast.kind}`}
      data-sticky={sticky ? 'true' : undefined}
      role={isError ? 'alert' : 'status'}
      onFocus={(e) => {
        setPaused(true);
        const from = e.relatedTarget as HTMLElement | null;
        if (from && !e.currentTarget.contains(from)) returnTo.current = from;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          leave(() => onDismiss(toast.id));
        }
      }}
    >
      <span>
        {shownText}
        {repairFailed && <span className="kura-toast-note" data-testid="toast-repair-failed">{t(language, 'repair.leftOpen')}</span>}
        {reasons.map((key) => <span key={key} id={`${reasonBase}-${key}`} className="kura-toast-note" data-testid="toast-action-off">{t(language, key)}</span>)}
      </span>
      {summarized && (
        <button
          type="button"
          className="kura-btn kura-btn-sm kura-btn-ghost kura-toast-action is-detail"
          tabIndex={tabIndex}
          title={t(language, 'toastDetail.tip')}
          onClick={() => leave(() => { openToastDetail(toast.id); onDismiss(toast.id); })}
        >
          {t(language, 'toastDetail.button')}
        </button>
      )}
      {!(summarized && toast.action?.detail) && offerButton(offers[0], 'kura-btn kura-btn-sm kura-toast-action')}
      {offerButton(offers[1], 'kura-btn kura-btn-sm kura-btn-ghost kura-toast-action is-secondary')}
      <button
        type="button"
        className="kura-mini-icon-btn"
        tabIndex={tabIndex}
        onClick={() => leave(() => onDismiss(toast.id))}
        aria-label={t(language, 'common.close')}
        title={t(language, 'common.close')}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
};
