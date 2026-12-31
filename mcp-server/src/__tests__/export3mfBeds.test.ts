/**
 * @file mcp-server/src/__tests__/export3mfBeds.test.ts
 * @description `kongroth_export_3mf` con la app conectada (por el puente real) y sin ella: avisa `EXPORT_OUTSIDE_BED` con las
 * piezas que quedan fuera de su cama, informa en `plateCount` las placas que trae el archivo, y el 3MF de una pieza
 * vaciada se reabre sin aviso de orientación y con el volumen de su STL.
 * @author Nicolás Groth <ngroth@gmail.com>
 * @organization ISGROTH — Innovación y Soluciones GROTH
 * @license AGPL-3.0-or-later
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseModelFile } from '../../../src/engine/io/modelImport';
import { signedVolumeMm3 } from '../../../src/engine/meshOrientation';
import { MODES, openSide, type Side } from './liveParityTestUtils.js';

const CODE = 'EXPORT_OUTSIDE_BED';

async function exported(side: Side, extra: Record<string, unknown> = {}, format: '3mf' | 'stl' = '3mf') {
  const reply = await side.call(`kongroth_export_${format}`, { outputPath: `a.${format}`, ...extra });
  expect(reply.isError, reply.text).toBe(false);
  const { warnings = [], plateCount } = JSON.parse(reply.text);
  return { warnings, plateCount, bytes: new Uint8Array(await readFile(join(side.exportDir, `a.${format}`))) };
}
/** Placas del laminador del archivo que tienen piezas. */
const filePlates = (bytes: Uint8Array) =>
  (strFromU8(unzipSync(bytes)['Metadata/model_settings.config']).match(/<plate>[\s\S]*?<\/plate>/g) ?? []).filter((p) => p.includes('<model_instance>')).length;

describe.each(MODES)('exportar a 3MF, %s', (mode) => {
  it('una pieza fuera de su cama se avisa y el archivo se escribe; dentro, no', async () => {
    const side = await openSide(mode);
    await side.box(20, { name: 'In' });
    const far = await side.box(20, { name: 'Far', position: [300, 0, 0] });
    const out = await exported(side);
    expect(out.warnings).toEqual([{
      code: CODE, params: { count: 1, names: 'Far', ids: far },
      message: 'Far is outside its bed in the 3MF, which is exported anyway. Move it inside or choose a larger bed and export again.',
    }]);
    expect(out.plateCount).toBe(1);
    expect(strFromU8(unzipSync(out.bytes)['3D/3dmodel.model']).match(/<item /g)).toHaveLength(2);
    expect((await side.call('kongroth_transform_object', { objectId: far, position: [100, 0, 0] })).isError).toBe(false);
    expect((await exported(side)).warnings).toEqual([]);
  });

  it('«Estudio 3D Libre» no tiene cama: sin aviso', async () => {
    const side = await openSide(mode);
    await side.box(20, { position: [900, 0, 0] });
    expect((await exported(side)).warnings).toHaveLength(1);
    expect((await side.call('kongroth_set_printer_profile', { profileId: 'free-studio' })).isError).toBe(false);
    expect((await exported(side)).warnings).toEqual([]);
    await side.call('kongroth_set_printer_profile', { profileId: 'elegoo-centauri-carbon-2' });
  });

  it('plateCount dice las placas que trae el archivo', async () => {
    const side = await openSide(mode);
    const ids = [await side.box(20), await side.box(20, { position: [60, 0, 0] })];
    expect(await exported(side)).toMatchObject({ plateCount: 1 });
    expect((await side.call('kongroth_spread_one_plate_per_object', { ids })).isError).toBe(false);
    const two = await exported(side);
    expect(two.plateCount).toBe(2);
    expect(filePlates(two.bytes)).toBe(2);
    // Sin el perfil del laminador, las dos placas se abrirían en una: se avisa. Con una sola, no.
    expect(two.warnings).toEqual([{
      code: 'EXPORT_PLATES_NEED_PROFILE', params: { count: 2 },
      message: 'The slicer will open everything on a single plate: the 3MF carries 2 plates but not your printer profile. Load it in Export › 3MF › Slicer and export again, or export one file per plate.',
    }]);
    const one = await exported(side, { objectIds: [ids[1]] });
    expect(one).toMatchObject({ plateCount: 1, warnings: [] });
    const { plates } = (await side.call('kongroth_list_plates', {})).result;
    expect((await exported(side, { plateId: plates[0].id })).warnings).toEqual([]);
  });

  it.each([['sphere', { radius: 20 }], ['box', { width: 30, height: 30, depth: 30 }]] as const)('%s vaciada: se reabre sin aviso y con el volumen de su STL', async (primitiveType, params) => {
    const side = await openSide(mode);
    const { result } = await side.call('kongroth_create_primitive', { primitiveType, params });
    expect((await side.call('kongroth_hollow_object', { objectId: result.id, wallThickness: 2 })).isError).toBe(false);
    // Con `objectIds` el 3MF no lleva los datos de escena de Kongroth: se lee como el de cualquier programa.
    const volumeOf = async (format: '3mf' | 'stl') => {
      const { bytes } = await exported(side, { objectIds: [result.id] }, format);
      const model = parseModelFile(`a.${format}`, bytes.buffer as ArrayBuffer);
      expect(model.warnings, format).toBeUndefined();
      expect(model.parts).toHaveLength(1);
      return signedVolumeMm3(model.parts[0].mesh);
    };
    const [from3mf, fromStl] = [await volumeOf('3mf'), await volumeOf('stl')];
    expect(fromStl).toBeGreaterThan(1000);
    expect(Math.abs(from3mf - fromStl)).toBeLessThan(0.01);
  });
});
