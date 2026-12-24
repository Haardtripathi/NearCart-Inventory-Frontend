import { CheckCircle2, ChevronRight, Circle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { SectionCard } from '@/components/common'
import { useShopSetupQuery, useShopStatusQuery } from '@/features/shop-status/shop-status.api'
import { usePermissions } from '@/hooks/usePermissions'

/** What is left between signing up and the first customer order. Gone once there is nothing left. */
export function SetupCard() {
  const { t } = useTranslation('dashboard')
  const canManage = usePermissions().canManageSalesOrderLifecycle
  const { data: setup } = useShopSetupQuery(canManage)
  const { data: status } = useShopStatusQuery()
  if (!setup) return null

  const listings = status?.items ?? []
  const approved = listings.some((item) => (item.approvalStatus ?? 'APPROVED') === 'APPROVED')
  const steps = [
    { key: 'photo', to: '/branches', title: t('setupPhoto'), hint: t('setupPhotoHint'), done: setup.photo },
    {
      key: 'details',
      to: '/branches',
      title: t('setupDetails'),
      hint: t('setupDetailsHint', { missing: setup.missing.map((item) => t(`setupMissing.${item}`)).join(', ') }),
      done: setup.missing.length === 0,
    },
    { key: 'products', to: '/master-catalog', title: t('setupProducts'), hint: t('setupProductsHint'), done: setup.products > 0 },
    {
      key: 'onSale',
      to: setup.priced ? '/inventory/balances' : '/products',
      title: setup.priced ? t('setupStock') : t('setupOnSale'),
      hint: setup.priced ? t('setupStockHint') : t('setupOnSaleHint'),
      done: setup.onSale,
    },
    {
      key: 'approval',
      to: null,
      title: t('setupApproval'),
      hint:
        listings.length === 0
          ? t('setupApprovalLater')
          : listings.every((item) => item.approvalStatus === 'REJECTED')
            ? t('setupApprovalNo')
            : t('setupApprovalNow'),
      // Nothing to tell the owner while NearCart can't be reached.
      done: approved || !status,
    },
  ]
  const done = steps.filter((step) => step.done).length
  if (done === steps.length) return null

  return (
    <SectionCard title={t('setup')} description={t('setupProgress', { done, total: steps.length })}>
      <ul className="divide-y divide-slate-100">
        {steps.map((step) => {
          const body = (
            <>
              {step.done ? <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" /> : <Circle className="h-6 w-6 shrink-0 text-slate-400" />}
              <span className="min-w-0 flex-1">
                <span className={step.done ? 'block text-slate-500' : 'block font-semibold text-slate-900'}>{step.title}</span>
                {step.done ? null : <span className="block text-sm text-slate-500">{step.hint}</span>}
              </span>
            </>
          )
          return (
            <li key={step.key}>
              {step.done || !step.to ? (
                <div className="flex items-center gap-4 py-3">{body}</div>
              ) : (
                <Link to={step.to} className="flex items-center gap-4 rounded-md py-3 transition hover:bg-slate-50">
                  {body}
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </SectionCard>
  )
}
