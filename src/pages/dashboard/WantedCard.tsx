import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

import { SectionCard } from '@/components/common'
import { useWantedQuery } from '@/features/dashboard/dashboard.api'
import { useAuthStore } from '@/store/auth.store'
import { useCatalogCartStore } from '@/features/catalog-cart/catalog-cart.store'

const SHOWN = 6

function Row({ to, onOpen, imageUrl, title, detail, hint }: { to: string; onOpen?: () => void; imageUrl: string | null; title: string; detail: string; hint: string }) {
  return (
    <li>
      <Link
        to={to}
        onClick={onOpen}
        className="flex h-full items-center gap-3 rounded-md border border-slate-200 bg-slate-50/80 p-3 transition hover:border-slate-300 hover:bg-white"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white text-base font-semibold text-slate-400 ring-1 ring-slate-200">
          {imageUrl ? <img alt="" className="h-full w-full object-contain" loading="lazy" src={imageUrl} /> : title.replace(/^\W+/u, '').charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium text-slate-900">{title}</span>
          <span className="block text-sm text-slate-600">{detail}</span>
          <span className="block truncate text-sm text-slate-500">{hint}</span>
        </span>
      </Link>
    </li>
  )
}

/** "Customers ask for". Not shown when there is nothing to show, or NearCart can't be reached. */
export function WantedCard() {
  const { t } = useTranslation('dashboard')
  const { data } = useWantedQuery()
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  const setShopType = useCatalogCartStore((state) => state.setShopType)
  if (!data || data.waiting.length + data.searches.length === 0) return null

  return (
    <SectionCard title={t('wanted')} description={t('wantedDescription', { count: data.days })}>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.waiting.slice(0, SHOWN).map((item) => (
          <Row
            key={item.variantId}
            to={`/inventory/balances?search=${encodeURIComponent(item.productName)}`}
            imageUrl={item.imageUrl}
            title={item.variantName ? `${item.productName}, ${item.variantName}` : item.productName}
            detail={t('wantedWaiting', { count: item.customers })}
            hint={t('wantedWaitingHint')}
          />
        ))}
        {data.searches.slice(0, SHOWN).map((search) => (
          <Row
            key={search.term}
            to={`/master-catalog?q=${encodeURIComponent(search.term)}`}
            // The catalog opens on the kind of shop these items belong to.
            onOpen={() => organizationId && setShopType(organizationId, search.items[0].industryId)}
            imageUrl={search.items[0].imageUrl}
            title={`“${search.term}”`}
            detail={t('wantedSearched', { count: search.customers })}
            hint={t('wantedAdd', { names: search.items.map((item) => item.name).join(', ') })}
          />
        ))}
      </ul>
    </SectionCard>
  )
}
