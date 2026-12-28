/**
 * @file src/components/inspector/useGroupDraft.ts
 * @description Lo escrito y aún sin aplicar en Mover, Girar y Escalar de un grupo. Vive en el inspector y no en la tarjeta,
 * que se monta de nuevo al cambiar de disposición (Clásico o Foco): así no se pierde.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { useState } from 'react';

export function useGroupDraft() {
  const [move, setMove] = useState(['0', '0', '0']);
  const [angle, setAngle] = useState('90');
  const [percent, setPercent] = useState('100');
  return { move, setMove, angle, setAngle, percent, setPercent };
}

export type GroupDraft = ReturnType<typeof useGroupDraft>;
