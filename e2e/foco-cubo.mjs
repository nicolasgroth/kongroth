/**
 * @file e2e/foco-cubo.mjs
 * @description Regresión del cubo de orientación en Clásico y Foco, con idiomas, temas y cámara.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const host = '127.0.0.1';
const port = 5290;
const servidor = await createServer({ logLevel: 'error', server: {
  host, port, strictPort: true, open: false, hmr: false,
} });
let browser;

// Espiar únicamente el dibujo de texto de las caras en el navegador desechable.
// Conservar valores escalares, nunca el lienzo ni la textura de Three.
async function iniciar(page) {
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(6000);
    window.__mapas = new WeakMap();
    window.__dibujos = 0;
    const escribir = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.width === 128 && this.canvas.height === 128 && args[1] === 64 && args[2] === 76) {
        const fondo = this.getImageData(2, 2, 1, 1).data.slice(0, 3).join(',');
        window.__dibujos++;
        window.__mapas.set(this.canvas, { texto: args[0], tinta: this.fillStyle, fondo });
      }
      return escribir.apply(this, args);
    };
  });
  await page.goto('http://' + host + ':' + port, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.getByText('Manifold WASM Listo').waitFor({ timeout: 90000 });
  await page.locator('.kura-splash-overlay').waitFor({ state: 'detached' });
  await page.locator('.kura-viewport-canvas canvas').waitFor();
  await page.evaluate(async () => {
    const urls = performance.getEntriesByType('resource').map(e => e.name);
    const url = parte => urls.findLast(n => n.includes(parte));
    const { _roots } = await import(url('react-three_fiber.js'));
    window.__visor = _roots.get(document.querySelector('.kura-viewport-canvas canvas')).store;
    // El cubo usa una escena auxiliar. Leer los seis materiales en el
    // orden de la geometría evita confundir un dibujo descartado con el visible.
    const { gl, scene } = window.__visor.getState();
    const render = gl.render;
    gl.render = function (escena, camara) {
      const resultado = render.call(this, escena, camara);
      if (escena !== scene && camara.isOrthographicCamera) {
        escena.traverseVisible(o => {
          if (!Array.isArray(o.material) || o.material.length !== 6) return;
          const caras = o.material.map(m => window.__mapas.get(m.map?.image));
          if (caras.every(Boolean)) {
            window.__visibles = caras;
            window.__ultimoCubo = performance.now();
          }
        });
      }
      return resultado;
    };
    window.__s = (await import(url('/src/store/useKuraStore.ts'))).useKuraStore;
    const { t } = await import('/src/i18n/index.ts');
    window.__rotulos = lang => ['right', 'left', 'top', 'bottom', 'front', 'back']
      .map(k => t(lang, 'viewcube.' + k).toUpperCase());
    window.__direccion = () => {
      const { camera, controls } = window.__visor.getState();
      return camera.position.clone().sub(controls.target).normalize().toArray();
    };
    window.__s.getState().setColorScheme('dark');
  });
  await page.waitForFunction(() => window.__s.getState().colorScheme === 'dark');
}

async function comprobarCaras(page, idioma, tema) {
  const tinta = tema === 'dark' ? '#e2e8f0' : '#06101c';
  const fondo = tema === 'dark' ? '23,32,46' : '115,148,179';
  const esperadas = await page.evaluate(([lang, color]) => {
    window.__visibles = null;
    window.__s.getState().setLanguage(lang);
    window.__s.getState().setColorScheme(color);
    return window.__rotulos(lang);
  }, [idioma, tema]);
  await page.waitForFunction(() => window.__visibles && performance.now() - window.__ultimoCubo > 100);
  const dibujadas = await page.evaluate(() => window.__visibles);
  assert.deepEqual(dibujadas.map(x => x.texto), esperadas, idioma);
  assert.ok(dibujadas.every(c => c.tinta === tinta && c.fondo === fondo), tema);
}

async function escena(page) {
  const pasos = await page.evaluate(() => {
    window.__dibujos = 0;
    return window.__s.getState().past.length;
  });
  // Forzar actualizaciones distintas del visor y comprobar que se dibuja la escena.
  for (const x of [12, -10, 0]) {
    const cuadro = await page.evaluate(valor => {
      const s = window.__s.getState();
      const f = window.__visor.getState().gl.info.render.frame;
      s.setObjectTransform(s.objects[0].id, { position: [valor, 10, 0] }, true);
      return f;
    }, x);
    await page.waitForFunction(([f, valor]) => window.__visor.getState().gl.info.render.frame > f &&
      window.__s.getState().objects[0].position[0] === valor, [cuadro, x]);
  }
  await page.waitForFunction(() => performance.now() - window.__ultimoCubo > 350);
  const estado = await page.evaluate(() => ({ pasos: window.__s.getState().past.length, caras: window.__dibujos }));
  assert.equal(estado.pasos, pasos + 3);
  return estado.caras;
}

async function navegar(page) {
  const vistas = page.locator('.kura-viewcube-keys button');
  await vistas.first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__direccion()[1] > 0.999);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const [x, y, z] = window.__direccion();
    return z > 0 && Math.abs(x / z - 0.72 / 0.85) < 0.002 && Math.abs(y / z - 0.62 / 0.85) < 0.002;
  });
  // Centro de la cara frontal en perspectiva isométrica, proyectado en el
  // cubo ortográfico de 60 px con los márgenes configurados en SceneContent.
  const punto = await page.evaluate(() => {
    const { camera, gl } = window.__visor.getState();
    const lienzo = gl.domElement.getBoundingClientRect();
    const cara = camera.position.clone().set(0, 0, 30).applyQuaternion(camera.quaternion.clone().invert());
    return [lienzo.right - 62 + cara.x, lienzo.top + 118 - cara.y];
  });
  await page.mouse.click(...punto);
  await page.waitForFunction(() => window.__direccion()[2] > 0.999);
}

try {
  await servidor.listen();
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, locale: 'es-CL' });
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await iniciar(page);
  const creada = await page.evaluate(async () => {
    const r = await window.__s.getState().executeCommand({ id: 'qa42', command: 'create_primitive',
      params: { type: 'box', width: 20, height: 20, depth: 20, position: [0, 10, 0] } });
    return r.ok;
  });
  assert.ok(creada);
  const caras = [];
  for (const foco of [false, true]) {
    if (foco) await page.getByTestId('layout-switch').click();
    await page.locator('.foco-spaces').waitFor({ state: foco ? 'visible' : 'hidden' });
    for (const lang of ['en', 'de', 'fr', 'hi', 'zh', 'es']) await comprobarCaras(page, lang, 'dark');
    await comprobarCaras(page, 'es', 'light');
    await comprobarCaras(page, 'es', 'dark');
    caras.push(await escena(page));
    await navegar(page);
    console.log(foco ? 'Foco' : 'Clásico', '6 idiomas, 2 temas, teclado y clic. Rótulos redibujados al mover:', caras.at(-1));
  }
  assert.deepEqual(errores, []);
  assert.deepEqual(caras, [0, 0], 'Mover la pieza no debe regenerar el cubo');
} finally {
  try { await browser?.close(); } finally { await servidor.close(); }
}
