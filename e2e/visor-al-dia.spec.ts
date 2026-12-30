/**
 * @file e2e/visor-al-dia.spec.ts
 * @description Pantalla atrasada: después de cada acción espera a que el visor descanse, guarda lo que se ve, obliga a dibujar
 * de nuevo y compara. Si algo cambió, la pantalla mostraba lo anterior y la acción falla. Recorre la lista fija de acciones
 * de docs/diseno/VISOR_BAJO_DEMANDA.md en Clásico y en Foco. Con `KURA_VISOR=puro` apaga los avisos de dibujo y exige lo
 * contrario: que la prueba vea atrasados los casos 1 a 10 del inventario. Con `KURA_FOTOS=<carpeta>` guarda la imagen final
 * de cada acción, para compararla con la de otra versión. Quien cambie la escena sin pasar por React suma aquí su acción.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { modulesStorageState } from './modulesStorageState';
import { aPixel } from './qa12-helpers';
import { abrir, cmd } from './qa25a-helpers';
import { importarStl, stlCubes } from './ux-escena-helpers';
import { camaraQuieta, ponerCamara, type Punto } from './visor-helpers';
import { atrasada, comparar, descansar, forzar, foto, instalarSonda, navegadorDePrueba, png } from './visor-sonda';
import { munecoStl } from './zonasMunecoStl';

const PURO = process.env.KURA_VISOR === 'puro';
const FOTOS = process.env.KURA_FOTOS;
const TEMA = process.env.KURA_TEMA === 'claro' ? 'light' : 'dark';
const ANCHO = Number(process.env.KURA_ANCHO ?? 1024);
const URL = process.env.KURA_URL ?? 'http://127.0.0.1:5189/';

test.use({
  ...navegadorDePrueba(),
  viewport: { width: ANCHO, height: ANCHO === 1024 ? 768 : 900 },
  storageState: modulesStorageState(URL, ['kura.split-zones']),
});
test.describe.configure({ timeout: 400_000 });

const S = <T,>(page: Page, fn: (s: any) => T): Promise<T> =>
  page.evaluate((src) => (0, eval)(`(${src})`)((window as any).__s.getState()), fn.toString());

/** Lleva la cuenta de las acciones de una prueba: qué acción quedó atrasada y a qué caso del inventario corresponde. */
class Recorrido {
  readonly atrasadas: string[] = [];
  readonly vistos = new Set<number>();
  readonly esperados = new Set<number>();
  private n = 0;

  private constructor(readonly page: Page, readonly nombre: string, readonly software: boolean, readonly errores: string[]) {}

  static async empezar(page: Page, foco: boolean, nombre: string): Promise<Recorrido> {
    await page.addInitScript(() => localStorage.setItem('kura3d-recent-remember', '0'));
    const errores = await abrir(page);
    await page.evaluate((t) => (window as any).__s.getState().setColorScheme(t), TEMA);
    if (foco) await page.getByTestId('layout-switch').click();
    await expect(page.locator('.foco-spaces')).toBeVisible({ visible: foco });
    const entorno = await instalarSonda(page);
    if (PURO) await apagarAvisos(page);
    return new Recorrido(page, `${nombre}-${foco ? 'foco' : 'clasico'}`, entorno.software, errores);
  }

  /** Hace la acción, espera el descanso y comprueba que la pantalla esté al día. `caso`: número del inventario que prueba. */
  async accion(que: string, hacer: () => Promise<unknown>, caso?: number): Promise<void> {
    const { page, software } = this;
    await descansar(page, 600);
    if (caso) this.esperados.add(caso);
    await hacer();
    await this.comprobar(que, caso);
  }

  private async comprobar(que: string, caso?: number): Promise<void> {
    const { page, software } = this;
    const descanso = await descansar(page, software ? 1500 : 700, 60_000);
    await foto(page, 'antes');
    await forzar(page, 2);
    await descansar(page, 300, 60_000);
    await foto(page, 'despues');
    const d = await comparar(page, 'antes', 'despues', software);
    this.n += 1;
    if (atrasada(d, software)) {
      this.atrasadas.push(`${que}: ${d.sobreMargen} puntos en ${JSON.stringify(d.caja)} ${d.aparte.join(' ')}`);
      if (caso) this.vistos.add(caso);
    }
    if (process.env.KURA_DETALLE) console.log(`${this.nombre} · ${que} · ${atrasada(d, software) ? 'ATRASADA' : 'al día'} · ${d.sobreMargen}/${d.puntos} · dibujos ${descanso.dibujos} · ${Math.round(descanso.ms)} ms`);
    if (FOTOS) {
      mkdirSync(join(FOTOS, this.nombre), { recursive: true });
      const archivo = join(FOTOS, this.nombre, `${String(this.n).padStart(2, '0')}-${que.replace(/[^\p{L}\p{N}]+/gu, '-')}`);
      writeFileSync(`${archivo}.png`, await png(page, 'antes'));
      if (atrasada(d, software)) writeFileSync(`${archivo}.forzada.png`, await png(page, 'despues'));
    }
  }

  terminar(): void {
    if (PURO) {
      expect([...this.esperados].filter((c) => !this.vistos.has(c)), `casos que la prueba no vio (atrasadas: ${this.atrasadas.join(' | ')})`).toEqual([]);
      return;
    }
    expect(this.atrasadas, 'acciones con la pantalla atrasada').toEqual([]);
    expect(this.errores.filter((e) => !/favicon/i.test(e)), 'consola sin errores').toEqual([]);
  }
}

/** Bajo demanda puro: el visor solo dibuja cuando React Three Fiber lo pide por su cuenta. */
async function apagarAvisos(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const w = window as any;
    const modulo = await import(/* @vite-ignore */ '/src/store/viewportWake.ts').catch(() => null);
    modulo?.connectViewport(null);
    const st = w.__r3f.getState();
    // `ViewportWake` también alarga medio segundo los dibujos que pide React Three Fiber: aquí se saca su paso por cuadro.
    const pasos = st.internal.subscribers;
    const propio = pasos.findIndex((p: any) => String(p.ref.current).includes('settleInertia'));
    if (modulo && propio < 0) throw new Error('no se encontró el paso por cuadro de ViewportWake');
    if (modulo) pasos.splice(propio, 1);
    st.setFrameloop('demand');
  });
  await descansar(page, 800);
}

/** Cubo por comando. `posicion` va en ejes del usuario (Z arriba); `ponerCamara` y `aPixel`, en los del motor (Y arriba). */
const caja = async (page: Page, nombre: string, posicion: Punto, extra: Record<string, unknown> = {}): Promise<string> =>
  (await cmd(page, 'create_primitive', { type: 'box', width: 20, height: 20, depth: 20, name: nombre, position: posicion, ...extra })).id as string;
/**
 * La pieza nueva cuenta su edad desde que la crea el store. En un equipo lento el primer dibujo llega cuando la aparición
 * (250 ms) ya terminó: aquí la edad parte algo después, como la vería un equipo rápido.
 */
const reciénNacidas = (page: Page) => page.evaluate(() => {
  const s = (window as any).__s;
  const vistas = new Set(Object.keys(s.getState().spawnedAtById));
  s.subscribe((n: any) => {
    const nueva = Object.keys(n.spawnedAtById).find((id) => !vistas.has(id));
    if (!nueva) return;
    vistas.add(nueva);
    s.setState({ spawnedAtById: { ...n.spawnedAtById, [nueva]: Date.now() + 700 } });
  });
});
const elegir = (page: Page, ids: string[]) => page.evaluate((i) => (window as any).__s.getState().setSelection(i), ids);
const sinAvisos = (page: Page) => page.evaluate(() => (window as any).__s.getState().dismissAllToasts());
const libre = (page: Page) => expect.poll(() => S(page, (s) => s.busyOperation), { timeout: 120_000 }).toBeNull();
/** Foco en el visor sin tocarlo con el ratón, para que las teclas lleguen a los atajos. */
const soltarFoco = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
const tecla = async (page: Page, k: string) => { await soltarFoco(page); await page.keyboard.press(k); };

async function arrastrar(page: Page, de: { x: number; y: number }, dx: number, dy: number, boton: 'left' | 'right' = 'left', soltar = true): Promise<void> {
  await page.mouse.move(de.x, de.y);
  await page.mouse.down({ button: boton });
  await page.mouse.move(de.x + dx, de.y + dy, { steps: 8 });
  if (soltar) await page.mouse.up({ button: boton });
}

/** Punto de pantalla del agarre `nombre` del manipulador. */
const agarre = (page: Page, nombre: string) => page.evaluate((n) => {
  const st = (window as any).__r3f.getState();
  let g: any = null;
  st.scene.traverse((o: any) => { if (o.picker && o.gizmo && o.mode) g = o; });
  const picker = g.picker[g.mode];
  picker.updateWorldMatrix(true, true);
  const m = picker.children.find((c: any) => c.name === n);
  m.geometry.computeBoundingSphere();
  st.camera.updateMatrixWorld();
  const p = m.geometry.boundingSphere.center.clone().applyMatrix4(m.matrixWorld).project(st.camera);
  const r = st.gl.domElement.getBoundingClientRect();
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
}, nombre);

for (const foco of [false, true]) {
  const interfaz = foco ? 'Foco' : 'Clásico';

  test(`cámara (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'camara');
    await caja(page, 'A', [-30, 0, 0]);
    await caja(page, 'B', [30, 0, 0]);
    await caja(page, 'C', [0, 0, 40], { height: 45 });
    await elegir(page, []);
    await sinAvisos(page);
    for (const k of ['1', '2', '7', '3']) await r.accion(`vista ${k}`, () => tecla(page, k), 1);
    const centro = await aPixel(page, [0, 10, 0]);
    await r.accion('alejar con la rueda', async () => { await page.mouse.move(centro.x, centro.y); await page.mouse.wheel(0, 600); });
    await r.accion('encuadrar con F', () => tecla(page, 'f'), 1);
    const lienzo = (await page.locator('.kura-viewport-canvas canvas').boundingBox())!;
    const vacio = { x: lienzo.x + lienzo.width * 0.2, y: lienzo.y + lienzo.height * 0.72 };
    await r.accion('girar', () => arrastrar(page, vacio, 90, -30));
    await r.accion('desplazar', () => arrastrar(page, vacio, 40, 25, 'right'));
    // El cubo de vistas queda arriba a la derecha: margen [62, 118] desde el borde del lienzo.
    await page.waitForTimeout(5000);
    const posicion = () => page.evaluate(() => (window as any).__r3f.getState().camera.position.toArray() as Punto);
    const antes = await posicion();
    await r.accion('clic en el cubo tras 5 s quieto', () => page.mouse.click(lienzo.x + lienzo.width - 62, lienzo.y + 118));
    const despues = await posicion();
    expect(Math.hypot(...despues.map((v, i) => v - antes[i])), 'el cubo giró la cámara').toBeGreaterThan(5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const k of ['1', '3']) await r.accion(`vista ${k} con movimiento reducido`, () => tecla(page, k));
    r.terminar();
  });

  test(`piezas (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'piezas');
    let a = '';
    await r.accion('crear la primera', async () => { a = await caja(page, 'A', [-25, 0, 0]); });
    // Desde lejos la segunda ya cabe a la vista: la cámara no se mueve y solo la pieza crece (caso 2).
    await ponerCamara(page, [70, 110, 150], [0, 10, 0]);
    await r.accion('crear otra a la vista', async () => { await reciénNacidas(page); await caja(page, 'B', [25, 0, 0]); }, 2);
    await r.accion('importar', async () => {
      await importarStl(page, 'cubo.stl', stlCubes([[0, 0, 0]], 16));
      await expect.poll(() => S(page, (s) => s.objects.length), { timeout: 60_000 }).toBe(3);
      await libre(page);
    });
    await sinAvisos(page);
    await r.accion('elegir desde los datos', () => elegir(page, [a]));
    const barra = (si: boolean) => page.evaluate(async (v) => {
      (await import('/src/store/floatingBarState.ts')).useFloatingBarPrefs.setState({ enabled: v });
    }, si);
    await r.accion('apagar la barra junto al objeto', () => barra(false));
    await r.accion('encender la barra junto al objeto', () => barra(true), 6);
    await r.accion('duplicar', () => tecla(page, 'Control+d'));
    await r.accion('ocultar', () => tecla(page, 'Shift+H'));
    await r.accion('volver a mostrar', () => tecla(page, 'Shift+H'));
    await r.accion('borrar', () => tecla(page, 'Delete'));
    await r.accion('deshacer', () => tecla(page, 'Control+z'));
    await r.accion('rehacer', () => tecla(page, 'Control+y'));
    await elegir(page, []);
    await sinAvisos(page);
    await camaraQuieta(page);
    const p = await aPixel(page, [-25, 20, 0]);
    await r.accion('elegir desde el visor', () => page.mouse.click(p.x, p.y));
    await r.accion('elegir otra', () => elegir(page, [a]));
    await r.accion('cambiar el color', () => page.evaluate((id) => (window as any).__s.getState().updateObjectMeta(id, { color: '#ff00aa' }), a));
    r.terminar();
  });

  test(`mover (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'mover');
    const a = await caja(page, 'A', [-25, 0, 0]);
    const b = await caja(page, 'B', [25, 0, 0]);
    await page.waitForTimeout(700);
    await ponerCamara(page, [60, 90, 130], [0, 10, 0]);
    await elegir(page, [a]);
    await sinAvisos(page);
    const cara = await aPixel(page, [-31, 20, 6]);
    await r.accion('arrastrar una pieza', () => arrastrar(page, cara, 25, 18));
    for (const [modo, t, eje] of [['mover', 'm', 'X'], ['girar', 'r', 'Y'], ['escalar', 's', 'Y']] as const) {
      await r.accion(`manipulador de ${modo}`, () => tecla(page, t));
      const g = await agarre(page, eje);
      await r.accion(`${modo} con el manipulador`, () => arrastrar(page, g, modo === 'escalar' ? 0 : 22, modo === 'escalar' ? -22 : 8), 5);
    }
    await tecla(page, 'm');
    await r.accion('elegir dos piezas', () => elegir(page, [a, b]));
    const grupo = await agarre(page, 'X');
    await r.accion('mover un grupo con el manipulador', () => arrastrar(page, grupo, 25, 10));
    const cancelado = await agarre(page, 'X');
    await r.accion('cancelar un arrastre con Escape', async () => {
      await arrastrar(page, cancelado, 40, 10, 'left', false);
      await page.keyboard.press('Escape');
      await page.mouse.up();
    });
    await r.accion('un rato después de cancelar', () => page.waitForTimeout(2500));
    await r.accion('mover con las flechas', () => tecla(page, 'ArrowRight'));
    r.terminar();
  });

  test(`pintar (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'pintar');
    // Malla fina: con triángulos chicos el pincel no subdivide y el trazo va en vivo.
    const e = (await cmd(page, 'create_primitive', { type: 'sphere', radius: 25, segments: 96, name: 'Esfera', position: [0, 0, 0], color: '#38bdf8' })).id as string;
    await page.waitForTimeout(800);
    await page.evaluate(() => (window as any).__s.getState().setPaintSettings({ paintColor: '#ff2200', paintRadiusMm: 5, paintRefineEdge: false }));
    await elegir(page, [e]);
    await tecla(page, 'p');
    await expect.poll(() => S(page, (s) => s.activeTool)).toBe('paint');
    await sinAvisos(page);
    await camaraQuieta(page);
    const c = await aPixel(page, [8, 32, 20]);
    await r.accion('poner el pincel sobre la pieza', () => page.mouse.move(c.x, c.y, { steps: 3 }), 4);
    await r.accion('cambiar el radio', () => tecla(page, ']'), 4);
    await r.accion('trazo sin soltar', async () => { await page.mouse.down(); await page.mouse.move(c.x + 30, c.y + 12, { steps: 6 }); }, 3);
    await r.accion('soltar el trazo', () => page.mouse.up());
    const fuera = await page.locator('.kura-viewport-canvas canvas').boundingBox();
    await r.accion('sacar el pincel de la pieza', () => page.mouse.move(fuera!.x + 30, fuera!.y + fuera!.height - 60, { steps: 3 }), 4);
    await r.accion('deshacer el trazo', () => tecla(page, 'Control+z'));
    r.terminar();
  });

  test(`vista de corte, medir y agregados (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'herramientas');
    const a = await caja(page, 'A', [-25, 0, 0]);
    await caja(page, 'B', [25, 0, 0]);
    await page.waitForTimeout(800);
    await elegir(page, []);
    await sinAvisos(page);
    await camaraQuieta(page);
    const sesion = (patch: Record<string, unknown>) => page.evaluate(async (p) => {
      const { useSectionViewSession } = await import('/src/store/modules/sectionView/sectionViewSession.ts');
      useSectionViewSession.setState(p as any);
    }, patch);
    await r.accion('abrir la vista de corte', () => tecla(page, 'x'));
    await r.accion('mover el plano', () => page.evaluate(() => (window as any).__s.getState().setSectionPlane({ heightMm: 14 })));
    await r.accion('invertir lado', () => sesion({ flipped: true }));
    await r.accion('inclinar', () => sesion({ orientation: 'tilted', tiltDeg: 30, turnDeg: 20, positionMm: 5 }));
    await r.accion('cerrar la vista de corte', () => tecla(page, 'x'));
    await r.accion('entrar a Medir', () => tecla(page, 'd'));
    const m1 = await aPixel(page, [-20, 20, 5]);
    const m2 = await aPixel(page, [20, 20, 5]);
    await r.accion('pasar por una pieza con Medir', () => page.mouse.move(m1.x, m1.y, { steps: 3 }));
    await r.accion('medir entre dos puntos', async () => { await page.mouse.click(m1.x, m1.y); await page.mouse.click(m2.x, m2.y); });
    await r.accion('salir de Medir', () => tecla(page, 'v'));
    for (const [nombre, archivo, abrirPanel, cerrarPanel] of [
      ['imán', '/src/store/magnetPanel.ts', 'openMagnetPanel', 'closeMagnetPanel'],
      ['torreta', '/src/store/screwBossPanel.ts', 'openScrewBossPanel', 'closeScrewBossPanel'],
    ] as const) {
      const llamar = (fn: string) => page.evaluate(async ([ruta, f]) => { (await import(/* @vite-ignore */ ruta))[f](); }, [archivo, fn] as const);
      await llamar(abrirPanel);
      await camaraQuieta(page);
      const cara = await aPixel(page, [-25, 20, 0]);
      await r.accion(`fantasma de ${nombre}`, () => page.mouse.move(cara.x, cara.y, { steps: 3 }));
      await r.accion(`cerrar ${nombre}`, () => llamar(cerrarPanel));
    }
    expect(await S(page, (s) => s.objects.length)).toBe(2);
    expect(a).toBeTruthy();
    r.terminar();
  });

  test(`dividir (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'dividir');
    await page.evaluate(async () => { await (window as any).__s.getState().createPrimitive('box', { width: 440, height: 440, depth: 440 }, {}); });
    await page.evaluate(() => (window as any).__s.getState().requestCameraPreset('fit'));
    await page.waitForTimeout(900);
    await sinAvisos(page);
    const rotulos = () => page.locator('.kura-split-label').count();
    await r.accion('abrir Dividir con sus planos y rótulos', async () => {
      await page.evaluate(() => (window as any).__s.getState().setActiveDialog('splitForBed'));
      await expect.poll(rotulos, { timeout: 60_000 }).toBeGreaterThan(0);
    });
    const mostrarRotulos = (si: boolean) => page.evaluate((v) => (window as any).__s.getState().setSplitLabels(v), si);
    await r.accion('ocultar los rótulos', () => mostrarRotulos(false));
    await r.accion('mostrar los rótulos', () => mostrarRotulos(true), 8);
    await r.accion('cambiar el idioma de los rótulos', () => page.evaluate(() => (window as any).__s.getState().setLanguage('en')));
    await page.evaluate(() => (window as any).__s.getState().setLanguage('es'));
    await r.accion('dividir', async () => {
      await page.locator('.kura-split-panel').getByRole('button', { name: 'Dividir', exact: true }).click();
      await expect.poll(() => S(page, (s) => s.objects.filter((o: any) => o.metadata?.split).length), { timeout: 120_000 }).toBeGreaterThan(1);
      await libre(page);
    });
    const separar = page.locator('.kura-split-assembly input[type="range"]').first();
    if (await separar.isVisible()) {
      await r.accion('separar las piezas', () => separar.fill('60'));
      await r.accion('animar la separación y parar', async () => {
        const boton = page.locator('.kura-split-assembly .kura-mini-icon-btn').first();
        await boton.click();
        await page.waitForTimeout(700);
        await boton.click();
      });
      // La animación se detiene donde la pilla el clic: esta deja una imagen que sí se puede comparar entre versiones.
      await r.accion('fijar la separación tras animar', () => separar.fill('40'));
    } else await r.accion('separar las piezas', () => page.evaluate(() => { const s = (window as any).__s.getState(); s.setSplitExplode(s.objects.find((o: any) => o.metadata?.split).metadata.split.groupId, 0.6); }));
    r.terminar();
  });

  test(`dividir por zonas (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'zonas');
    await importarStl(page, 'muneco.stl', await munecoStl());
    await expect.poll(() => S(page, (s) => s.objects.length), { timeout: 60_000 }).toBe(1);
    await libre(page);
    await page.waitForTimeout(900);
    await sinAvisos(page);
    await page.evaluate(() => (window as any).__s.getState().setActiveDialog('splitForBed'));
    const panel = page.locator('.kura-split-panel');
    await panel.getByLabel('Cómo cortar').selectOption('zones');
    const editor = page.getByTestId('zones-editor');
    await r.accion('detectar zonas', async () => {
      await editor.getByRole('button', { name: 'Detectar' }).click();
      await expect(page.locator('.kura-zones-row')).toHaveCount(6, { timeout: 120_000 });
    });
    const par = await page.evaluate(() => [...document.querySelectorAll('[data-testid="zone-boundary"]')]
      .map((li) => (li.getAttribute('data-zones') ?? '').split('|')).find((z) => z.includes('z1'))!);
    await r.accion('unir dos zonas', async () => {
      for (const id of par) await page.locator(`.kura-zones-row[data-zone-id="${id}"] input[type="checkbox"]`).check();
      await editor.getByRole('button', { name: 'Unir', exact: true }).click();
      await expect(page.locator('.kura-zones-row')).toHaveCount(5, { timeout: 60_000 });
    }, 9);
    r.terminar();
  });

  test(`entorno (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'entorno');
    const [bx, bz] = [-60, -40];
    const a = await caja(page, 'A', [0, 0, 0]);
    const b = await caja(page, 'B', [bx, -bz, 0], { width: 6, height: 6, depth: 6 });
    await page.waitForTimeout(800);
    await sinAvisos(page);
    await elegir(page, [a, b]);
    // Se deja la pieza chica bajo el panel de Medir: plegarlo y desplegarlo no cambia ningún dato ni la escena, solo lo que tapa.
    await tecla(page, 'd');
    const tapa = page.getByTestId('measure-panel');
    const plegar = tapa.locator('button[aria-expanded]');
    const zona = (await tapa.boundingBox())!;
    await plegar.click();
    const tapadas = () => page.evaluate(async () => [...(await import('/src/store/offscreenPieces.ts')).useOffscreenPieces.getState().ids].join());
    const lienzo = (await page.locator('.kura-viewport-canvas canvas').boundingBox())!;
    const meta = { x: zona.x + zona.width / 2, y: zona.y + zona.height * 0.7 };
    expect(meta.x, 'el panel está sobre el lienzo').toBeGreaterThan(lienzo.x);
    await ponerCamara(page, [bx, 260, bz + 0.1], [bx, 0, bz]);
    const [p, q] = [await aPixel(page, [bx, 0, bz]), await aPixel(page, [bx + 1, 0, bz + 1])];
    const mm = { x: (meta.x - p.x) / (q.x - p.x), z: (meta.y - p.y) / (q.y - p.y) };
    await ponerCamara(page, [bx - mm.x, 260, bz + 0.1 - mm.z], [bx - mm.x, 0, bz - mm.z]);
    await r.accion('desplegar un panel que tapa una pieza', () => plegar.click(), 7);
    expect(await tapadas(), 'el panel tapa la pieza chica').toBe(b);
    await r.accion('plegar el panel', () => plegar.click(), 7);
    expect(await tapadas(), 'la pieza chica vuelve a verse').toBe('');
    await tecla(page, 'v');
    const abrirPanel = (d: string | null) => page.evaluate((x) => (window as any).__s.getState().setActiveDialog(x), d);
    await r.accion('abrir el panel de Cortar', () => abrirPanel('cut'));
    await r.accion('cerrar el panel de Cortar', () => abrirPanel(null));
    await elegir(page, [a]);
    await page.evaluate(() => (window as any).__s.getState().requestCameraPreset('iso'));
    await page.waitForTimeout(600);
    await r.accion('plegar el panel derecho', () => page.evaluate(() => (window as any).__s.getState().toggleRightInspector()));
    await r.accion('desplegar el panel derecho', () => page.evaluate(() => (window as any).__s.getState().toggleRightInspector()));
    const { width, height } = page.viewportSize()!;
    await r.accion('agrandar la ventana', () => page.setViewportSize({ width: width + 160, height: height + 60 }));
    await r.accion('volver al tamaño', () => page.setViewportSize({ width, height }));
    await r.accion('cambiar el tema', () => page.evaluate((t) => (window as any).__s.getState().setColorScheme(t), TEMA === 'dark' ? 'light' : 'dark'));
    await r.accion('volver al tema', () => page.evaluate((t) => (window as any).__s.getState().setColorScheme(t), TEMA));
    await r.accion('cambiar el idioma', () => page.evaluate(() => (window as any).__s.getState().setLanguage('de')));
    await page.evaluate(() => (window as any).__s.getState().setLanguage('es'));
    await r.accion('cambiar la cama', () => page.evaluate(() => (window as any).__s.getState().setPrinterProfile('bambu-a1-mini')));
    await r.accion('ocultar la cama', () => tecla(page, 'b'));
    await r.accion('mostrar la cama', () => tecla(page, 'b'));
    await r.accion('crear una placa', () => page.evaluate(() => { (window as any).__s.getState().createPlate({ name: 'Dos' }); }));
    await r.accion('volver a la primera placa', () => page.evaluate(() => { const s = (window as any).__s.getState(); if (s.plates[0]) s.setActivePlate(s.plates[0].id); }));
    await r.accion('perder y recuperar la tarjeta gráfica', async () => {
      await page.evaluate(async () => {
        const ext = (window as any).__sonda.gl.getContext().getExtension('WEBGL_lose_context');
        ext.loseContext();
        await new Promise((ok) => { setTimeout(ok, 400); });
        ext.restoreContext();
        await new Promise((ok) => { setTimeout(ok, 400); });
      });
    });
    r.terminar();
  });

  test(`por comando, sin tocar el ratón (${interfaz})`, async ({ page }) => {
    const r = await Recorrido.empezar(page, foco, 'comando');
    let id = '';
    await r.accion('crear', async () => { id = await caja(page, 'A', [0, 0, 0]); });
    await r.accion('mover', () => cmd(page, 'transform_object', { objectId: id, position: [30, 0, 10] }));
    await r.accion('capturar', async () => {
      const captura = await cmd(page, 'capture_viewport');
      expect(JSON.stringify(captura).length).toBeGreaterThan(5000);
    }, 10);
    r.terminar();
  });
}
