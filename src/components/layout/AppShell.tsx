import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowRightLeft,
  Banknote,
  Bike,
  BookOpen,
  Boxes,
  Building2,
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  FileText,
  Globe,
  LayoutDashboard,
  MessageSquareWarning,
  Menu,
  Package2,
  Percent,
  Ruler,
  Scale,
  Siren,
  Megaphone,
  Star,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tags,
  TrendingDown,
  Truck,
  Users,
  Warehouse,
  MapPin,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router-dom'

import { LanguageSwitcher } from '@/components/language/LanguageSwitcher'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { BreadcrumbTrail, LoadingState } from '@/components/common'
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, OptionSelect, Sheet, SheetContent } from '@/components/ui'
import { GoodsPrompt } from '@/features/goods-payments/GoodsPrompt'
import { useHasDriverMoney, useOpenGoodsPaymentsQuery } from '@/features/goods-payments/goods-payments.api'
import { useGoodsDisputesQuery } from '@/features/goods-payments/driver-cash.api'
import { useMyOrganizationsQuery } from '@/features/organizations/organizations.api'
import { usePageVisibilityQuery } from '@/features/organizations/pageVisibility.api'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/auth.store'
import { getUserRoleLabel } from '@/lib/labels'

interface NavigationItem {
  to: string
  label: string
  translationKey?: string
  icon: LucideIcon
  requiresRole?: string
  requiresAnyRole?: string[]
  /**
   * Key into the org's `enabledPages` sidebar-visibility settings (Settings > Sidebar pages).
   * Items without a key (Dashboard, Settings) are always shown — they're either the landing page
   * or the page that controls this very toggle. Multiple nav items can share a key (Inventory
   * Balances + Inventory Ledger both map to "inventory") so they hide/show together.
   */
  visibilityKey?: string
  /** Drivers paying shops for the goods: hidden while there is nothing of it (or on an older backend). */
  onlyWith?: 'driverMoney' | 'driverCash'
}

interface NavigationSection {
  id: string
  label: string
  translationKey?: string
  items: NavigationItem[]
}

interface RouteMeta {
  match: RegExp
  titleDefault: string
  titleNs?: string
  titleKey?: string
  descriptionDefault: string
  descriptionNs?: string
  descriptionKey?: string
}

interface BreadcrumbItem {
  to?: string
  label: string
}

const navigationSections: NavigationSection[] = [
  {
    id: 'overview',
    label: 'Overview',
    translationKey: 'overviewSection',
    items: [
      { to: '/dashboard', label: 'Dashboard', translationKey: 'dashboard', icon: LayoutDashboard },
      { to: '/organizations', label: 'Organizations', translationKey: 'organizations', icon: Building2, visibilityKey: 'organizations' },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalog',
    translationKey: 'catalogSection',
    items: [
      // Backend GET /master-catalog/* allows all authenticated org roles (READ_WRITE_STAFF_ROLES =
      // every UserRole) — only the platform-catalog mutation buttons inside the page are gated to
      // SUPER_ADMIN (permissions.canManageMasterPlatform). Restricting the nav link itself to
      // SUPER_ADMIN previously hid it from MANAGER/STAFF even though they're backend-authorized to
      // browse and import from it.
      { to: '/master-catalog', label: 'Master Catalog', translationKey: 'masterCatalog', icon: BookOpen, visibilityKey: 'masterCatalog' },
      { to: '/products', label: 'Products', translationKey: 'products', icon: Boxes, visibilityKey: 'products' },
      { to: '/categories', label: 'Categories', translationKey: 'categories', icon: Tags, visibilityKey: 'categories' },
      { to: '/brands', label: 'Brands', translationKey: 'brands', icon: Tags, visibilityKey: 'brands' },
      { to: '/units', label: 'Units', translationKey: 'units', icon: Ruler, visibilityKey: 'units' },
      { to: '/tax-rates', label: 'Tax Rates', translationKey: 'taxRates', icon: Percent, visibilityKey: 'taxRates' },
      { to: '/suppliers', label: 'Suppliers', translationKey: 'suppliers', icon: Truck, visibilityKey: 'suppliers' },
      { to: '/customers', label: 'Customers', translationKey: 'customers', icon: Users, visibilityKey: 'customers' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    translationKey: 'operationsSection',
    items: [
      { to: '/inventory/balances', label: 'Inventory Balances', translationKey: 'inventoryBalances', icon: Warehouse, visibilityKey: 'inventory' },
      { to: '/inventory/buy-soon', label: 'Buy soon', icon: TrendingDown, visibilityKey: 'inventory' },
      { to: '/inventory/expiring', label: 'Expires soon', icon: CalendarClock, visibilityKey: 'inventory' },
      { to: '/inventory/ledger', label: 'Inventory Ledger', translationKey: 'inventoryLedger', icon: FileText, visibilityKey: 'inventory' },
      { to: '/purchases', label: 'Purchases', translationKey: 'purchases', icon: ShoppingBag, visibilityKey: 'purchases' },
      { to: '/sales-orders', label: 'Sales Orders', translationKey: 'salesOrders', icon: ShoppingCart, visibilityKey: 'salesOrders' },
      { to: '/sales-report', label: 'Sales Report', translationKey: 'salesReport', icon: ChartColumn, visibilityKey: 'salesOrders' },
      { to: '/order-cases', label: 'Customer Reports', icon: MessageSquareWarning, requiresAnyRole: ['SUPER_ADMIN', 'ORG_ADMIN', 'MANAGER'], visibilityKey: 'salesOrders' },
      { to: '/reviews', label: 'Customer Reviews', icon: Star, visibilityKey: 'salesOrders' },
      { to: '/driver-money', label: 'Money with drivers', translationKey: 'driverMoney', icon: Banknote, onlyWith: 'driverMoney' },
      { to: '/stock-transfers', label: 'Stock Transfers', translationKey: 'stockTransfers', icon: ArrowRightLeft, visibilityKey: 'stockTransfers' },
      { to: '/branches', label: 'Branches', translationKey: 'branches', icon: Store, visibilityKey: 'branches' },
      { to: '/shop-drivers', label: 'Shop Drivers', icon: Bike, requiresAnyRole: ['SUPER_ADMIN', 'ORG_ADMIN', 'MANAGER'] },
    ],
  },
  {
    id: 'admin',
    label: 'Administration',
    translationKey: 'administrationSection',
    items: [
      { to: '/audit-logs', label: 'Audit Logs', translationKey: 'auditLogs', icon: ShieldCheck, requiresRole: 'SUPER_ADMIN', visibilityKey: 'auditLogs' },
      { to: '/users', label: 'Users', icon: Users, requiresAnyRole: ['SUPER_ADMIN', 'ORG_ADMIN'], visibilityKey: 'users' },
      { to: '/platform/organizations', label: 'Platform Organizations', translationKey: 'platformOrganizations', icon: Globe, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/sos', label: 'Driver SOS', icon: Siren, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/waiting-areas', label: 'Where people wait', icon: MapPin, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/reviews', label: 'Reported reviews', icon: Star, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/notices', label: 'Notices', icon: Megaphone, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/order-cases', label: 'Reports for NearCart', icon: MessageSquareWarning, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/chat-reports', label: 'Chat Reports', icon: MessageSquareWarning, requiresRole: 'SUPER_ADMIN' },
      { to: '/platform/driver-disputes', label: 'Disputes', translationKey: 'driverDisputes', icon: Scale, requiresRole: 'SUPER_ADMIN', onlyWith: 'driverCash' },
      { to: '/platform/driver-weeks', label: 'Driver weeks', translationKey: 'driverWeeks', icon: CalendarCheck, requiresRole: 'SUPER_ADMIN', onlyWith: 'driverCash' },
      { to: '/drivers', label: 'Drivers', translationKey: 'drivers', icon: Bike, requiresRole: 'SUPER_ADMIN' },
      { to: '/settings', label: 'Settings', translationKey: 'settings', icon: Settings },
    ],
  },
]

const organizationOptionalRoutes = ['/master-catalog', '/organizations', '/settings', '/platform', '/drivers']

const routeMeta: RouteMeta[] = [
  {
    match: /^\/dashboard/,
    titleDefault: 'Dashboard',
    titleNs: 'dashboard',
    titleKey: 'title',
    descriptionDefault: 'A quick pulse on catalog health, stock pressure, and recent operational activity.',
    descriptionNs: 'dashboard',
    descriptionKey: 'description',
  },
  {
    match: /^\/organizations/,
    titleDefault: 'Organizations',
    titleNs: 'organizations',
    titleKey: 'title',
    descriptionDefault: 'Select an existing organization or create your first one to unlock inventory, branches, products, and orders.',
    descriptionNs: 'organizations',
    descriptionKey: 'description',
  },
  {
    match: /^\/master-catalog\/items\/[^/]+$/,
    titleDefault: 'Master Catalog Item',
    descriptionDefault: 'Review platform catalog metadata, variant templates, and import readiness.',
  },
  {
    match: /^\/master-catalog\/cart$/,
    titleDefault: 'Prices and stock',
    titleNs: 'masterCatalog',
    titleKey: 'cart.title',
    descriptionDefault: 'Set your price and stock, then add everything to your shop.',
  },
  {
    match: /^\/master-catalog(\/.*)?$/,
    titleDefault: 'Master Catalog',
    titleNs: 'masterCatalog',
    titleKey: 'title',
    descriptionDefault: 'Browse reusable catalog templates, maintain platform categories, and import clean product records into an organization.',
    descriptionNs: 'masterCatalog',
    descriptionKey: 'description',
  },
  {
    match: /^\/products\/[^/]+\/variants\/[^/]+\/edit/,
    titleDefault: 'Edit Product Variant',
    descriptionDefault: 'Update variant-level pricing, inventory settings, and language overrides.',
  },
  {
    match: /^\/products\/prices/,
    titleDefault: 'Change prices',
    descriptionDefault: 'Type the new prices, then save them together.',
  },
  {
    match: /^\/products\/new/,
    titleDefault: 'Create Product',
    titleNs: 'products',
    titleKey: 'createTitle',
    descriptionDefault: 'Create a new product for the active organization.',
    descriptionNs: 'products',
    descriptionKey: 'formDescription',
  },
  {
    match: /^\/products\/[^/]+\/edit/,
    titleDefault: 'Edit Product',
    titleNs: 'products',
    titleKey: 'editTitle',
    descriptionDefault: 'Update product details, translations, and inventory settings.',
    descriptionNs: 'products',
    descriptionKey: 'formDescription',
  },
  {
    match: /^\/products\/[^/]+$/,
    titleDefault: 'Product Details',
    descriptionDefault: 'Review product details, inventory state, and recent activity.',
  },
  {
    match: /^\/products/,
    titleDefault: 'Products',
    titleNs: 'products',
    titleKey: 'title',
    descriptionDefault: 'Browse and manage product records for the active organization.',
    descriptionNs: 'products',
    descriptionKey: 'listDescription',
  },
  {
    match: /^\/categories/,
    titleDefault: 'Categories',
    descriptionDefault: 'Manage product categorization and translation-ready category trees.',
  },
  {
    match: /^\/brands/,
    titleDefault: 'Brands',
    descriptionDefault: 'Manage organization-level brand records used across products and imports.',
  },
  {
    match: /^\/suppliers/,
    titleDefault: 'Suppliers',
    descriptionDefault: 'Manage supplier records, contacts, and procurement-ready details.',
  },
  {
    match: /^\/tax-rates/,
    titleDefault: 'Tax Rates',
    descriptionDefault: 'Manage tax rates used for product pricing and invoicing.',
  },
  {
    match: /^\/customers/,
    titleDefault: 'Customers',
    descriptionDefault: 'Manage customer records for walk-in and account-based orders.',
  },
  {
    match: /^\/inventory\/balances/,
    titleDefault: 'Inventory Balances',
    descriptionDefault: 'Review stock availability, low stock risk, and branch-level balances.',
  },
  {
    match: /^\/inventory\/buy-soon/,
    titleDefault: 'Buy soon',
    descriptionDefault: 'What runs out soon, ready to send to your wholesaler.',
  },
  {
    match: /^\/inventory\/expiring/,
    titleDefault: 'Expires soon',
    descriptionDefault: 'What to sell first, send back or throw away.',
  },
  {
    match: /^\/inventory\/ledger/,
    titleDefault: 'Inventory Ledger',
    descriptionDefault: 'Track stock movement history across the active organization.',
  },
  {
    match: /^\/inventory\/adjustments\/new/,
    titleDefault: 'Stock Adjustment',
    descriptionDefault: 'Post manual stock increases or decreases with full audit context.',
  },
  {
    match: /^\/purchases\/new/,
    titleDefault: 'Create Purchase',
    descriptionDefault: 'Create a purchase receipt and prepare it for posting into stock.',
  },
  {
    match: /^\/purchases\/[^/]+$/,
    titleDefault: 'Purchase Details',
    descriptionDefault: 'Review purchase receipt details and posting state.',
  },
  {
    match: /^\/purchases/,
    titleDefault: 'Purchases',
    descriptionDefault: 'Manage procurement receipts and stock intake workflows.',
  },
  {
    match: /^\/sales-orders\/new/,
    titleDefault: 'Create Sales Order',
    descriptionDefault: 'Create a sales order for walk-in or account-based fulfillment.',
  },
  {
    match: /^\/sales-orders\/[^/]+$/,
    titleDefault: 'Sales Order Details',
    descriptionDefault: 'Review order status, payment state, and fulfillment progress.',
  },
  {
    match: /^\/sales-orders/,
    titleDefault: 'Sales Orders',
    descriptionDefault: 'Manage outgoing orders and their operational state.',
  },
  {
    match: /^\/stock-transfers\/new/,
    titleDefault: 'Create Stock Transfer',
    descriptionDefault: 'Move stock between branches with approval-ready transfer records.',
  },
  {
    match: /^\/stock-transfers\/[^/]+$/,
    titleDefault: 'Stock Transfer Details',
    descriptionDefault: 'Review branch-to-branch stock transfer status and line items.',
  },
  {
    match: /^\/stock-transfers/,
    titleDefault: 'Stock Transfers',
    descriptionDefault: 'Manage inter-branch stock movement requests and approvals.',
  },
  {
    match: /^\/branches/,
    titleDefault: 'Branches',
    descriptionDefault: 'Manage branch locations and their operational settings.',
  },
  {
    match: /^\/audit-logs/,
    titleDefault: 'Audit Logs',
    descriptionDefault: 'Review organization-level audit trails and workflow events.',
  },
  {
    match: /^\/settings/,
    titleDefault: 'Settings',
    titleNs: 'settings',
    titleKey: 'title',
    descriptionDefault: 'Profile details, language preferences, and backend connection visibility.',
    descriptionNs: 'settings',
    descriptionKey: 'description',
  },
  {
    match: /^\/users/,
    titleDefault: 'Users',
    descriptionDefault: 'Manage invited users, workspace roles, and branch-scoped access.',
  },
  {
    match: /^\/platform\/order-cases/,
    titleDefault: 'Reports for NearCart',
    descriptionDefault: 'Customer reports that need a decision from NearCart.',
  },
  {
    match: /^\/sales-report/,
    titleDefault: 'Sales report',
    titleNs: 'salesReport',
    titleKey: 'title',
    descriptionDefault: 'What you sold, what sells best, and what stays on the shelf.',
    descriptionNs: 'salesReport',
    descriptionKey: 'description',
  },
  {
    match: /^\/driver-money/,
    titleDefault: 'Money with drivers',
    titleNs: 'goodsPayments',
    titleKey: 'pageTitle',
    descriptionDefault: 'Drivers pay you for the goods, and get it back when an order is not delivered.',
    descriptionNs: 'goodsPayments',
    descriptionKey: 'pageDescription',
  },
  {
    match: /^\/platform\/driver-disputes/,
    titleDefault: 'Disputes',
    titleNs: 'driverCash',
    titleKey: 'disputes.title',
    descriptionDefault: 'Shops and drivers that do not agree about a payment.',
    descriptionNs: 'driverCash',
    descriptionKey: 'disputes.description',
  },
  {
    match: /^\/platform\/driver-weeks/,
    titleDefault: 'Driver weeks',
    titleNs: 'driverCash',
    titleKey: 'weeks.title',
    descriptionDefault: 'What drivers collected, earned, and who pays whom.',
    descriptionNs: 'driverCash',
    descriptionKey: 'weeks.description',
  },
  {
    match: /^\/order-cases/,
    titleDefault: 'Customer Reports',
    descriptionDefault: 'Problems customers reported about their orders.',
  },
  {
    match: /^\/reviews/,
    titleDefault: 'Customer Reviews',
    descriptionDefault: 'What customers wrote about your shop, and your answers.',
  },
  {
    match: /^\/platform\/notices/,
    titleDefault: 'Notices',
    descriptionDefault: 'Tell everyone in an area something, or pause new orders there.',
  },
  {
    match: /^\/platform\/reviews/,
    titleDefault: 'Reported reviews',
    descriptionDefault: 'Reviews that customers or shops reported.',
  },
  {
    match: /^\/platform\/sos/,
    titleDefault: 'Driver SOS',
    descriptionDefault: 'Drivers who asked for help on the road.',
  },
  {
    match: /^\/platform\/organizations/,
    titleDefault: 'Platform Organizations',
    descriptionDefault: 'Cross-organization overview for the platform owner: activity, volume, and health signals across every tenant.',
  },
  {
    match: /^\/shop-drivers/,
    titleDefault: 'Shop Drivers',
    descriptionDefault: "Your branches' own delivery drivers and their store codes.",
  },
  {
    match: /^\/drivers/,
    titleDefault: 'Drivers',
    descriptionDefault: 'Verify or suspend drivers in the platform-wide delivery pool.',
  },
]

function routeRequiresOrganization(pathname: string) {
  return !organizationOptionalRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}

function isRouteActive(pathname: string, route: string) {
  return pathname === route || pathname.startsWith(`${route}/`)
}

function canAccessNavigationItem(item: NavigationItem, currentUserRole?: string | null) {
  return (!item.requiresRole || item.requiresRole === currentUserRole) && (!item.requiresAnyRole || item.requiresAnyRole.includes(currentUserRole ?? ''))
}

/**
 * Sidebar-declutter check only (Settings > Sidebar pages), not a security boundary — direct
 * route access still works even when a module is toggled off here. Fails open (shows the item)
 * until the enabledPages settings have loaded, and for any key not present in the map, so a
 * slow/failed settings fetch never hides the whole sidebar.
 */
function isNavigationItemVisible(item: NavigationItem, enabledPages?: Record<string, boolean>) {
  if (!item.visibilityKey || !enabledPages) {
    return true
  }

  return enabledPages[item.visibilityKey] !== false
}

function getNavigationLabel(item: NavigationItem, translate: (key: string, options?: Record<string, unknown>) => string) {
  return item.translationKey
    ? translate(item.translationKey, { ns: 'navigation', defaultValue: item.label })
    : item.label
}

function resolveRouteMeta(pathname: string) {
  return routeMeta.find((meta) => meta.match.test(pathname)) ?? null
}

function getOrganizationOptionLabel(organization: { name: string; slug: string; email?: string | null }) {
  return (
    <div className="min-w-0">
      <div className="truncate font-medium text-slate-900">{organization.name}</div>
      <div className="truncate text-xs text-slate-500">{organization.email ?? organization.slug}</div>
    </div>
  )
}

function translateRouteTitle(meta: RouteMeta, translate: (key: string, options?: Record<string, unknown>) => string) {
  return meta.titleKey
    ? translate(meta.titleKey, { ns: meta.titleNs, defaultValue: meta.titleDefault })
    : meta.titleDefault
}

function resolveBreadcrumbLabel(pathname: string, translate: (key: string, options?: Record<string, unknown>) => string) {
  const matchingNavigationItem = navigationSections
    .flatMap((section) => section.items)
    .find((item) => item.to === pathname)

  if (matchingNavigationItem) {
    return getNavigationLabel(matchingNavigationItem, translate)
  }

  if (pathname === '/inventory') {
    return translate('inventory', { ns: 'common' })
  }

  if (pathname === '/master-catalog/items') {
    return translate('items', { ns: 'common' })
  }

  const meta = resolveRouteMeta(pathname)
  if (meta) {
    return translateRouteTitle(meta, translate)
  }

  const lastSegment = pathname.split('/').filter(Boolean).at(-1)
  if (!lastSegment) {
    return translate('dashboard', { ns: 'common' })
  }

  return lastSegment
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function buildBreadcrumbs(pathname: string, translate: (key: string, options?: Record<string, unknown>) => string) {
  const dashboardLabel = translate('dashboard', {
    ns: 'navigation',
    defaultValue: translate('dashboard', { ns: 'common' }),
  })

  if (pathname === '/dashboard') {
    return [{ label: dashboardLabel }]
  }

  const breadcrumbs: BreadcrumbItem[] = [{ to: '/dashboard', label: dashboardLabel }]
  const segments = pathname.split('/').filter(Boolean)
  let currentPath = ''

  segments.forEach((segment, index) => {
    currentPath += `/${segment}`

    if (currentPath === '/dashboard') {
      return
    }

    const label = resolveBreadcrumbLabel(currentPath, translate)
    if (!label || breadcrumbs[breadcrumbs.length - 1]?.label === label) {
      return
    }

    breadcrumbs.push({
      to: index === segments.length - 1 ? undefined : currentPath,
      label,
    })
  })

  return breadcrumbs
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useLocation().pathname
  const { t } = useTranslation()
  const { role: currentUserRole } = useAuth()
  const pageVisibilityQuery = usePageVisibilityQuery()
  const enabledPages = pageVisibilityQuery.data?.enabledPages
  const activeSectionId = useMemo(
    () =>
      navigationSections.find((section) =>
        section.items.some((item) => isRouteActive(pathname, item.to)),
      )?.id ?? navigationSections[0]?.id,
    [pathname],
  )
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})
  const openMoney = useOpenGoodsPaymentsQuery().data?.items
  const disputes = useGoodsDisputesQuery(1).data
  const available = { driverMoney: useHasDriverMoney(), driverCash: Boolean(disputes) }
  const waitingCounts: Record<string, number | undefined> = {
    '/driver-money': openMoney?.filter((item) => item.todo === 'ANSWER' || item.todo === 'GIVE_BACK').length,
    '/platform/driver-disputes': disputes?.pagination.totalItems,
  }

  return (
    <nav className="space-y-1">
      {navigationSections.map((section) => {
        const visibleItems = section.items.filter(
          (item) =>
            canAccessNavigationItem(item, currentUserRole) && isNavigationItemVisible(item, enabledPages) && (!item.onlyWith || available[item.onlyWith]),
        )

        if (visibleItems.length === 0) {
          return null
        }

        const isOpen = openSections[section.id] ?? section.id === activeSectionId

        return (
          <div key={section.id} className="space-y-0.5">
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-md px-3 py-2 text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-sidebar-muted transition hover:text-sidebar-foreground"
              onClick={() =>
                setOpenSections((current) => ({
                  ...current,
                  [section.id]: !isOpen,
                }))
              }
            >
              <span>{section.translationKey ? t(section.translationKey, { ns: 'navigation', defaultValue: section.label }) : section.label}</span>
              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>

            {isOpen ? (
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const active = isRouteActive(pathname, item.to)
                  const Icon = item.icon

                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={onNavigate}
                      className={
                        active
                          ? 'relative flex items-center gap-2.5 rounded-md bg-sidebar-accent px-3 py-2 text-[0.87rem] font-semibold text-sidebar-accent-foreground before:absolute before:left-0 before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-sidebar-primary'
                          : 'flex items-center gap-2.5 rounded-md px-3 py-2 text-[0.87rem] font-medium text-sidebar-foreground/80 transition hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
                      }
                    >
                      <Icon className={active ? 'h-4 w-4 text-sidebar-primary' : 'h-4 w-4 text-sidebar-muted'} />
                      <span className={waitingCounts[item.to] ? 'min-w-0 leading-5' : 'truncate'}>{getNavigationLabel(item, t)}</span>
                      {waitingCounts[item.to] ? (
                        <span className="ml-auto rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{waitingCounts[item.to]}</span>
                      ) : null}
                    </Link>
                  )
                })}
              </div>
            ) : null}
          </div>
        )
      })}
    </nav>
  )
}

function SidebarContent({
  onNavigate,
  footer,
}: {
  onNavigate?: () => void
  footer?: ReactNode
}) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <Package2 className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-sidebar-accent-foreground">NearCart</p>
          <p className="text-[0.7rem] text-sidebar-muted">Inventory Console</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        <SidebarNav onNavigate={onNavigate} />
      </div>

      {footer ? <div className="border-t border-sidebar-border px-3 py-3">{footer}</div> : null}
    </div>
  )
}

export function ProtectedRoute() {
  const { t } = useTranslation('common')
  const { isAuthenticated, activeOrganizationId, memberships, role } = useAuth()
  const pathname = useLocation().pathname
  const setActiveOrganizationId = useAuthStore((state) => state.setActiveOrganizationId)
  const organizationsQuery = useMyOrganizationsQuery()
  const membershipFallbackOrganizationId = useMemo(
    () => memberships.find((membership) => membership.isDefault)?.organizationId ?? memberships[0]?.organizationId ?? null,
    [memberships],
  )
  const superAdminFallbackOrganizationId = useMemo(
    () => organizationsQuery.data?.find((organization) => organization.isDefault)?.id ?? organizationsQuery.data?.[0]?.id ?? null,
    [organizationsQuery.data],
  )
  const fallbackOrganizationId = role === 'SUPER_ADMIN' ? superAdminFallbackOrganizationId : membershipFallbackOrganizationId

  useEffect(() => {
    if (!activeOrganizationId && fallbackOrganizationId) {
      setActiveOrganizationId(fallbackOrganizationId)
    }
  }, [activeOrganizationId, fallbackOrganizationId, setActiveOrganizationId])

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (role === 'SUPER_ADMIN' && !activeOrganizationId && organizationsQuery.isLoading) {
    return <LoadingState label={t('loadingOrganizationContext')} variant="compact" />
  }

  if (!activeOrganizationId && fallbackOrganizationId) {
    return <LoadingState label={t('loadingOrganizationContext')} variant="compact" />
  }

  if (!activeOrganizationId && routeRequiresOrganization(pathname)) {
    return <Navigate to="/organizations" replace />
  }

  return <Outlet />
}

export function AppShell() {
  const { t } = useTranslation()
  const pathname = useLocation().pathname
  const navigation = useNavigation()
  const { user, memberships, activeOrganizationId, role } = useAuth()
  const organizationsQuery = useMyOrganizationsQuery()
  const pageVisibilityQuery = usePageVisibilityQuery()
  const enabledPages = pageVisibilityQuery.data?.enabledPages
  const setActiveOrganizationId = useAuthStore((state) => state.setActiveOrganizationId)
  const clearSession = useAuthStore((state) => state.clearSession)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const organizationOptions = useMemo(
    () =>
      (role === 'SUPER_ADMIN'
        ? organizationsQuery.data?.map((organization) => ({
            value: organization.id,
            label: getOrganizationOptionLabel(organization),
          })) ?? []
        : memberships.map((membership) => ({
            value: membership.organizationId,
            label: getOrganizationOptionLabel(membership.organization),
          }))),
    [memberships, organizationsQuery.data, role],
  )

  const activeMembership = useMemo(
    () => memberships.find((membership) => membership.organizationId === activeOrganizationId),
    [activeOrganizationId, memberships],
  )
  const shownRole = user?.platformRole ?? activeMembership?.role
  const activeRouteMeta = useMemo(() => resolveRouteMeta(pathname), [pathname])
  const breadcrumbs = useMemo(() => buildBreadcrumbs(pathname, t), [pathname, t])
  const activePageTitle = useMemo(() => {
    if (activeRouteMeta) {
      return activeRouteMeta.titleKey
        ? t(activeRouteMeta.titleKey, { ns: activeRouteMeta.titleNs, defaultValue: activeRouteMeta.titleDefault })
        : activeRouteMeta.titleDefault
    }

    return resolveBreadcrumbLabel(pathname, t)
  }, [activeRouteMeta, pathname, t])
  const mobilePrimaryNavigation = useMemo(
    () =>
      [
        { to: '/dashboard', icon: LayoutDashboard, label: t('dashboard', { ns: 'common' }) },
        { to: '/products', icon: Boxes, label: t('products', { ns: 'common' }) },
        { to: '/inventory/balances', icon: Warehouse, label: t('inventory', { ns: 'common' }) },
        { to: '/sales-orders', icon: ShoppingCart, label: t('ordersShort', { ns: 'navigation' }) },
      ].filter((item) => {
        const navigationItem = navigationSections.flatMap((section) => section.items).find((entry) => entry.to === item.to)
        return navigationItem
          ? canAccessNavigationItem(navigationItem, role) && isNavigationItemVisible(navigationItem, enabledPages)
          : true
      }),
    [enabledPages, role, t],
  )
  const isNavigating = navigation.state !== 'idle'

  useEffect(() => {
    const title = activeRouteMeta
      ? activeRouteMeta.titleKey
        ? t(activeRouteMeta.titleKey, { ns: activeRouteMeta.titleNs, defaultValue: activeRouteMeta.titleDefault })
        : activeRouteMeta.titleDefault
      : 'NearCart Inventory'
    const description = activeRouteMeta
      ? activeRouteMeta.descriptionKey
        ? t(activeRouteMeta.descriptionKey, {
            ns: activeRouteMeta.descriptionNs,
            defaultValue: activeRouteMeta.descriptionDefault,
          })
        : activeRouteMeta.descriptionDefault
      : 'NearCart Inventory Console'

    document.title = `${title} | NearCart`

    let descriptionMeta = document.querySelector('meta[name="description"]')
    if (!descriptionMeta) {
      descriptionMeta = document.createElement('meta')
      descriptionMeta.setAttribute('name', 'description')
      document.head.appendChild(descriptionMeta)
    }

    descriptionMeta.setAttribute('content', description)
  }, [activeRouteMeta, t])

  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen">
        <aside className="hidden h-screen w-[228px] shrink-0 lg:sticky lg:top-0 lg:block">
          <SidebarContent />
        </aside>

        <div className="min-w-0 flex-1">
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetContent side="left" className="w-[300px] max-w-[86vw] border-r border-sidebar-border bg-sidebar p-0">
              <SidebarContent
                onNavigate={() => setMobileNavOpen(false)}
                footer={(
                  <div className="space-y-3">
                    <LanguageSwitcher className="w-full" triggerClassName="w-full" />
                    <Button asChild className="w-full justify-start" variant="outline">
                      <Link to="/settings" onClick={() => setMobileNavOpen(false)}>
                        <Settings className="h-4 w-4" />
                        {t('settings', { ns: 'navigation' })}
                      </Link>
                    </Button>
                    <Button className="w-full justify-start" variant="ghost" onClick={() => clearSession()}>
                      <ShieldCheck className="h-4 w-4" />
                      {t('logout', { ns: 'navigation' })}
                    </Button>
                  </div>
                )}
              />
            </SheetContent>

            <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
              <div
                aria-hidden="true"
                className={`absolute inset-x-0 top-0 h-1 overflow-hidden transition-opacity ${isNavigating ? 'opacity-100' : 'opacity-0'}`}
              >
                <div className="h-full w-full origin-left animate-pulse bg-[linear-gradient(90deg,#fc8019_0%,#ffa851_45%,#ffe0bd_100%)]" />
              </div>
              <div className="hidden min-h-16 items-center justify-between gap-4 px-5 lg:flex xl:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  {organizationOptions.length ? (
                    <OptionSelect
                      value={activeOrganizationId ?? ''}
                      onValueChange={(value) => setActiveOrganizationId(value || null)}
                      options={organizationOptions}
                      placeholder={t('selectOrganization', { ns: 'common' })}
                      className="min-w-[240px]"
                    />
                  ) : (
                    <Button asChild variant="outline">
                      <Link to="/organizations">
                        <Building2 className="h-4 w-4" />
                        {t('setUpOrganization', { ns: 'common' })}
                      </Link>
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <LanguageSwitcher />

                  <NotificationBell />

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="min-w-[176px] justify-between rounded-full px-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <ShieldCheck className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 text-left">
                            <span className="block truncate text-sm font-semibold text-slate-900">{user?.fullName ?? t('account', { ns: 'common' })}</span>
                            <span className="block truncate text-xs font-medium text-slate-500">
                              {shownRole ? getUserRoleLabel(t, shownRole) : t('platformUser', { ns: 'common' })}
                            </span>
                          </span>
                        </span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link to="/settings">{t('settings', { ns: 'navigation' })}</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => clearSession()}>{t('logout', { ns: 'navigation' })}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div className="space-y-3 px-4 py-3 lg:hidden">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-primary">{activeMembership?.organization.name ?? 'NearCart'}</p>
                    <p className="truncate text-lg font-semibold text-slate-900">{activePageTitle}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <NotificationBell />

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button aria-label={t('account', { ns: 'common' })} className="shrink-0 rounded-full" size="icon" variant="outline">
                          <ShieldCheck className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to="/settings">{t('settings', { ns: 'navigation' })}</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => clearSession()}>{t('logout', { ns: 'navigation' })}</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                {/* Nothing to choose with one shop: its name is in the line above the title. */}
                {organizationOptions.length === 1 ? null : organizationOptions.length ? (
                  <OptionSelect
                    value={activeOrganizationId ?? ''}
                    onValueChange={(value) => setActiveOrganizationId(value || null)}
                    options={organizationOptions}
                    placeholder={t('selectOrganization', { ns: 'common' })}
                    className="w-full"
                  />
                ) : (
                  <Button asChild className="w-full justify-center" variant="outline">
                    <Link to="/organizations">
                      <Building2 className="h-4 w-4" />
                      {t('setUpOrganization', { ns: 'common' })}
                    </Link>
                  </Button>
                )}
              </div>
            </header>
          </Sheet>

          <main className="overflow-x-clip px-4 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-5 lg:px-6 lg:pb-6">
            <div className="space-y-4">
              <BreadcrumbTrail className="hidden sm:block" items={breadcrumbs} />

              <Outlet />
              {/* New pages open at the top; back returns to where you were. */}
              <ScrollRestoration />
              <GoodsPrompt />
            </div>
          </main>

          <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/80 bg-white/95 px-2 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-14px_30px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden">
            <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
              {mobilePrimaryNavigation.map((item) => {
                const active = isRouteActive(pathname, item.to)
                const Icon = item.icon

                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={
                      active
                        ? 'flex flex-col items-center gap-1 rounded-2xl bg-primary/10 px-2 py-2 text-primary'
                        : 'flex flex-col items-center gap-1 rounded-2xl px-2 py-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900'
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span className="text-[0.68rem] font-semibold">{item.label}</span>
                  </Link>
                )
              })}

              <button
                type="button"
                className="flex flex-col items-center gap-1 rounded-2xl px-2 py-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu className="h-4 w-4" />
                <span className="text-[0.68rem] font-semibold">Menu</span>
              </button>
            </div>
          </nav>
        </div>
      </div>
    </div>
  )
}
