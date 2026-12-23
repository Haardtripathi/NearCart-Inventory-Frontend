import { AlertCircle, CheckCircle2, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { InlineNotice } from '@/components/common'
import { Button } from '@/components/ui'
import { cartLineTitle } from '@/features/catalog-cart/catalog-cart.logic'
import type { CatalogSendResult } from '@/features/catalog-cart/catalog-send.store'
import { cn } from '@/lib/utils'
import type { CatalogCartLine } from '@/types/masterCatalog'
import { CatalogPhoto } from './CatalogPhoto'

/** What happened: added, already there, refused (with the reason) and not sent. */
export function SendResultPanel({
  result,
  branchName,
  onRetry,
  onBackToList,
}: {
  result: CatalogSendResult
  /** Only when the shop has several branches. */
  branchName: string | null
  onRetry: () => void
  onBackToList: () => void
}) {
  const { t } = useTranslation('masterCatalog')
  const { added, alreadyInShop, failed, notSent, stoppedBecause } = result
  const allGood = failed.length === 0 && notSent.length === 0
  const underOtherName = alreadyInShop.filter((entry) => entry.reason)
  const counts = [
    { label: t('result.addedLabel'), count: added.length, icon: CheckCircle2, className: 'text-emerald-600' },
    { label: t('result.thereLabel'), count: alreadyInShop.length, icon: Store, className: 'text-sky-600', hint: t('result.thereHint') },
    { label: t('result.failedLabel'), count: failed.length, icon: AlertCircle, className: 'text-rose-600' },
  ]

  return (
    <section className="mx-auto max-w-2xl space-y-5 rounded-md border border-slate-200 bg-white p-5 sm:p-7" role="status">
      <div className="flex flex-col items-center text-center">
        <span className={cn('flex h-16 w-16 items-center justify-center rounded-full', allGood ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600')}>
          {allGood ? <CheckCircle2 className="h-9 w-9" /> : <AlertCircle className="h-9 w-9" />}
        </span>
        <h2 className="mt-4 text-2xl font-semibold text-slate-900">
          {added.length > 0 ? t('result.added', { count: added.length }) : t(allGood ? 'result.allThere' : notSent.length > 0 ? 'result.notFinished' : 'result.nothingAdded')}
        </h2>
        {added.length > 0 && branchName ? <p className="mt-1 text-sm text-slate-500">{t('result.to', { branch: branchName })}</p> : null}
      </div>

      {notSent.length > 0 ? (
        <InlineNotice tone="warning">
          <strong className="block">{t('result.notSent', { count: notSent.length })}</strong>
          {stoppedBecause ?? t('result.noConnection')} {t('result.safeToRetry')}
        </InlineNotice>
      ) : null}

      <dl className="divide-y divide-slate-100 rounded-md border border-slate-200">
        {counts.map(({ label, count, icon: Icon, className, hint }) => (
          <div key={label} className="flex items-center gap-3 px-4 py-3">
            <Icon className={cn('h-5 w-5 shrink-0', count > 0 ? className : 'text-slate-300')} />
            <dt className="flex-1 text-sm font-medium text-slate-700">
              {label}
              {hint && count > 0 ? <span className="block text-xs text-slate-500">{hint}</span> : null}
            </dt>
            <dd className={cn('text-lg font-bold', count > 0 ? className : 'text-slate-400')}>{count}</dd>
          </div>
        ))}
      </dl>

      {failed.length > 0 ? <LineList title={t('result.failedTitle')} entries={failed} bad /> : null}
      {underOtherName.length > 0 ? <LineList title={t('result.thereTitle')} entries={underOtherName} /> : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {notSent.length > 0 ? (
          <>
            <Button variant="outline" className="h-11" onClick={onBackToList}>{t('result.seeList')}</Button>
            <Button className="h-11" onClick={onRetry}>{t('result.tryAgain')}</Button>
          </>
        ) : (
          <>
            <Button variant="outline" className="h-11" asChild>
              <Link to="/master-catalog">{t('result.addMore')}</Link>
            </Button>
            {failed.length > 0 ? (
              <Button className="h-11" onClick={onBackToList}>{t('result.fix', { count: failed.length })}</Button>
            ) : (
              <Button className="h-11" asChild>
                <Link to="/products">{t('result.myProducts')}</Link>
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function LineList({ title, entries, bad = false }: { title: string; entries: Array<{ line: CatalogCartLine; reason: string | null }>; bad?: boolean }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {entries.map(({ line, reason }) => (
          <li key={line.key} className="flex items-center gap-3 rounded-md border border-slate-200 p-2.5">
            <CatalogPhoto src={line.imageUrl} name={line.itemName} className="h-11 w-11 shrink-0 text-base" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{cartLineTitle(line)}</p>
              <p className={cn('text-xs', bad ? 'font-medium text-rose-600' : 'text-slate-500')}>{reason}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
