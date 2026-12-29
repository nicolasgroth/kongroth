/**
 * @file src/components/foco/useFocoPanelKeys.ts
 * @description Atajos y retorno del foco de la tarjeta, la lista de piezas y el inspector de Foco.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { useEffect, useRef } from 'react';
import { t } from '../../i18n';
import { panelEscapeBlocker } from '../shell/usePanelEscape';
import { useFocoLayout } from '../../store/focoLayout';
import { useKuraStore } from '../../store/useKuraStore';
import { focusWithRing } from '../shell/focusRing';

export const SCENE_BUTTON = '[data-foco-scene-button]';
const COUNTER = '.foco-counter';
const RENAME = '.foco-dock .foco-name';
const DETAILS_BUTTON = '[data-foco-details]';
const OBJECT_PANEL = `#kura-inspector-panel[data-context="object"], ${DETAILS_BUTTON}`;
const TREE = '#kura-shapes-panel [role="tree"]';

function returnFocus(button: string, dockButton?: string) {
  const dock = dockButton && document.querySelector<HTMLElement>(dockButton);
  const target = dock && !dock.matches(':disabled') && dock.getClientRects().length ? dock : document.querySelector<HTMLElement>(button);
  focusWithRing(target, { preventScroll: true });
}

/** O y Esc comparten el origen. Si la ficha ya no está disponible, queda la barra. */
export function closeFocoScene(restoreFocus: boolean) {
  const { sceneOrigin } = useFocoLayout.getState();
  useFocoLayout.setState({ scene: false });
  if (restoreFocus) {
    const origin = sceneOrigin === 'rename' ? RENAME : sceneOrigin === 'counter' ? COUNTER : undefined;
    returnFocus(SCENE_BUTTON, origin);
  }
}

function takesEscape(e: KeyboardEvent, scope: string): boolean {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.repeat ||
      e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  const el = e.target;
  if (!(el instanceof HTMLElement) || !el.closest(scope)) return false;
  const blocker = panelEscapeBlocker(el, 'panel');
  // Con el foco en un panel de la pieza o en su botón, cerrarlo precede a salir del grupo.
  if (blocker && !(blocker === 'group' && el.closest(`${TREE}, ${SCENE_BUTTON}, ${COUNTER}, ${OBJECT_PANEL}`))) return false;
  e.preventDefault();
  e.stopPropagation();
  return true;
}

/** Buscar consume F2 antes de que llegue al atajo global. Solo el campo vacío
 * abierto desde el contador puede pasarlo a la pieza seleccionada. */
export function useFocoRenameKey(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const rename = (e: KeyboardEvent, fromSearch: boolean) => {
      if (e.key !== 'F2' || e.defaultPrevented || e.isComposing ||
          e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const el = e.target;
      if (!(el instanceof HTMLElement) || el.isContentEditable || el.closest(TREE)) return;
      const s = useKuraStore.getState();
      if (s.selectedIds.length !== 1 || s.activeDialog || s.commandPaletteOpen ||
          document.querySelector('dialog[open], [aria-modal="true"]')) return;
      const piece = s.objects.find(o => o.id === s.selectedIds[0]);
      if (!piece) return;
      if (fromSearch) {
        const layout = useFocoLayout.getState();
        if (!layout.scene || layout.sceneOrigin !== 'counter' || s.sceneFilter) return;
      } else if (!piece.locked || el.closest('input, textarea, select')) return;

      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (piece.locked) s.addToast(t(s.language, 'bus.error.locked', { name: piece.name }), 'info');
      else if (!s.requestRename()) s.addToast(t(s.language, 'menu.rename.none'), 'info');
    };

    // Solo Buscar necesita captura. Placa, Proyecto y árbol tienen su propio F2
    // y deben resolverlo antes del aviso de pieza bloqueada.
    const fromSearch = (e: KeyboardEvent) => {
      if (e.key === 'F2' && e.target instanceof HTMLInputElement &&
          e.target.matches('#kura-shapes-panel .kura-scene-search-input')) rename(e, true);
    };
    const ifLocked = (e: KeyboardEvent) => rename(e, false);
    document.addEventListener('keydown', fromSearch, true);
    document.addEventListener('keydown', ifLocked);
    return () => {
      document.removeEventListener('keydown', fromSearch, true);
      document.removeEventListener('keydown', ifLocked);
    };
  }, [enabled]);
}

export function useFocoPanelKeys(scene: boolean, inspector: boolean, project: boolean) {
  const inspectorUnderProject = useRef(false);
  useEffect(() => {
    if (!scene) return;
    const closeScene = (e: KeyboardEvent) => {
      if (!takesEscape(e, `#kura-shapes-panel, ${SCENE_BUTTON}, ${COUNTER}`)) return;
      const state = useKuraStore.getState();
      if (state.sceneFilter && e.target instanceof HTMLElement && e.target.closest(TREE)) {
        state.setSceneFilter('');
        return;
      }
      closeFocoScene(true);
    };
    // Solo el árbol necesita captura: su Esc quita la selección. F2 conserva su propio Esc.
    const protectSelection = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !(e.target instanceof HTMLElement) || !e.target.closest(TREE)) return;
      if (!e.target.isContentEditable && !e.target.closest('input, textarea, select')) closeScene(e);
    };
    // Recibir solo el Esc que el buscador compartido deje pasar tras tratar su filtro.
    document.addEventListener('keydown', protectSelection, true);
    document.addEventListener('keydown', closeScene);
    // Supr puede desmontar la tarjeta o vaciar el árbol. Antes de perder el foco,
    // conservarlo en el botón de la lista para que Esc y O sigan disponibles.
    const unsubscribe = useKuraStore.subscribe((state, prev) => {
      if (state.objects.length >= prev.objects.length) return;
      const active = document.activeElement;
      if ((active?.closest('.foco-dock') && !state.selectedIds.length) ||
          (active?.closest(TREE) && !state.objects.length)) returnFocus(SCENE_BUTTON);
    });
    return () => {
      unsubscribe();
      document.removeEventListener('keydown', protectSelection, true);
      document.removeEventListener('keydown', closeScene);
    };
  }, [scene]);

  useEffect(() => {
    const resuming = inspectorUnderProject.current;
    inspectorUnderProject.current = inspector && project;
    if (!inspector || project) return;
    // Al soltar Proyecto, el cierre compartido enfoca su botón y reaparece el inspector.
    // Solo ese retorno admite otro Esc. Pasar por el botón con Tab no cierra la ficha.
    const projectButton = resuming ? document.activeElement?.closest('.kura-project-trigger') : null;
    let atProject = Boolean(projectButton);
    const leaveProject = () => { atProject = false; };
    projectButton?.addEventListener('blur', leaveProject, { once: true });
    const closeInspector = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !(e.target instanceof HTMLElement)) return;
      if (e.target.isContentEditable || e.target.closest('input, textarea, select')) return;
      // Proyecto, las operaciones y las herramientas resuelven su propio cierre en el código común.
      const scope = atProject ? '.kura-project-trigger' : OBJECT_PANEL;
      if (!takesEscape(e, scope)) return;
      const origin = useFocoLayout.getState().inspectorFromDock;
      useFocoLayout.setState({ inspector: false });
      // La ficha de la pieza estaba oculta mientras se veía el inspector completo.
      if (origin) requestAnimationFrame(() => returnFocus(DETAILS_BUTTON, '.foco-dock .foco-more'));
      else returnFocus(DETAILS_BUTTON);
    };
    document.addEventListener('keydown', closeInspector);
    return () => {
      projectButton?.removeEventListener('blur', leaveProject);
      document.removeEventListener('keydown', closeInspector);
    };
  }, [inspector, project]);
}
