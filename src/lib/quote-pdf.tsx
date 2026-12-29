import path from 'path'
import { readFileSync } from 'fs'
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import type { QuotationWithRelations } from '@/services/quote.service'
import type { BillingBranch } from '@/generated/prisma'
import { formatAddress } from '@/lib/address'

export interface QuotePDFOrg {
  name?: string | null
  logo?: string | null
  address?: string | null
  phone?: string | null
  email?: string | null
  gstin?: string | null
  bankAccountName?: string | null
  bankName?: string | null
  bankBranch?: string | null
  bankAccountNo?: string | null
  bankIfsc?: string | null
}

export interface QuotePDFOptions {
  quotation: QuotationWithRelations
  organization: QuotePDFOrg
  billingBranch?: BillingBranch | null
  termsSnapshot?: string | null
}

const asset = (...p: string[]) => path.join(process.cwd(), 'public', ...p)

Font.register({
  family: 'NotoSans',
  fonts: [
    { src: asset('fonts', 'NotoSans-Regular.ttf') },
    { src: asset('fonts', 'NotoSans-Bold.ttf'), fontWeight: 'bold' },
  ],
})
Font.registerHyphenationCallback((word) => [word])

const BROWN = '#5A3420'
const CREAM = '#F5F1EA'
const BORDER = '#E7DED2'

const s = StyleSheet.create({
  page: { fontFamily: 'NotoSans', fontSize: 9, color: '#2B2118', paddingTop: 36, paddingHorizontal: 36, paddingBottom: 64 },
  row: { flexDirection: 'row' },
  bold: { fontWeight: 'bold' },
  muted: { color: '#6B5D50' },
  header: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12, borderBottomWidth: 2, borderBottomColor: BROWN },
  logo: { width: 190, height: 57, objectFit: 'contain', marginBottom: 6 },
  title: { fontSize: 22, fontWeight: 'bold', color: BROWN, marginBottom: 6, lineHeight: 1.2 },
  box: { backgroundColor: CREAM, padding: 10, marginTop: 14 },
  label: { fontSize: 8, fontWeight: 'bold', color: BROWN, marginBottom: 3 },
  table: { marginTop: 14, borderTopWidth: 0.75, borderLeftWidth: 0.75, borderColor: BORDER },
  tr: { flexDirection: 'row', width: '100%', borderBottomWidth: 0.75, borderColor: BORDER },
  cell: { paddingVertical: 6, paddingHorizontal: 3, borderRightWidth: 0.75, borderColor: BORDER },
  head: { backgroundColor: BROWN, color: '#FFFFFF', fontWeight: 'bold', fontSize: 8 },
  totals: { width: 230, alignSelf: 'flex-end', marginTop: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, paddingHorizontal: 8 },
  grand: { backgroundColor: BROWN, color: '#FFFFFF', fontWeight: 'bold', fontSize: 11, paddingVertical: 6, marginTop: 4 },
  footer: { position: 'absolute', bottom: 24, left: 36, right: 36, borderTopWidth: 0.75, borderColor: BORDER, paddingTop: 6, textAlign: 'center', fontSize: 7.5, color: '#6B5D50' },
})

const money = (v: unknown) =>
  `₹${Number(v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const date = (v: Date | string) =>
  new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })

type Item = QuotationWithRelations['items'][number]
type Align = 'left' | 'center' | 'right'
interface Column { title: string; width: number; align: Align; value: (item: Item, index: number) => string }

// One list drives both header and rows, so they cannot get out of line
function columns(): Column[] {
  const cols: Column[] = [
    { title: 'S.No', width: 6, align: 'center', value: (_, i) => String(i + 1) },
    { title: 'Product', width: 24, align: 'left', value: (it) => it.productName },
    { title: 'HSN/SAC', width: 10, align: 'center', value: (it) => it.hsnCode ?? '—' },
    { title: 'Qty', width: 7, align: 'right', value: (it) => Number(it.quantity).toLocaleString('en-IN', { maximumFractionDigits: 3 }) },
    { title: 'UOM', width: 6, align: 'center', value: (it) => it.unit ?? '' },
    { title: 'Rate', width: 12, align: 'right', value: (it) => money(it.unitPrice) },
    { title: 'GST %', width: 6, align: 'right', value: (it) => `${Number(it.gstRate)}%` },
    { title: 'GST Amt', width: 13, align: 'right', value: (it) => money(it.gstAmount) },
    { title: 'Amount', width: 16, align: 'right', value: (it) => money(it.totalAmount) },
  ]
  return cols
}

function QuotationPdf({ quotation: q, organization: org, billingBranch, termsSnapshot, logo }: QuotePDFOptions & { logo: Buffer }) {
  const cols = columns()
  const cell = (c: Column, text: string) => (
    <View key={c.title} style={[s.cell, { width: `${c.width}%` }]}>
      <Text style={{ textAlign: c.align }}>{text}</Text>
    </View>
  )
  const inter = Boolean(q.isInterState)
  const half = Number(q.gstAmount) / 2
  const totals: Array<[string, string]> = [
    ['Subtotal', money(q.subtotal)],
    ...(inter
      ? ([['IGST', money(q.gstAmount)]] as Array<[string, string]>)
      : ([['CGST', money(half)], ['SGST', money(half)]] as Array<[string, string]>)),
    ...(q.freightLabel ? ([['Freight', q.freightLabel]] as Array<[string, string]>) : []),
  ]
  const bank = [
    ['Account name', org.bankAccountName ?? billingBranch?.bankAccountName],
    ['Bank', org.bankName ?? billingBranch?.bankName],
    ['Branch', org.bankBranch ?? billingBranch?.bankBranch],
    ['Account no', org.bankAccountNo ?? billingBranch?.bankAccountNo],
    ['IFSC', org.bankIfsc ?? billingBranch?.bankIfsc],
  ].filter(([, v]) => v)

  return (
    <Document title={q.quotationNumber}>
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View style={{ width: '56%' }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={{ data: logo, format: 'png' }} style={s.logo} />
            {[org.address, org.email, org.phone, org.gstin && `GSTIN: ${org.gstin}`].filter(Boolean).map((line) => (
              <Text key={String(line)} style={s.muted}>{line}</Text>
            ))}
          </View>
          <View style={{ width: '40%', textAlign: 'right' }}>
            <Text style={s.title}>QUOTATION</Text>
            <Text style={s.bold}># QN: {q.quotationNumber}</Text>
            <Text>Date: {date(q.quotationDate)}</Text>
            <Text>Validity: {date(q.validityDate)}</Text>
            {q.salespersonName ? <Text>Salesperson: {q.salespersonName}</Text> : null}
          </View>
        </View>

        <View style={s.box}>
          <Text style={s.label}>QUOTE TO</Text>
          <Text style={s.bold}>{q.customerName}</Text>
          {(() => {
            const company = (q as any).company
            const quoteTo = q.quoteToSnapshot ?? (company ? formatAddress(company) : q.customerAddress) ?? ''
            return quoteTo ? quoteTo.split('\n').map((line) => <Text key={line}>{line}</Text>) : null
          })()}
          {[q.contactName, q.contactPhone && `Phone: ${q.contactPhone}`, q.customerGstin && `GSTIN: ${q.customerGstin}`]
            .filter(Boolean)
            .map((line) => <Text key={String(line)}>{line}</Text>)}
        </View>
        {(q as any).deliveryAddressType === 'DIFFERENT' && (
          <View style={s.box}>
            <Text style={s.label}>DELIVER TO</Text>
            {(() => {
              const deliverTo = q.deliverToSnapshot ?? formatAddress({
                address: q.deliveryAddress,
                city: q.deliveryCity,
                state: q.deliveryState,
                country: q.deliveryCountry,
                pinCode: q.deliveryPinCode,
              })
              return deliverTo ? deliverTo.split('\n').map((line) => <Text key={line}>{line}</Text>) : null
            })()}
            {q.deliveryRecipientName && <Text>{q.deliveryRecipientName}</Text>}
            {q.deliveryRecipientPhone && <Text>Phone: {q.deliveryRecipientPhone}</Text>}
          </View>
        )}

        <View style={s.table}>
          <View style={[s.tr, s.head]} fixed>{cols.map((c) => cell(c, c.title))}</View>
          {q.items.map((item, i) => (
            <View key={i} style={[s.tr, i % 2 ? { backgroundColor: '#FBF9F6' } : {}]} wrap={false}>
              {cols.map((c) => cell(c, c.value(item, i)))}
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          {totals.map(([label, value]) => (
            <View key={label} style={s.totalRow}><Text>{label}</Text><Text>{value}</Text></View>
          ))}
          <View style={[s.totalRow, s.grand]}><Text>Grand Total</Text><Text>{money(q.totalAmount)}</Text></View>
        </View>

        {bank.length > 0 && (
          <View style={s.box} wrap={false}>
            <Text style={s.label}>BANK DETAILS</Text>
            {bank.map(([label, value]) => <Text key={label}>{label}: {value}</Text>)}
          </View>
        )}
        {termsSnapshot ? (
          <View style={s.box}>
            <Text style={s.label}>TERMS AND CONDITIONS</Text>
            <Text>{termsSnapshot}</Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text>Looking forward to your business. This is a digitally generated document and needs no signature.</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

export async function generateQuotePDF(options: QuotePDFOptions): Promise<Uint8Array> {
  const logo = readFileSync(asset('KAWMANLOGO.png'))
  return renderToBuffer(<QuotationPdf {...options} logo={logo} />)
}