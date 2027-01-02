const BRAND_GENERIC_MAP: Record<string, string> = {
  'CafRelExAct™': 'Caffeine',
  'AsparExAct™': 'Aspartame',
  'NacExAct™ 85%': 'N-Acetyl-L-Cysteine',
  'AlphaExAct™ 75%': 'Alpha Lipoic Acid',
  'AlphaExAct™ 15% (WS)': 'Alpha Lipoic Acid',
  'CarniExAct™': 'L-Carnitine',
  'ArginExAct™': 'Arginine',
  'MetExAct™': 'Methionine',
  'α-ketoExAct™': 'Alpha Keto Analogue',
  'BranChExAct RD™': 'Amino Acids 2:1:1',
  'TelmiExAct™': 'Telmisartan',
  'VitExAct™ B12 1%': 'Vitamin B12',
  'VitExAct™ B12 0.1%': 'Vitamin B12',
  'CoQExAct™ 10%': 'Coenzyme Q10',
  'CoQExAct™ 20%': 'Coenzyme Q10',
  'CoQExAct™': 'Coenzyme Q10',
  'DHA ExAct™ : CWD': 'DHA',
  'SoluExAct™ MCT : CWS': 'MCT Oil',
  'SoluExAct™ Orange : CWS': 'Orange Oil',
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const byKey = new Map(Object.entries(BRAND_GENERIC_MAP).map(([brand, generic]) => [key(brand), generic]))

/** The generic (chemical) name for a brand name, or '' if we do not know it. */
export function genericNameFor(product: string | undefined): string {
  return product ? (byKey.get(key(product)) ?? '') : ''
}
