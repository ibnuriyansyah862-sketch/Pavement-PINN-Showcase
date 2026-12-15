/** Plain Indonesian names for damage codes, shared by the public summary and the complaint letter. */
export const DAMAGE_LABEL_ID: Readonly<Record<string, string>> = {
  POTHOLE: 'Lubang',
  ALLIGATOR: 'Retak buaya',
  ALLIGATOR_CRACK: 'Retak buaya',
  BLOCK_CRACK: 'Retak blok',
  LONG_CRACK: 'Retak memanjang',
  LONGITUDINAL_CRACK: 'Retak memanjang',
  TRANS_CRACK: 'Retak melintang',
  TRANSVERSE_CRACK: 'Retak melintang',
  EDGE_CRACK: 'Retak tepi',
  EDGE_BREAK: 'Tepi jalan rusak',
  RUTTING_DEPRESSION: 'Amblas / alur',
  RAVELLING: 'Permukaan terkelupas',
  PATCH_FAILURE: 'Tambalan rusak',
  SEVERE_BREAKUP: 'Rusak berat',
  OTHER_ROAD_DAMAGE: 'Kerusakan jalan lainnya'
};

export const damageLabel = (code: string | null | undefined): string | null =>
  code ? DAMAGE_LABEL_ID[code] ?? 'Kerusakan jalan lainnya' : null;

export type DamageFamily = 'HOLE' | 'CRACK' | 'OTHER';
export function damageFamily(code: string | null | undefined): DamageFamily {
  if (!code) return 'OTHER';
  if (code === 'POTHOLE' || code === 'RUTTING_DEPRESSION') return 'HOLE';
  if (code.includes('CRACK') || code === 'ALLIGATOR') return 'CRACK';
  return 'OTHER';
}
