/**
 * @file src/project/storedPlateNotes.ts
 * @description Notas de placa más largas que el máximo en un proyecto guardado (`.kongroth` o borrador): se recortan entre
 * caracteres completos antes de validar, en vez de rechazar el archivo entero, y se recuerda de qué placas eran.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { clipPlateNote, MAX_PLATE_DESCRIPTION } from '../core/scene/plates';
import { record } from './projectSchema';

/** Nombre de cada placa (por id) cuya nota se recortó al leer. */
export type ClippedNotes = Map<string, string>;

/** `plates` con las notas dentro del máximo; lo demás, sin tocar: la validación sigue siendo de quien llama. */
export function clipStoredNotes<T>(plates: readonly T[], clipped?: ClippedNotes): T[] {
  return plates.map((plate) => {
    if (!record(plate) || typeof plate.description !== 'string' || plate.description.length <= MAX_PLATE_DESCRIPTION) return plate;
    const id = String(plate.id);
    if (!clipped?.has(id)) clipped?.set(id, String(plate.name));
    return { ...plate, description: clipPlateNote(plate.description) };
  });
}

/** Lo que se agrega al documento leído para avisar (nada si no se recortó ninguna nota). */
export const clippedNotesField = (clipped: ClippedNotes) => (clipped.size ? { clippedPlateNotes: [...clipped.values()] } : {});
