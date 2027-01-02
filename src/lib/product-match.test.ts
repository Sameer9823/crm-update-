import { describe, expect, it } from 'vitest'
import { findProductByName, projectProductNames } from './product-match'
import { genericNameFor } from './product-generic-names'

const catalog = [
  { id: 'a', name: 'NacExAct™ 85%', variant: null },
  { id: 'b', name: 'VitExAct™ B12', variant: '1% WD' },
]

describe('project product names', () => {
  it('finds the catalog row with or without the trademark sign or variant', () => {
    expect(findProductByName(catalog, 'nacexact 85%')?.id).toBe('a')
    expect(findProductByName(catalog, 'VitExAct™ B12 (1% WD)')?.id).toBe('b')
    expect(findProductByName(catalog, 'VitExAct™ B12 - 1% WD')?.id).toBe('b')
    expect(findProductByName(catalog, 'Unknown')).toBeUndefined()
  })

  it('drops blanks, repeats and the Other marker', () => {
    expect(projectProductNames({ productsDiscussed: ['A', 'Other', ''], customProductNames: ['A', 'B'] })).toEqual(['A', 'B'])
  })

  it('knows the generic name of each brand', () => {
    expect(genericNameFor('CoQExAct™ 20%')).toBe('Coenzyme Q10')
    expect(genericNameFor('NacExAct™ 85%')).toBe('N-Acetyl-L-Cysteine')
    expect(genericNameFor(undefined)).toBe('')
  })
})
