/**
 * @file src/store/__tests__/duplicateNames.store.test.ts
 * @description Duplicar deja nombres únicos en la escena: la misma pieza varias veces, varias a la vez, por comando, con
 * Alt-arrastre y con grupos, en los 6 idiomas; deshacer y rehacer los conservan.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBox } from '../../test/fakeObjects';
import { copyMarks } from '../../i18n/copyMarks';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../../types/kura';
import { useKuraStore } from '../useKuraStore';

const store = () => useKuraStore.getState();
const names = () => store().objects.map((o) => o.name);

beforeEach(() => {
  useKuraStore.setState({
    objects: [fakeBox('a', 'Cubo 1'), fakeBox('b', 'Cubo 2')], groups: [], selectedIds: [], past: [], future: [], language: 'es', busyOperation: null,
  } as never);
});

describe('nombres al duplicar', () => {
  it('duplicar dos veces el mismo original no repite el nombre; deshacer y rehacer lo conservan', () => {
    store().duplicateObjects(['a']);
    store().duplicateObjects(['a']);
    const after = ['Cubo 1', 'Cubo 2', 'Cubo 1 (copia)', 'Cubo 1 (copia 2)'];
    expect(names()).toEqual(after);
    store().undo();
    expect(names()).toEqual(after.slice(0, 3));
    store().redo();
    expect(names()).toEqual(after);
  });

  it('varias a la vez, incluso con el mismo nombre, quedan distintas', () => {
    useKuraStore.setState({ objects: [fakeBox('a', 'Tapa'), fakeBox('b', 'Tapa'), fakeBox('c', 'Tapa (copia)')] } as never);
    const made = store().duplicateObjects(['a', 'b', 'c']);
    expect(made.map((o) => o.name)).toEqual(['Tapa (copia 2)', 'Tapa (copia 3)', 'Tapa (copia 4)']);
  });

  it('por comando (el camino del MCP) también', async () => {
    for (const want of ['Cubo 1 (copia)', 'Cubo 1 (copia 2)']) {
      const res = await store().executeCommand({ id: want, command: 'duplicate_object', params: { id: 'a' } });
      expect((res.result as Array<{ name: string }>)[0].name).toBe(want);
    }
  });

  it('Alt-arrastre: la que se arrastra recibe el siguiente nombre libre', () => {
    store().duplicateObjects(['a']);
    expect(store().altCloneForDrag('a')?.name).toBe('Cubo 1 (copia 2)');
    store().cancelTransformSnapshot();
  });

  it('un grupo duplicado dos veces deja grupos con nombres distintos', () => {
    useKuraStore.setState({ objects: [{ ...fakeBox('a', 'Cubo 1'), groupRef: 'g' }], groups: [{ id: 'g', name: 'Caja' }] } as never);
    store().duplicateObjects(['a']);
    store().duplicateObjects(['a']);
    expect(store().groups.map((g) => g.name)).toEqual(['Caja', 'Caja (copia)', 'Caja (copia 2)']);
  });

  it.each<[LanguageCode, string]>([
    ['es', 'X (copia 2)'], ['en', 'X (copy 2)'], ['de', 'X (Kopie 2)'], ['fr', 'X (copie 2)'], ['hi', 'X (कॉपी 2)'], ['zh', 'X （副本 2）'],
  ])('%s: la segunda copia se numera en su idioma', (language, want) => {
    useKuraStore.setState({ objects: [fakeBox('a', 'X')], language } as never);
    store().duplicateObjects(['a']);
    const [copy] = store().duplicateObjects(['a']);
    expect(copy.name).toBe(want);
  });
});

describe('duplicar tras cambiar de idioma', () => {
  const CODES = SUPPORTED_LANGUAGES.map((l) => l.code);
  const PAIRS = CODES.flatMap((a) => CODES.filter((b) => b !== a).map((b) => [a, b] as const));
  const ALL_MARKS = CODES.flatMap((code) => [copyMarks(code, 'copy').first, copyMarks(code, 'copy').numbered(2), copyMarks(code, 'copy').numbered(3)]);
  const marksOf = (name: string) => ALL_MARKS.reduce((count, mark) => count + name.split(mark).length - 1, 0);

  it.each(PAIRS)('%s → %s: nada se renombra, ninguna copia lleva dos marcas y no hay nombres repetidos', (a, b) => {
    useKuraStore.setState({ objects: [fakeBox('x', 'X')], language: a } as never);
    const [copy] = store().duplicateObjects(['x']);
    const before = names();
    store().setLanguage(b);
    expect(names()).toEqual(before);

    const made = [store().duplicateObjects(['x']), store().duplicateObjects([copy.id])].flat().map((o) => o.name);
    const marks = copyMarks(b, 'copy');
    expect(made).toEqual([`X ${marks.first}`, `X ${marks.numbered(2)}`]);
    expect(names().slice(0, 2)).toEqual(before);
    expect(names().map(marksOf)).toEqual([0, 1, 1, 1]);
    expect(new Set(names()).size).toBe(4);
  });

  it('por comando y en un grupo, igual', async () => {
    useKuraStore.setState({ objects: [{ ...fakeBox('a', 'Tapa (copy)'), groupRef: 'g' }], groups: [{ id: 'g', name: 'Caja (Kopie 2)' }] } as never);
    const res = await store().executeCommand({ id: 'c', command: 'duplicate_object', params: { id: 'a' } });
    expect((res.result as Array<{ name: string }>)[0].name).toBe('Tapa (copia)');
    expect(store().groups.at(-1)?.name).toBe('Caja (copia)');
  });
});
