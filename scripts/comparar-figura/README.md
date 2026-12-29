# Comparación de Silueta y Cortador

Corre las mismas imágenes en la versión de trabajo y en `main`, y compara las piezas entre sí y contra la figura dibujada. Lo que
cambia respecto de `main` tiene que caer en una de las cinco reglas de [SILUETA_Y_CORTADOR.md](../../docs/diseno/SILUETA_Y_CORTADOR.md);
lo que no cae en ninguna hace fallar la corrida, igual que una imagen que sale mal contra el dibujo o peor que en `main`. También
falla si una pieza sale abierta, si se pierde una figura o si cambian el Relieve o la litofanía.

[excepciones.mjs](excepciones.mjs) nombra, una por una, las imágenes que no cumplen, con su motivo. Cada una vale solo para sus dos
contornos exactos: si uno cambia, vuelve a fallar.

Desde la raíz, en bash:

```
mkdir -p .eval-tmp/comparar-figura/main && git archive main src | tar -x -C .eval-tmp/comparar-figura/main
KURA_DIBUJAR=1 npx vitest run -c scripts/comparar-figura/vitest.config.ts   # dibuja en Chrome, una sola vez
npx vitest run -c scripts/comparar-figura/vitest.config.ts                  # ocho grupos a la vez, cerca de medio minuto
node scripts/comparar-figura/informe.mjs                                    # informe y resultado
```

Las imágenes: 37 fijas, 400 al azar por semilla, 140 que Chrome dibuja y reduce como el panel (100 en PNG y 40 en JPG) y 10 reales.
Las salidas de `main` se guardan; si `main` cambia, borra `.eval-tmp/comparar-figura/main-salidas`.

| Variable | Qué cambia |
|---|---|
| `KURA_BASE`, `KURA_NUEVA` | Carpetas (con su `src`) de la versión de referencia y de la que se prueba |
| `KURA_SEMILLA`, `KURA_AZAR` | Primera semilla y cantidad de imágenes al azar |
| `KURA_SALIDA`, `KURA_BASE_SALIDAS`, `KURA_NAVEGADOR` | Dónde quedan los resultados, las salidas de `main` y las imágenes de Chrome |
| `KURA_CONTORNOS=1` | Guarda los contornos de todas las imágenes |
| `KURA_FUENTE_FINA` | Fuente de trazo fino; por defecto Arial de Windows |

Las piezas se comparan en puntos de la imagen: `vitest.config.ts` agrega, solo en esta corrida, un gancho a
`generators.ts` justo antes del comentario «Ajuste al tamaño pedido».
