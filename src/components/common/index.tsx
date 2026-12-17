import * as React from 'react'
import { AlertTriangle, ChevronDown, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { usePagination } from '@/hooks/usePagination'
import type { PaginationMeta } from '@/types/api'
import type { ReactNode } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui'

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string
  description?: string
  actions?: ReactNode
  eyebrow?: string
}) {
  const { t } = useTranslation('common')
  const resolvedEyebrow = eyebrow === 'Workspace view' ? t('workspaceView') : eyebrow

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="space-y-1.5">
        {resolvedEyebrow ? (
          <span className="inline-flex text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-slate-400">
            {resolvedEyebrow}
          </span>
        ) : null}
        <div className="space-y-1">
          <h1 className="text-[1.7rem] font-semibold tracking-tight text-slate-900 sm:text-[1.9rem] md:text-[2.2rem]">{title}</h1>
          {description ? <p className="max-w-3xl text-sm leading-6 text-slate-500 sm:text-[0.95rem]">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto lg:justify-end">{actions}</div> : null}
    </div>
  )
}

export function BreadcrumbTrail({
  items,
  className,
}: {
  items: Array<{ label: string; to?: string }>
  className?: string
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn('overflow-x-auto', className)}>
      <ol className="flex min-w-max items-center gap-1.5 text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-slate-400">
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1

          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1.5">
              {item.to && !isCurrent ? (
                <Link className="transition hover:text-slate-600" to={item.to}>
                  {item.label}
                </Link>
              ) : (
                <span aria-current={isCurrent ? 'page' : undefined} className={isCurrent ? 'text-slate-600' : undefined}>
                  {item.label}
                </span>
              )}
              {!isCurrent ? <span aria-hidden="true" className="text-slate-300">/</span> : null}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardHeader className="flex flex-col gap-3 bg-white pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{action}</div> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function MetricCard({
  label,
  value,
  caption = 'Live snapshot',
  icon,
  tone,
  className,
}: {
  label: string
  value: ReactNode
  caption?: string
  icon?: ReactNode
  tone?: string
  className?: string
}) {
  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-3">
            <p className="text-sm font-medium text-slate-500">{label}</p>
            <div className="text-3xl font-semibold tracking-tight text-slate-900">{value}</div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.18em] text-slate-400">{caption}</p>
          </div>
          {icon ? <div className={cn('rounded-md border border-slate-200 p-3 shadow-sm', tone)}>{icon}</div> : null}
        </div>
      </CardContent>
    </Card>
  )
}

export function DetailGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={cn('grid gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>{children}</div>
}

export function DetailItem({
  label,
  value,
  hint,
  className,
  tone = 'muted',
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  className?: string
  tone?: 'muted' | 'success' | 'warning'
}) {
  const toneClasses = {
    muted: 'border-slate-200 bg-slate-50/80',
    success: 'border-emerald-100 bg-emerald-50/80',
    warning: 'border-amber-100 bg-amber-50/80',
  }

  return (
    <div className={cn('rounded-md border p-4', toneClasses[tone], className)}>
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <div className="mt-3 text-base font-semibold text-slate-900">{value}</div>
      {hint ? <div className="mt-2 text-sm leading-6 text-slate-500">{hint}</div> : null}
    </div>
  )
}

export function InlineNotice({
  children,
  className,
  tone = 'muted',
}: {
  children: ReactNode
  className?: string
  tone?: 'muted' | 'success' | 'warning'
}) {
  const toneClasses = {
    muted: 'border-slate-200 bg-slate-50/80 text-slate-600',
    success: 'border-emerald-100 bg-emerald-50/80 text-emerald-800',
    warning: 'border-amber-100 bg-amber-50/80 text-amber-800',
  }

  return (
    <div className={cn('rounded-md border p-4 text-sm leading-6', toneClasses[tone], className)}>
      {children}
    </div>
  )
}

export function DisclosurePanel({
  title,
  description,
  children,
  defaultOpen = false,
  className,
}: {
  title: string
  description?: string
  children: ReactNode
  defaultOpen?: boolean
  className?: string
}) {
  return (
    <details className={cn('group rounded-md border border-slate-200 bg-slate-50/80', className)} open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md px-4 py-3.5 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          {description ? <p className="text-xs leading-5 text-slate-500">{description}</p> : null}
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 shadow-sm transition group-open:rotate-180">
          <ChevronDown className="h-4 w-4" />
        </span>
      </summary>
      <div className="border-t border-slate-200 px-4 py-4">
        {children}
      </div>
    </details>
  )
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string
  description?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-h-[220px] flex-col items-center justify-center rounded-md border border-dashed border-slate-200/80 bg-slate-50/70 px-6 py-8 text-center', className)}>
      <div className="rounded-md border border-slate-200 bg-white p-3 shadow-sm">
        <AlertTriangle className="h-5 w-5 text-slate-400" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-slate-900">{title}</h3>
      {description ? <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  onRetry,
}: {
  title?: string
  description?: string
  onRetry?: () => void
}) {
  const { t } = useTranslation('common')

  return (
    <EmptyState
      title={title === 'Something went wrong' ? t('somethingWentWrong') : title}
      description={description}
      action={onRetry ? <Button onClick={onRetry}>{t('retry')}</Button> : undefined}
    />
  )
}

type LoadingStateVariant = 'compact' | 'dashboard' | 'list' | 'detail' | 'form' | 'workspace'

function LoadingHeaderSkeleton({
  showActions = true,
  compact = false,
}: {
  showActions?: boolean
  compact?: boolean
}) {
  return (
    <div className={cn('flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between', compact && 'gap-3')}>
      <div className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className={compact ? 'h-8 w-56 max-w-full' : 'h-10 w-72 max-w-full'} />
        <Skeleton className="h-4 w-full max-w-3xl" />
      </div>
      {showActions ? (
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Skeleton className="h-10 w-28" />
          <Skeleton className="h-10 w-24" />
        </div>
      ) : null}
    </div>
  )
}

function LoadingMetricCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rounded-md border border-slate-200 bg-white p-4 shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-12 w-12 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  )
}

function LoadingFilterSkeleton({ controls = 4 }: { controls?: number }) {
  return (
    <div className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: controls }).map((_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}

function LoadingListRows({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4 shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="rounded-md border border-slate-200/80 p-4">
          <div className={cn('grid gap-3', columns >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3')}>
            {Array.from({ length: columns }).map((__, columnIndex) => (
              <Skeleton
                key={columnIndex}
                className={cn(
                  'h-4 w-full',
                  columnIndex === columns - 1 ? 'md:max-w-[5.5rem]' : undefined,
                )}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function LoadingDetailCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rounded-md border border-slate-200 bg-white p-4 shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-7 w-28" />
          <Skeleton className="mt-3 h-3 w-full max-w-[10rem]" />
        </div>
      ))}
    </div>
  )
}

function LoadingSectionSkeleton({
  rows = 3,
  fields = 0,
}: {
  rows?: number
  fields?: number
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
      <div className="space-y-2 border-b border-slate-200 px-5 py-4">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-4 w-full max-w-lg" />
      </div>
      <div className="space-y-4 p-5">
        {fields > 0 ? (
          <div className={cn('grid gap-4', fields >= 3 ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2')}>
            {Array.from({ length: fields }).map((_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        ) : null}
        {rows > 0 ? (
          <div className="space-y-3">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="rounded-md border border-slate-200/80 p-4">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="mt-3 h-4 w-full max-w-3xl" />
                <Skeleton className="mt-2 h-4 w-2/3" />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function LoadingState({
  label = 'Loading data...',
  variant = 'list',
}: {
  label?: string
  variant?: LoadingStateVariant
}) {
  const { t } = useTranslation('common')
  const resolvedLabel = label === 'Loading data...' ? t('loadingData') : label

  if (variant === 'compact') {
    return (
      <div aria-busy="true" aria-live="polite" className="space-y-4">
        <span className="sr-only">{resolvedLabel}</span>
        <LoadingHeaderSkeleton compact showActions={false} />
        <LoadingSectionSkeleton fields={2} rows={2} />
      </div>
    )
  }

  if (variant === 'dashboard') {
    return (
      <div aria-busy="true" aria-live="polite" className="space-y-6">
        <span className="sr-only">{resolvedLabel}</span>
        <LoadingHeaderSkeleton />
        <LoadingMetricCards count={5} />
        <div className="grid gap-6 xl:grid-cols-3">
          <LoadingSectionSkeleton rows={4} />
          <LoadingSectionSkeleton rows={4} />
          <LoadingSectionSkeleton rows={4} />
        </div>
      </div>
    )
  }

  if (variant === 'detail') {
    return (
      <div aria-busy="true" aria-live="polite" className="space-y-6">
        <span className="sr-only">{resolvedLabel}</span>
        <LoadingHeaderSkeleton />
        <LoadingDetailCards />
        <LoadingSectionSkeleton rows={4} />
        <LoadingSectionSkeleton rows={5} />
      </div>
    )
  }

  if (variant === 'form') {
    return (
      <div aria-busy="true" aria-live="polite" className="space-y-6">
        <span className="sr-only">{resolvedLabel}</span>
        <LoadingHeaderSkeleton />
        <LoadingSectionSkeleton fields={3} rows={0} />
        <LoadingSectionSkeleton fields={4} rows={2} />
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-[0_14px_32px_rgba(15,23,42,0.08)] sm:flex-row sm:justify-end">
          <Skeleton className="h-10 w-full sm:w-28" />
          <Skeleton className="h-10 w-full sm:w-36" />
          <Skeleton className="h-10 w-full sm:w-36" />
        </div>
      </div>
    )
  }

  if (variant === 'workspace') {
    return (
      <div aria-busy="true" aria-live="polite" className="space-y-6">
        <span className="sr-only">{resolvedLabel}</span>
        <LoadingHeaderSkeleton />
        <LoadingSectionSkeleton rows={2} />
        <LoadingSectionSkeleton fields={3} rows={3} />
      </div>
    )
  }

  return (
    <div aria-busy="true" aria-live="polite" className="space-y-6">
      <span className="sr-only">{resolvedLabel}</span>
      <LoadingHeaderSkeleton />
      <LoadingFilterSkeleton />
      <LoadingListRows />
    </div>
  )
}

export function SearchInput({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <Input className="pl-10" {...props} />
    </div>
  )
}

export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3.5 shadow-[0_3px_12px_rgba(15,23,42,0.04)]">
      {/* On a phone: search on its own line, the rest two per line, so the list itself is visible. */}
      <div
        className={cn(
          'grid gap-3 [&>*]:min-w-0 [&>*]:w-full md:[&>*]:w-auto',
          'max-md:grid-cols-2 max-md:[&>*:first-child]:col-span-2 max-md:[&>*:last-child:nth-child(even)]:col-span-2',
          className,
        )}
      >
        {children}
      </div>
    </div>
  )
}

export function StatusBadge({ value }: { value?: string | null }) {
  const normalized = value?.toLowerCase() ?? ''
  const has = (...words: string[]) => words.some((word) => normalized.includes(word))
  let tone: 'default' | 'success' | 'warning' | 'danger' | 'muted' | 'info' = 'default'

  // Order matters: "unpaid" contains "paid" and "inactive" contains "active", so the good words
  // are checked last (both used to show in green).
  if (has('inactive', 'archived', 'rejected', 'cancelled', 'suspended')) {
    tone = 'danger'
  } else if (has('out_for_delivery')) {
    // Distinct from READY (warning, below) and CONFIRMED (falls through to default) — a driver
    // has picked up the order and it's genuinely in transit, not just prepped or newly confirmed.
    tone = 'info'
  } else if (has('unpaid', 'unverified', 'pending', 'draft', 'partial', 'ready')) {
    tone = 'warning'
  } else if (has('active', 'approved', 'delivered', 'paid', 'verified')) {
    tone = 'success'
  }

  return <Badge tone={tone}>{value?.replaceAll('_', ' ') ?? '—'}</Badge>
}

export function PaginationControls({
  pagination,
  onPageChange,
}: {
  pagination?: PaginationMeta
  onPageChange: (page: number) => void
}) {
  const { t } = useTranslation('common')
  const { pages, hasNext, hasPrevious } = usePagination(pagination?.page ?? 1, pagination?.totalPages ?? 1)

  if (!pagination || pagination.totalPages <= 1) {
    return null
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        {t('page')} {pagination.page} / {pagination.totalPages} · {pagination.totalItems} {t('items').toLowerCase()}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!hasPrevious} onClick={() => onPageChange(pagination.page - 1)}>
          {t('previous')}
        </Button>
        {pages.map((page) => (
          <Button
            key={page}
            className="hidden sm:inline-flex"
            variant={page === pagination.page ? 'default' : 'outline'}
            size="sm"
            onClick={() => onPageChange(page)}
          >
            {page}
          </Button>
        ))}
        <Button variant="outline" size="sm" disabled={!hasNext} onClick={() => onPageChange(pagination.page + 1)}>
          {t('next')}
        </Button>
      </div>
    </div>
  )
}

export interface DataTableColumn<T> {
  key: string
  header: string
  className?: string
  cellClassName?: string
  render: (item: T) => ReactNode
}

export function DataTable<T>({
  columns,
  items,
  empty,
  rowClassName,
  rowKey,
}: {
  columns: DataTableColumn<T>[]
  items: T[]
  empty?: ReactNode
  rowClassName?: (item: T) => string | undefined
  rowKey?: (item: T, index: number) => React.Key
}) {
  const { t } = useTranslation('common')

  if (!items.length) {
    return empty ? <>{empty}</> : <EmptyState title={t('noRecordsYet')} />
  }

  return (
    <>
      <div className="grid gap-3 md:hidden">
        {items.map((item, index) => (
          <Card key={rowKey?.(item, index) ?? index} className={rowClassName?.(item)}>
            <CardContent className="space-y-3 p-4">
              <div className="space-y-2">
                {columns
                  .filter((column) => column.key !== 'actions')
                  .map((column) => (
                    <div key={column.key} className={cn('grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-3', column.cellClassName)}>
                      <p className="pt-0.5 text-xs font-medium text-slate-500">{column.header}</p>
                      <div className="min-w-0 break-words text-sm text-slate-700">{column.render(item)}</div>
                    </div>
                  ))}
              </div>

              {columns.some((column) => column.key === 'actions') ? (
                <div className="border-t border-slate-200 pt-3">
                  {columns
                    .filter((column) => column.key === 'actions')
                    .map((column) => (
                      <div key={column.key} className={cn('space-y-1', column.cellClassName)}>
                        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-slate-400">
                          {column.header}
                        </p>
                        <div className="text-sm text-slate-600">{column.render(item)}</div>
                      </div>
                    ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-md border border-slate-200 bg-white md:block">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key} className={column.className}>
                    {column.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item, index) => (
                <TableRow key={rowKey?.(item, index) ?? index} className={rowClassName?.(item)}>
                  {columns.map((column) => (
                    <TableCell key={column.key} className={cn(column.className, column.cellClassName)}>
                      {column.render(item)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </>
  )
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  onConfirm,
  destructive = false,
  loading = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  confirmLabel?: string
  onConfirm: () => void
  destructive?: boolean
  // Pass a mutation's `isPending` here so a rapid double-click on the confirm action can't fire
  // it twice — Radix closes the dialog on click by default, but the click that starts the async
  // action and the dialog's close animation aren't synchronous, so a second click can still land.
  loading?: boolean
}) {
  const { t } = useTranslation('common')

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="outline" disabled={loading}>{t('cancel')}</Button>
          </AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button variant={destructive ? 'destructive' : 'default'} loading={loading} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export { LocationPickerMap, type ResolvedAddress } from './LocationPickerMap'
