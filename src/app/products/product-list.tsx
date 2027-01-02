'use client'

import { useState, useEffect, useTransition } from 'react'
import { Plus, FileSpreadsheet, Loader2, ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ProductForm } from './product-form'
import { ImportDialog } from './import-dialog'
import { listProductsAction, setProductActiveAction, deleteProductAction } from './actions'
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { productOptionLabel, type ProductRow } from '@/types/sales'
import { genericNameFor } from '@/lib/product-generic-names'

const genericOf = (p: ProductRow) => p.attributes?.genericName || genericNameFor(p.name)

export function ProductList() {
  const [products, setProducts] = useState<ProductRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<'name' | 'generic'>('name')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null)
  const [, startTransition] = useTransition()

  const loadProducts = async () => {
    setLoading(true)
    const result = await listProductsAction()
    if (result.products) {
      setProducts(result.products)
    } else if (result.error) {
      toast.error(result.error)
    }
    setLoading(false)
  }

  useEffect(() => {
    loadProducts()
  }, [])

  const handleActivate = (id: string, isActive: boolean) => {
    startTransition(async () => {
      const result = await import('@/app/products/actions').then(m => m.setProductActiveAction(id, !isActive))
      if (result.success) {
        toast.success(result.success ? 'Product status updated' : '')
        loadProducts()
      }
    })
  }

  const handleEdit = (product: ProductRow) => {
    setEditingProduct(product)
  }

  const handleDelete = (product: ProductRow) => {
    setPendingDelete({ id: product.id, name: productOptionLabel(product) })
  }

  const confirmDelete = () => {
    if (!pendingDelete) return
    const { id } = pendingDelete
    setPendingDelete(null)
    startTransition(async () => {
      const result = await deleteProductAction(id)
      if (result.success) {
        toast.success('Product deleted')
        loadProducts()
      } else {
        toast.error('Failed to delete product')
      }
    })
  }

  const handleCloseForm = () => {
    setShowCreateForm(false)
    setEditingProduct(null)
  }

  const handleFormSuccess = () => {
    toast.success('Product saved')
    loadProducts()
    handleCloseForm()
  }

  const toggleSort = (field: 'name' | 'generic') => {
    setSortOrder(sortField === field && sortOrder === 'asc' ? 'desc' : 'asc')
    setSortField(field)
  }

  const value = (p: ProductRow) => (sortField === 'name' ? productOptionLabel(p) : genericOf(p))
  const query = search.trim().toLowerCase()
  const filteredProducts = products
    .filter((p) => `${productOptionLabel(p)} ${genericOf(p)}`.toLowerCase().includes(query))
    .sort((a, b) => value(a).localeCompare(value(b)) * (sortOrder === 'asc' ? 1 : -1))

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[200px]">
          <Input
            placeholder="Search products..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Import
          </Button>
          <Button onClick={() => setShowCreateForm(true)}>
            <Plus className="h-4 w-4 mr-1" /> Add Product
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-[var(--color-border)] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-[var(--color-text-muted)]">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" />
            <p>Loading products…</p>
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="text-left">
                  {([['name', 'Name'], ['generic', 'Generic Name']] as const).map(([field, label]) => (
                    <TableHead key={field} className="px-4 py-3 cursor-pointer select-none" onClick={() => toggleSort(field)}>
                      <div className="flex items-center gap-1">
                        {label}
                        {sortField === field && (sortOrder === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                      </div>
                    </TableHead>
                  ))}
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-[var(--color-text-muted)]">
                      No products found.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[var(--color-bg-hover)]">
                      <td className="px-4 py-3 text-[var(--color-text-main)] font-medium">
                        {productOptionLabel(p)}
                        {!p.isActive && <Badge variant="secondary" className="ml-2 text-xs">Inactive</Badge>}
                      </td>
                      <td className="px-4 py-3 text-[var(--color-text-muted)]">{genericOf(p) || '—'}</td>
                      <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleActivate(p.id, p.isActive)}
                              className={p.isActive ? 'text-green-400 hover:text-green-300' : 'text-[var(--color-text-muted)] hover:text-gray-300'}
                              title={p.isActive ? 'Deactivate' : 'Activate'}
                            >
                              {p.isActive ? (
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                              ) : (
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                              )}
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleEdit(p)} className="text-blue-400 hover:text-blue-300" title="Edit">
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDelete(p)} className="text-red-400 hover:text-red-300" title="Delete">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                      </td>
                    </tr>
                  ))
                )}
              </TableBody>
            </Table>
          </>
        )}
      </div>

      {/* Create/Edit Form Dialog */}
      {showCreateForm && (
        <ProductForm
          onSuccess={handleFormSuccess}
          onClose={handleCloseForm}
        />
      )}

      {/* Edit Form Dialog */}
      {editingProduct && (
        <ProductForm
          initialData={{ id: editingProduct.id, name: editingProduct.name, genericName: genericOf(editingProduct) }}
          onSuccess={handleFormSuccess}
          onClose={handleCloseForm}
        />
      )}

      {/* Import Dialog */}
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onSuccess={loadProducts}
      />

      {/* Delete Confirm Dialog */}
      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete product"
        description={`Delete "${pendingDelete?.name ?? ''}" from the catalog? This cannot be undone.`}
        confirmLabel="Delete"
        variant="destructive"
        loading={false}
        onConfirm={confirmDelete}
      />
    </div>
  )
}