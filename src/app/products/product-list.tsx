'use client'

import { useState, useEffect, useTransition } from 'react'
import { Plus, Search, Filter, Download, FileSpreadsheet, Loader2, X, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { ProductForm } from './product-form'
import { ImportDialog } from './import-dialog'
import { listProductsAction, setProductActiveAction, deleteProductAction } from './actions'
import { DeleteRowButton } from '@/components/crm/delete-row-button'
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { format } from 'date-fns'

function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value)
}

export function ProductList() {
  const [products, setProducts] = useState<Array<{
    id: string
    name: string
    sku: string | null
    category: string | null
    grade: string | null
    variant: string | null
    unit: string
    defaultUnitPrice: number | null
    unitCost: number | null
    unitPrice: number | null
    description: string | null
    isActive: boolean
    salesCount: number
    createdAt: string
  }>>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [sortField, setSortField] = useState<'name' | 'category' | 'grade' | 'variant' | 'unit' | 'defaultUnitPrice' | 'unitPrice' | 'isActive' | 'salesCount' | 'createdAt'>('name')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [editingProduct, setEditingProduct] = useState<typeof products[0] | null>(null)
  const [importOpen, setImportOpen] = useState(false)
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

  const handleDelete = async (id: string, name: string) => {
    try {
      await deleteProductAction(id)
      toast.success('Product deleted')
      loadProducts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete')
    }
  }

  const handleEdit = (product: typeof products[0]) => {
    setEditingProduct(product)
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

  const sortedProducts = [...products].sort((a, b) => {
    const aVal = a[sortField]
    const bVal = b[sortField]
    if (aVal === bVal) return 0
    const order = sortOrder === 'asc' ? 1 : -1
    if (aVal === null || aVal === undefined) return order
    if (bVal === null || bVal === undefined) return -order
    return aVal > bVal ? order : -order
  })

  const filteredProducts = sortedProducts.filter(p => {
    const matchesSearch = search === '' || p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.sku ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (p.category ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (p.grade ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (p.variant ?? '').toLowerCase().includes(search.toLowerCase())
    const matchesCategory = categoryFilter === '' || p.category === categoryFilter
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' && p.isActive) || (statusFilter === 'inactive' && !p.isActive)
    return matchesSearch && matchesCategory && matchesStatus
  })

  const categories = [...new Set(products.map(p => p.category).filter((c): c is string => Boolean(c)))].sort()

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
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'all' | 'active' | 'inactive')}>
          <SelectTrigger className="w-36"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
        <Select value={categoryFilter ?? ''} onValueChange={(v) => setCategoryFilter(v ?? '')}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Category" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">All Categories</SelectItem>
            {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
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
      <div className="rounded-xl border border-white/[0.08] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-white/40">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" />
            <p>Loading products…</p>
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-white/[0.03] text-white/50 text-left">
                  <TableHead className="px-4 py-3 cursor-pointer select-none"
                    onClick={() => { setSortField('name'); setSortOrder(sortField === 'name' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    <div className="flex items-center gap-1 px-4 py-3">
                      Name
                      {sortField === 'name' && (sortOrder === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />)}
                    </div>
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer" onClick={() => { setSortField('category'); setSortOrder(sortField === 'category' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Category <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer" onClick={() => { setSortField('grade'); setSortOrder(sortField === 'grade' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Grade <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer" onClick={() => { setSortField('variant'); setSortOrder(sortField === 'variant' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Variant <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer" onClick={() => { setSortField('unit'); setSortOrder(sortField === 'unit' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Unit <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer text-right" onClick={() => { setSortField('defaultUnitPrice'); setSortOrder(sortField === 'defaultUnitPrice' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Default Price <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer text-right" onClick={() => { setSortField('unitPrice'); setSortOrder(sortField === 'unitPrice' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Unit Price <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer text-center" onClick={() => { setSortField('isActive'); setSortOrder(sortField === 'isActive' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Status <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="px-4 py-3 cursor-pointer text-right" onClick={() => { setSortField('salesCount'); setSortOrder(sortField === 'salesCount' && sortOrder === 'asc' ? 'desc' : 'asc'); }}>
                    Sales <ChevronDown className="h-3 w-3 ml-1" />
                  </TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-white/40">
                      No products found.
                    </td>
                  </tr>
                ) : (
                  <>
                    {filteredProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <p className="text-white font-medium">{p.name}</p>
                          {p.variant && <p className="text-xs text-white/40">{p.variant}</p>}
                          {p.sku && <p className="text-xs text-white/30 font-mono">{p.sku}</p>}
                        </td>
                        <td className="px-4 py-3 text-white/60">{p.category ?? '—'}</td>
                        <td className="px-4 py-3 text-white/60">{p.grade ?? '—'}</td>
                        <td className="px-4 py-3 text-white/60">{p.variant ?? '—'}</td>
                        <td className="px-4 py-3 text-white/60">{p.unit}</td>
                        <td className="px-4 py-3 text-right text-white/60">{p.defaultUnitPrice !== null ? formatCurrency(p.defaultUnitPrice) : '—'}</td>
                        <td className="px-4 py-3 text-right text-white/60">{p.unitPrice !== null ? formatCurrency(p.unitPrice) : '—'}</td>
                        <td className="px-4 py-3 text-center">
                          <Badge variant={p.isActive ? 'default' : 'secondary'} className="text-xs">
                            {p.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-white/60">{p.salesCount}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleActivate(p.id, p.isActive)}
                              className={p.isActive ? 'text-green-400 hover:text-green-300' : 'text-gray-400 hover:text-gray-300'}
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
                            <DeleteRowButton
                              action={() => deleteProductAction(p.id)}
                              confirmLabel={`Delete ${p.name}? This will fail if the product is used in sales lines.`}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </>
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
          initialData={editingProduct}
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
    </div>
  )
}