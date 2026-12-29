/**
 * @file src/components/viewport/ViewportWake.tsx
 * @description Decide cuándo dibuja el visor, dentro del Canvas en modo bajo demanda: mientras algo cambia dibuja seguido, sigue
 * un poco más y descansa (la cuenta está en `viewportRest.ts`). Lo despiertan los avisos de `wakeViewport`, los gestos y la rueda sobre
 * el visor, el cambio de tamaño, volver a la ventana y recuperar la tarjeta gráfica. Un dibujo que pidió otro (React Three
 * Fiber al cambiar la escena, o la inercia de la cámara) cuenta como actividad.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { useEffect, useRef } from 'react';
import { addEffect, useFrame, useThree } from '@react-three/fiber';
import { useFocoLayout } from '../../store/focoLayout';
import { connectViewport, wakeViewport, watchStore } from '../../store/viewportWake';
import { ViewportRest } from './viewportRest';

/**
 * La inercia de la cámara sigue avanzando después de que los controles dejan de avisar. Antes de descansar se aplica de una vez
 * lo que queda, para que la imagen quieta sea la misma que con dibujo continuo y no se corra en el próximo cambio. Con dibujos
 * rápidos son micras; donde cada uno tarda más que el plazo, puede ser un tramo a la vista.
 */
function settleInertia(controls: unknown): void {
  const orbit = controls as { enableDamping?: boolean; update?: () => void } | null;
  if (!orbit?.enableDamping || !orbit.update) return;
  orbit.enableDamping = false;
  orbit.update();
  orbit.enableDamping = true;
}

export const ViewportWake = () => {
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const rest = useRef(new ViewportRest());

  useEffect(() => {
    connectViewport(() => {
      rest.current.wake(performance.now());
      get().invalidate();
    });
    wakeViewport();
    // `focoLayout` se crea con el `create` de zustand y es del diseño Foco, que va por su propio carril: se vigila desde aquí.
    const unwatch = watchStore(useFocoLayout);
    // El cubo de vistas avanza según el tiempo desde el último dibujo: el primero tras un rato quieto parte de cero. Se pone
    // justo antes de dibujar para que los pasos que siguen sean cuadros enteros y el giro termine donde con dibujo continuo.
    const restartClock = addEffect(() => {
      const { clock, frameloop } = get();
      if (frameloop === 'demand' && rest.current.resting) clock.getDelta();
    });
    return () => {
      restartClock();
      unwatch();
      connectViewport(null);
    };
  }, [get]);

  useEffect(() => {
    wakeViewport();
  }, [size]);

  useEffect(() => {
    const canvas = gl.domElement;
    const surface = canvas.parentElement ?? canvas;
    let pressed = false;
    const press = () => {
      pressed = true;
      wakeViewport();
    };
    const drag = (e: PointerEvent) => {
      if (!pressed) return;
      // Sin botones apretados el gesto terminó, aunque el «soltar» se haya perdido al cambiar de ventana.
      pressed = e.buttons !== 0;
      wakeViewport();
    };
    const release = (e: PointerEvent) => {
      drag(e);
      pressed = false;
    };
    const visible = () => {
      if (!document.hidden) wakeViewport();
    };
    const passive = { capture: true, passive: true };
    surface.addEventListener('pointerdown', press, passive);
    surface.addEventListener('wheel', wakeViewport, passive);
    window.addEventListener('pointermove', drag, passive);
    window.addEventListener('pointerup', release, passive);
    window.addEventListener('pointercancel', release, passive);
    window.addEventListener('focus', wakeViewport);
    document.addEventListener('visibilitychange', visible);
    canvas.addEventListener('webglcontextrestored', wakeViewport);
    return () => {
      surface.removeEventListener('pointerdown', press, passive);
      surface.removeEventListener('wheel', wakeViewport, passive);
      window.removeEventListener('pointermove', drag, passive);
      window.removeEventListener('pointerup', release, passive);
      window.removeEventListener('pointercancel', release, passive);
      window.removeEventListener('focus', wakeViewport);
      document.removeEventListener('visibilitychange', visible);
      canvas.removeEventListener('webglcontextrestored', wakeViewport);
    };
  }, [gl]);

  useFrame(({ frameloop, invalidate, controls }) => {
    if (frameloop !== 'demand') return;
    if (rest.current.drawing(performance.now())) invalidate();
    else settleInertia(controls);
  });

  return null;
};
