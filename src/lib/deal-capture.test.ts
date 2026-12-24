import { describe, it, expect } from 'vitest'
import { parseCaptureFormData } from './deal-capture'

describe('parseCaptureFormData multiple products', () => {
  it('collects repeated productsDiscussed into an array', () => {
    const fd = new FormData()
    fd.append('coreEntries.e1.productsDiscussed', 'Aspirin')
    fd.append('coreEntries.e1.productsDiscussed', 'Metformin')
    const result = parseCaptureFormData(fd)
    expect(result.productsDiscussed).toEqual(['Aspirin', 'Metformin'])
  })

  it('collects productsDiscussedCustom into customProductNames array', () => {
    const fd = new FormData()
    fd.append('coreEntries.e1.productsDiscussedCustom', 'Custom A')
    fd.append('coreEntries.e1.productsDiscussedCustom', 'Custom B')
    const result = parseCaptureFormData(fd)
    expect(result.customProductNames).toEqual(['Custom A', 'Custom B'])
  })

  it('merges top-level productsDiscussedCustom into customProductNames', () => {
    const fd = new FormData()
    fd.append('productsDiscussedCustom', 'X')
    fd.append('productsDiscussedCustom', 'Y')
    const result = parseCaptureFormData(fd)
    expect(result.customProductNames).toEqual(['X', 'Y'])
  })
})