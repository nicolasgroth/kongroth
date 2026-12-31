/**
 * @file src/components/foco/RecentModelImports.tsx
 * @description Menú de copias guardadas y temporales, ayuda y borrado de modelos.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box, CircleHelp, History, SquareDashed, Trash2, X } from 'lucide-react';
import { t } from '../../i18n';
import { LOCALE_BY_LANG } from '../../i18n/numberLocale';
import { formatDateTime } from '../../utils/dateTimeFormat';
import { focusWithRing } from '../shell/focusRing';
import { RECENT_MODEL_LIMITS } from '../../store/recentModelStorage';
import { useKuraStore } from '../../store/useKuraStore';
import { clearRecentModels, hydrateRecentModels, removeRecentModel, useRecentModels } from '../../store/recentModelImports';
import './focoRecentModels.css';

type RecentStatus = ReturnType<typeof useRecentModels.getState>['status'];

function removalFocusTarget(container: HTMLElement, request: number | 'clear', status: RecentStatus) {
  const rows = container.querySelectorAll('.foco-recent-row');
  if (!rows.length && status === 'idle') {
    const menu = container.closest('.kura-import-popover');
    return menu?.querySelector<HTMLButtonElement>(':scope > button:enabled') ?? null;
  }
  if (request === 'clear') return container.querySelector<HTMLButtonElement>('.foco-recent-clear');

  const row = rows[Math.min(request, rows.length - 1)];
  // Si falló el borrado, permitir reintentar. Si la importación está ocupada solo queda quitar.
  const target = status === 'error' ? '.foco-recent-remove' : 'button:enabled';
  return row?.querySelector<HTMLButtonElement>(target) ?? null;
}

export function RecentModelImports({ onClose }: { onClose: () => void }) {
  const language = useKuraStore(s => s.language);
  const blocked = useKuraStore(s => Boolean(s.busyOperation || s.projectBusy || s.aiBusy));
  const items = useRecentModels(s => s.items);
  const status = useRecentModels(s => s.status);
  const preferenceFailed = useRecentModels(s => s.preferenceFailed);
  const section = useRef<HTMLElement>(null);
  const [pendingFocus, setPendingFocus] = useState<number | 'clear' | null>(null);
  const updating = status === 'saving' || status === 'deleting';
  const [help, setHelp] = useState(false);
  const { detailedClock, bytes } = useMemo(() => ({
    detailedClock: new Intl.DateTimeFormat(LOCALE_BY_LANG[language], { dateStyle: 'medium', timeStyle: 'medium' }),
    bytes: new Intl.NumberFormat(LOCALE_BY_LANG[language], { style: 'unit', unit: 'byte', unitDisplay: 'narrow' }),
  }), [language]);
  useEffect(() => {
    void hydrateRecentModels();
  }, []);
  // Esperar a que el borrado vuelva a habilitar los botones, sin robar el foco si el usuario salió.
  useLayoutEffect(() => {
    if (updating || pendingFocus === null) return;
    setPendingFocus(null);
    const container = section.current;
    if (!container || document.activeElement !== container) return;
    focusWithRing(removalFocusTarget(container, pendingFocus, status));
  }, [status, updating, pendingFocus]);
  if (!items.length && status === 'idle' && pendingFocus === null) return null;
  const settings = [
    t(language, 'topbar.settings'),
    t(language, 'dialog.settings.tab.project'),
    t(language, 'settings.recent.remember'),
  ].join(' › ');
  const title = t(language, 'foco.import.recent');
  const clear = t(language, 'foco.import.clear');
  function remove(index: number | 'clear') {
    // Mantener la sección hasta que haya un destino habilitado, incluso al vaciar la lista.
    section.current?.focus({ preventScroll: true });
    setPendingFocus(index);
    if (index === 'clear') void clearRecentModels();
    else void removeRecentModel(items[index].id);
  }
  return (
    <section ref={section} tabIndex={-1} className="foco-recent-models" aria-label={title}>
      <header>
        <History size={15} aria-hidden="true" /><strong>{title}</strong>
        <button type="button" className="foco-recent-help" aria-expanded={help}
          title={t(language, 'foco.import.help')} aria-label={t(language, 'foco.import.help')} onClick={() => setHelp(!help)}>
          <CircleHelp size={16} aria-hidden="true" />
        </button>
        <button type="button" className="foco-recent-clear" disabled={updating || (!items.length && status !== 'error')}
          title={clear} aria-label={clear} onClick={() => remove('clear')}>
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </header>
      <small role="status">{status !== 'idle' && t(language, status === 'unavailable' && preferenceFailed ? 'foco.import.preferenceFailed' : `foco.import.${status}`)}</small>
      {help && <div className="foco-recent-guide">
        <small>{t(language, 'foco.import.limits', RECENT_MODEL_LIMITS)} {t(language, 'foco.import.disable', { settings })}</small>
        <small>{t(language, 'foco.import.keys')}</small>
      </div>}
      {items.map(({ id, file, materials, asReference, time, saved }, index) => {
        const Icon = asReference ? SquareDashed : Box;
        // 1 es la importación más reciente. A igualdad de fecha se conserva el orden del lote.
        const peers = items.filter(item => item.file.name === file.name).sort((a, b) => b.time - a.time);
        const position = peers.findIndex(item => item.id === id) + 1;
        const order = peers.length > 1
          ? t(language, position === 1 ? 'foco.import.latest' : 'foco.import.older', { position, count: peers.length })
          : '';
        const size = order && file.size != null ? bytes.format(file.size) : '';
        const stamp = order ? detailedClock.format(time) : formatDateTime(language, time);
        const description = order ? [file.name, order, size, stamp].filter(Boolean).join(' · ') : file.name;
        const name = t(language, 'foco.import.reuse', { name: description });
        const label = asReference ? name + ' · ' + t(language, 'import.asReference') : name;
        const removeLabel = t(language, 'project.recent.removeOne', { name: description });
        const storage = t(language, saved ? 'foco.import.saved' : 'foco.import.session');
        return (
          <div key={id} className="foco-recent-row">
            <button type="button" className="foco-recent-load" data-saved={saved} disabled={blocked || updating}
              title={label} aria-label={label + ' · ' + storage} onClick={() => {
                onClose();
                void useKuraStore.getState().importModelFiles([file, ...materials], { asReference });
              }}>
              <Icon size={16} aria-hidden="true" />
              <span>
                <bdi>{file.name}</bdi>
                {order && <small><strong>{order}</strong></small>}
                <small className="foco-recent-meta">
                  <span>{size ? storage + ' · ' + size : storage}</span>{' '}
                  <span><span aria-hidden="true">·</span>{stamp}</span>
                </small>
              </span>
            </button>
            <button type="button" className="foco-recent-remove" disabled={updating} title={removeLabel} aria-label={removeLabel}
              onClick={() => remove(index)}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        );
      })}
      <small>{t(language, 'foco.import.hint')}</small>
    </section>
  );
}
