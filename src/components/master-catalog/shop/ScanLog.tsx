import { AlertCircle, Check, HelpCircle, Loader2, Store, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { CatalogPhoto } from './CatalogPhoto'

export interface ScanEntry {
  id: number
  code: string
  status: 'looking' | 'added' | 'inList' | 'inShop' | 'found' | 'unknown' | 'failed'
  name?: string
  imageUrl?: string | null
  lineKey?: string
  productId?: string
}

const LABELS: Record<ScanEntry['status'], { key: string; icon: typeof Check; className: string }> = {
  looking: { key: 'shop.scanLooking', icon: Loader2, className: 'text-slate-500' },
  added: { key: 'shop.scanAdded', icon: Check, className: 'text-emerald-700' },
  inList: { key: 'shop.scanInList', icon: Check, className: 'text-sky-700' },
  inShop: { key: 'shop.scanInShop', icon: Store, className: 'text-sky-700' },
  found: { key: 'shop.scanFound', icon: Check, className: 'text-sky-700' },
  unknown: { key: 'shop.scanUnknown', icon: HelpCircle, className: 'text-amber-700' },
  failed: { key: 'shop.scanFailed', icon: AlertCircle, className: 'text-rose-700' },
}

/** What the last scans did, newest first, so nobody has to look up from the shelf at every beep. */
export function ScanLog({ entries, canAdd, onUndo, onDismiss }: { entries: ScanEntry[]; canAdd: boolean; onUndo: (entry: ScanEntry) => void; onDismiss: () => void }) {
  const { t } = useTranslation('masterCatalog')

  if (entries.length === 0) {
    return null
  }

  return (
    <div className="relative rounded-md border border-slate-200 bg-white p-2 pr-12 shadow-[0_3px_12px_rgba(15,23,42,0.04)]" aria-live="polite">
      <ul className="divide-y divide-slate-100">
        {entries.map((entry) => {
          const { key, icon: Icon, className } = LABELS[entry.status]
          return (
            <li key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1 py-2">
              {entry.name ? <CatalogPhoto src={entry.imageUrl} name={entry.name} className="h-11 w-11 shrink-0 text-base" /> : null}
              <div className="min-w-0 flex-1 basis-40">
                <p className={cn('flex items-center gap-1.5 text-xs font-semibold', className)}>
                  <Icon className={cn('h-4 w-4 shrink-0', entry.status === 'looking' ? 'animate-spin' : '')} />
                  {t(key, { code: entry.code })}
                </p>
                <p className="truncate text-sm font-semibold text-slate-900">{entry.name ?? t('shop.barcode', { code: entry.code })}</p>
              </div>
              {entry.status === 'added' ? (
                <Button size="sm" variant="outline" onClick={() => onUndo(entry)}>{t('shop.undo')}</Button>
              ) : null}
              {entry.status === 'inShop' && entry.productId ? (
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/products/${entry.productId}`}>{t('shop.openProduct')}</Link>
                </Button>
              ) : null}
              {entry.status === 'unknown' && canAdd ? (
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/products/new?barcode=${entry.code}`}>{t('shop.addByHand')}</Link>
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
      <Button size="icon" variant="ghost" className="absolute right-1 top-1" aria-label={t('shop.dismiss')} onClick={onDismiss}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  )
}
