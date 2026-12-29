/**
 * @file scripts/comparar-figura/excepciones.mjs
 * @description Las imágenes de la comparación que no cumplen y se aceptan una por una. Aceptadas por el autor el 29-dic-2026
 * (docs/EVALUACIONES.md, lote 9). No son una sexta regla ni cambian los criterios: cada una vale solo para su imagen y esos dos
 * contornos exactos, el de `main` y el nuevo; cualquier otra hace fallar la corrida.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

export const EXCEPCIONES = [
  { imagen: 'Disco y rayita opaca suelta 1×16', huella: '8d0d4513369f393f', motivo: 'exceptuada por el criterio 1: la rayita entra (regla 4) y achica la figura' },
  { imagen: 'Disco y rayita opaca suelta 1×30', huella: '58a24d97a69c1b0f', motivo: 'exceptuada por el criterio 1: la rayita entra (regla 4) y achica la figura' },
  { imagen: 'Texto chico (trazo de 1,3 puntos)', huella: '5142a3d778305f0b', motivo: 'exceptuada por el criterio 1: falta una parte de 14' },
  { imagen: '5036 texto fino, medio punto, transp. 36 %, rayitas, borde duro', huella: '49ed79b99f586c38', motivo: 'dos rayitas opacas suman más del 10 % de la tinta: las letras, al 36 % y de borde duro, salen cortadas (reglas 1 y 2), como la 5260' },
  { imagen: '5084 trazos, recta, transp., sombra, borde duro', huella: '84f4d950b7723d5e', motivo: 'falta un agujero dibujado de 0,8 puntos² (regla 4)' },
  { imagen: '5104 trazos, recta, transp. 64 %', huella: 'f424dca59c58728d', motivo: 'sobra un agujero: dos rayas se juntan donde el dibujo deja menos de un punto' },
  { imagen: '5105 trazos, recta, transp., sombra', huella: 'ac27a3bfbf497750', motivo: 'falta un agujero dibujado de 5,8 puntos² (regla 4)' },
  { imagen: '5112 trazos, medio punto, transp. 48 %, sombra', huella: '7180ae9fb6d39265', motivo: 'falta un agujero dibujado de 3,5 puntos² (regla 4)' },
  { imagen: '5153 trazos, girada, transp.', huella: 'abdeea6461bee46c', motivo: 'un agujero queda abierto: una raya de 1 punto se corta junto al cruce con otra' },
  { imagen: '5193 trazos, girada, transp. 65 %, sombra', huella: 'ff9556d2ad74893b', motivo: 'falta un agujero dibujado de 3,7 puntos² (regla 4)' },
  { imagen: '5236 trazos, recta, transp.', huella: '143038c5020837d8', motivo: 'falta un agujero dibujado de 5,6 puntos² (regla 4) y otro queda abierto: una raya de 1 punto se corta junto al cruce con otra' },
  { imagen: '5250 trazos, medio punto, transp. 92 %, sombra', huella: '4349dd9e1318a4c1', motivo: 'faltan dos agujeros dibujados de 1,7 y 5,7 puntos² (regla 4)' },
  { imagen: '5260 trazos, medio punto, transp. 34 %, rayitas, borde duro', huella: 'f6b09b8ae68d6263', motivo: 'dos rayitas opacas suman más del 10 % de la tinta y la figura, al 34 %, queda fuera (reglas 1 y 2); `main` la entregaba' },
  { imagen: '5302 trazos, girada, blanco, rayitas', huella: '14b84684d222eac8', motivo: 'faltan dos agujeros dibujados de 0,2 y 0,7 puntos² (regla 4)' },
  { imagen: '5316 trazos, recta, blanco, rayitas, borde duro', huella: '26c865660cbecf1b', motivo: 'falta un agujero dibujado de 0,9 puntos² (regla 4)' },
  { imagen: '5331 trazos, medio punto, transp.', huella: '814b55cde1132190', motivo: 'sobra un agujero: dos rayas se juntan donde el dibujo deja menos de un punto' },
  { imagen: '5338 trazos, recta, transp., sombra', huella: 'd7d67bc07aa18505', motivo: 'faltan dos agujeros: uno dibujado de 0,1 puntos² y otro de 9 que se cierra en su punta y baja del mínimo (regla 4)' },
  { imagen: '5371 trazos, recta, transp. 39 %, borde duro', huella: '32be0aa4ff984382', motivo: 'sobra un agujero: dos rayas se juntan donde el dibujo deja menos de un punto' },
  { imagen: '9023 trazos, medio punto, blanco, rayitas, desde 700', huella: '9f123280ddcfa7e1', motivo: 'falta un agujero dibujado de 1,2 puntos² (regla 4)' },
  { imagen: '9079 trazos, recta, transp. 61 %, sombra, desde 1024', huella: '71f4b3131d735743', motivo: 'falta un agujero dibujado de 1,9 puntos² (regla 4)' },
  { imagen: '9105 trazos, desde 140, JPG 90', huella: '173802fa010eab7c', motivo: 'falta un agujero dibujado de 6,2 puntos², que en la salida baja del mínimo (regla 4)' },
  { imagen: '9125 texto fino, desde 140, JPG 60', huella: 'f29dcc58ded237ba', motivo: 'falta una parte dibujada de 5,1 puntos² (regla 4)' },
  { imagen: '9132 trazos, desde 512, JPG 90', huella: '164c054acd1f8271', motivo: 'sobra un agujero: dos rayas se juntan donde el dibujo deja menos de un punto' },
  { imagen: '9142 texto fino, desde 512, JPG 75', huella: 'aa7972abe3630bbc', motivo: 'falta una parte dibujada de 5,5 puntos² (regla 4)' },
  { imagen: 'Foto simulada: taza sobre mesa clara, JPG 75', huella: '2d6e3a194cadbc54', motivo: 'criterio 8: ruido de la sombra, cerca del umbral' },
  { imagen: 'Logo de Kurra sobre blanco, JPG 80', huella: '7f4236c65e9e3098', motivo: 'criterio 8: puntas de letras que `main` cortaba, reforzadas (regla 3), y un hueco abierto en el color' },
  { imagen: 'Texto con serifas «Panadería», JPG 70', huella: 'd6b97a09ef8bbced', motivo: 'criterio 8: una punta de letra que `main` cortaba, reforzada (regla 3)' },
];
