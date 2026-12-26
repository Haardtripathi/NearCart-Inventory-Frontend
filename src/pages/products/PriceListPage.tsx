import { useMemo, useRef, useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { Link } from 'react-router-dom'

import { ErrorState, InlineNotice, LoadingState, PageHeader } from '@/components/common'
import { FormField } from '@/components/forms'
import { BranchSelector } from '@/components/inventory/selectors'
import { Button, Card, OptionSelect } from '@/components/ui'
import { Checkbox } from '@/components/ui/checkbox'
import { useBranchesQuery } from '@/features/branches/branches.api'
import {
  useApplyPriceListMutation,
  useReadPriceListMutation,
  type PriceListColumns,
  type PriceListField,
  type PriceListLine,
  type PriceListResult,
} from '@/features/products/price-list.api'
import { usePermissions } from '@/hooks/usePermissions'
import { cn, formatCurrency, parseApiError } from '@/lib/utils'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'

type Group = 'change' | 'new' | 'problem' | 'same'
const GROUP_NAMES: Record<Group, string> = { change: 'To change', new: 'New products', problem: 'Need a look', same: 'Same' }
const COLUMN_QUESTIONS: Array<{ field: PriceListField; label: string; helper?: string }> = [
  { field: 'name', label: 'Item name' },
  { field: 'price', label: 'Selling price' },
  { field: 'stock', label: 'Stock', helper: 'How many are in the shop now.' },
  { field: 'mrp', label: 'MRP' },
  { field: 'size', label: 'Pack size', helper: 'Only if it is not part of the name.' },
  { field: 'barcode', label: 'Barcode' },
]
const EXAMPLE = [['Item name', 'Price', 'MRP', 'Stock'], ['Amul Butter 500 g', '285', '290', '12'], ['Tata Salt 1 kg', '28', '30', '40']]
/** Lines drawn at once; a list can have 3,000. */
const PAGE = 100

/** What a line would do to the shop's product, in the shop's words. */
function changesOf({ match, price, mrp, stock, cost }: PriceListLine): string[] {
  if (!match) return []
  return [
    price !== null && price !== match.price ? `Price ${formatCurrency(match.price)} → ${formatCurrency(price)}` : null,
    mrp !== null && mrp !== match.mrp ? `MRP ${match.mrp ? formatCurrency(match.mrp) : 'none'} → ${formatCurrency(mrp)}` : null,
    stock !== null && stock !== match.stock ? `Stock ${match.stock ?? 0} → ${stock}` : null,
    cost !== null && cost !== match.cost ? `Cost ${formatCurrency(match.cost)} → ${formatCurrency(cost)}` : null,
  ].filter((change): change is string => change !== null)
}

/** ₹4500 for 45: a wrong column or a typing mistake. Not ticked until the shop looks at it. */
const isFarOff = ({ match, price }: PriceListLine) => Boolean(match && price && match.price > 0 && (price >= match.price * 3 || price <= match.price / 3))
const groupOf = (line: PriceListLine): Group => (line.problem ? 'problem' : !line.match ? 'new' : changesOf(line).length > 0 ? 'change' : 'same')
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')

/** The shop's own Excel or CSV list: choose it, look at what would change, save the ticked lines. */
export function PriceListPage() {
  const canManage = usePermissions().canManageProducts
  const branches = useBranchesQuery({ page: 1, limit: 100 })
  const all = branches.data?.items ?? []
  const [pickedBranchId, setPickedBranchId] = useState('')
  const branchId = pickedBranchId || all[0]?.id || ''

  const input = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [columns, setColumns] = useState<PriceListColumns>({})
  const [choosingColumns, setChoosingColumns] = useState(false)
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set())
  const [group, setGroup] = useState<Group>('change')
  const [visible, setVisible] = useState(PAGE)
  const [done, setDone] = useState(0)
  const [result, setResult] = useState<PriceListResult | null>(null)
  const read = useReadPriceListMutation()
  const apply = useApplyPriceListMutation(setDone)
  const list = read.data

  const groups = useMemo(() => {
    const found: Record<Group, PriceListLine[]> = { change: [], new: [], problem: [], same: [] }
    for (const line of list?.lines ?? []) found[groupOf(line)].push(line)
    return found
  }, [list])

  if (!canManage) return <AccessDeniedPage />

  const readFile = (picked: File, branch: string, chosen?: PriceListColumns) =>
    read.mutate(
      { branchId: branch, file: picked, columns: chosen },
      {
        onSuccess: (answer) => {
          setColumns(answer.columns)
          setChoosingColumns(answer.needsColumns)
          setTicked(new Set(answer.lines.filter((line) => groupOf(line) === 'change' && !isFarOff(line)).map((line) => line.line)))
          setGroup((['change', 'new', 'problem', 'same'] as const).find((name) => answer.lines.some((line) => groupOf(line) === name)) ?? 'change')
          setVisible(PAGE)
        },
      },
    )

  const save = () => {
    const lines = (list?.lines ?? []).filter((line) => ticked.has(line.line))
    if (!branchId || lines.length === 0) return
    setDone(0)
    apply.mutate(
      { branchId, lines },
      {
        onSuccess: setResult,
        onError: (error) => toast.error(parseApiError(error).message || 'Not everything was saved. Save again: nothing is counted twice.'),
      },
    )
  }

  const setTicks = (lines: PriceListLine[], on: boolean) =>
    setTicked((current) => {
      const next = new Set(current)
      for (const { line } of lines) {
        if (on) next.add(line)
        else next.delete(line)
      }
      return next
    })

  const chooseButton = (label: string, variant?: 'outline') => (
    <Button type="button" variant={variant} disabled={!branchId || read.isPending || apply.isPending} onClick={() => input.current?.click()}>
      {label}
    </Button>
  )
  const shown = groups[group]
  const canTick = group === 'change' || group === 'new'
  const allTicked = shown.length > 0 && shown.every((line) => ticked.has(line.line))
  const columnsReady = (columns.name !== undefined || columns.barcode !== undefined) && (columns.price !== undefined || columns.mrp !== undefined || columns.stock !== undefined)

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader title="Prices from a file" description={file ? file.name : 'Your own Excel or CSV list: items, prices and stock.'} />
      <input
        ref={input}
        type="file"
        className="hidden"
        accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => {
          const picked = event.target.files?.[0]
          event.target.value = ''
          if (!picked) return
          setFile(picked)
          setResult(null)
          readFile(picked, branchId)
        }}
      />

      {read.isPending ? (
        <LoadingState label="Reading your list..." variant="list" />
      ) : result ? (
        <Card className="space-y-4 p-5">
          <InlineNotice tone={result.failed.length > 0 ? 'warning' : 'success'}>
            <strong>{result.failed.length > 0 ? `${result.failed.length} not saved.` : 'All saved.'}</strong>{' '}
            {[result.changed > 0 ? `${result.changed} changed` : null, result.added > 0 ? `${result.added} new` : null, result.same > 0 ? `${result.same} were already right` : null].filter(Boolean).join(' · ') || 'Nothing was changed.'}
          </InlineNotice>
          {result.failed.map((failed) => (
            <p key={failed.line} className="text-sm text-slate-700">
              <strong>{list?.lines.find((line) => line.line === failed.line)?.name || `Line ${failed.line}`}</strong>: <span className="text-rose-700">{failed.message}</span>
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link to="/products">Back to products</Link></Button>
            {chooseButton('Choose another file', 'outline')}
          </div>
        </Card>
      ) : !list ? (
        <Card className="space-y-5 p-5">
          {branches.isError ? <ErrorState description="Can't load your shop." onRetry={() => void branches.refetch()} /> : null}
          {read.isError ? <InlineNotice tone="warning">{parseApiError(read.error).message || 'This file could not be read.'}</InlineNotice> : null}
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="h-8 w-8 shrink-0 text-slate-500" />
            <div>
              <p className="font-semibold text-slate-900">Use the list you already have</p>
              <p className="text-sm text-slate-600">
                From Excel, Google Sheets, Tally, Vyapar or any billing program. Save it as Excel (.xlsx) or CSV. The columns can be in any order; a barcode column helps most. You see everything before it is saved.
              </p>
            </div>
          </div>
          <table className="w-full max-w-lg text-left text-sm text-slate-600">
            <tbody>
              {EXAMPLE.map((row, index) => (
                <tr key={row[0]} className="border-b border-slate-200">
                  {row.map((cell) => <td key={cell} className={cn('py-2 pr-3', index === 0 && 'font-semibold text-slate-900')}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {all.length > 1 ? (
            <FormField className="max-w-xs" label="Whose stock is it?">
              <BranchSelector value={branchId} onChange={setPickedBranchId} />
            </FormField>
          ) : null}
          {chooseButton('Choose a file')}
        </Card>
      ) : choosingColumns ? (
        <Card className="space-y-4 p-5">
          <p className="text-sm text-slate-600">Which column is which? Each choice shows the first item as an example.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {COLUMN_QUESTIONS.map(({ field, label, helper }) => (
              <FormField key={field} label={label} description={helper}>
                <OptionSelect
                  value={columns[field] === undefined ? '' : String(columns[field])}
                  emptyLabel="Not in my list"
                  options={list.headings.map((heading, index) => ({ value: String(index), label: heading.example ? `${heading.title}: ${heading.example}` : heading.title }))}
                  onValueChange={(value) => setColumns((current) => ({ ...current, [field]: value === '' ? undefined : Number(value) }))}
                />
              </FormField>
            ))}
          </div>
          <Button type="button" disabled={!columnsReady} onClick={() => file && readFile(file, branchId, columns)}>
            Show my list
          </Button>
          {columnsReady ? null : <p className="text-xs text-slate-500">Choose the item name, and the price or the stock.</p>}
        </Card>
      ) : (
        <>
          {list.lines.length === 0 ? <InlineNotice tone="warning">No items found in this list. Check that the columns are right.</InlineNotice> : null}
          {list.cutOff ? <InlineNotice tone="warning">This list is very long. Only the first 3,000 lines are here; put the rest in a second file.</InlineNotice> : null}
          <div className="flex flex-wrap gap-2">
            {(Object.keys(GROUP_NAMES) as Group[])
              .filter((name) => groups[name].length > 0)
              .map((name) => (
                <Button
                  key={name}
                  type="button"
                  size="sm"
                  variant={name === group ? undefined : 'outline'}
                  aria-pressed={name === group}
                  onClick={() => {
                    setGroup(name)
                    setVisible(PAGE)
                  }}
                >
                  {GROUP_NAMES[name]} ({groups[name].length})
                </Button>
              ))}
          </div>
          {group === 'new' ? <p className="text-sm text-slate-600">You don't have these yet. Tick the ones to add; customers see them at once.</p> : null}
          {group === 'problem' ? <p className="text-sm text-slate-600">These are not saved. Correct them in your file, or change the product yourself.</p> : null}
          <div className="flex flex-wrap gap-2">
            {canTick && shown.length > 0 ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setTicks(shown, !allTicked)}>
                {allTicked ? 'Untick all' : 'Tick all'}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="outline" onClick={() => setChoosingColumns(true)}>
              Wrong columns?
            </Button>
            {chooseButton('Other file', 'outline')}
          </div>
          <Card className="divide-y divide-slate-100">
            {shown.slice(0, visible).map((line) => (
              <LineRow key={line.line} line={line} ticked={ticked.has(line.line)} onTick={canTick ? (on) => setTicks([line], on) : undefined} />
            ))}
          </Card>
          {shown.length > visible ? (
            <Button type="button" variant="outline" onClick={() => setVisible((count) => count + PAGE)}>
              Show more ({shown.length - visible} left)
            </Button>
          ) : null}
          <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg lg:bottom-4">
            {all.length > 1 ? <span className="text-xs text-slate-500">Stock is saved for {all.find((branch) => branch.id === branchId)?.name}.</span> : null}
            <Button type="button" disabled={ticked.size === 0} loading={apply.isPending} loadingText={`Saving ${done} of ${ticked.size}...`} onClick={save}>
              Save {ticked.size} {ticked.size === 1 ? 'item' : 'items'}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

function LineRow({ line, ticked, onTick }: { line: PriceListLine; ticked: boolean; onTick?: (on: boolean) => void }) {
  const title = line.match ? [line.match.name, line.match.size].filter(Boolean).join(' · ') : (line.catalogName ?? [line.name, line.size].filter(Boolean).join(' · '))
  const changes = changesOf(line)
  const amounts = [
    line.price !== null ? formatCurrency(line.price) : null,
    line.mrp !== null ? `MRP ${formatCurrency(line.mrp)}` : null,
    line.stock !== null ? `Stock ${line.stock}` : null,
  ].filter(Boolean)
  // The shop's own words, when they are not the product's: the shop sees what was matched with what.
  const inFile = letters(title) === letters(`${line.name}${line.size}`) ? null : line.name
  return (
    <label className={cn('flex items-start gap-3 px-4 py-3', onTick && 'cursor-pointer hover:bg-slate-50')}>
      {onTick ? <Checkbox checked={ticked} onCheckedChange={(on) => onTick(on === true)} aria-label={title || `Line ${line.line}`} /> : null}
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-medium text-slate-900">{title || `Line ${line.line}`}</span>
        {inFile ? <span className="block text-xs text-slate-500">In your list: {inFile}</span> : null}
        <span className="block text-slate-600">{(changes.length > 0 ? changes : amounts).join(' · ')}</span>
        {isFarOff(line) ? <span className="block text-xs text-amber-700">Very different from the price now. Is it right?</span> : null}
        {line.note ? <span className="block text-xs text-slate-500">{line.note}</span> : null}
        {line.problem ? <span className="block text-xs text-rose-700">{line.problem}</span> : null}
      </span>
    </label>
  )
}
