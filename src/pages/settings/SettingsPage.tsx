import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'

import { DetailGrid, DetailItem, ErrorState, LoadingState, PageHeader, SectionCard } from '@/components/common'
import { ChangeEmailSection } from '@/components/account/ChangeEmailSection'
import { DeleteAccountSection } from '@/components/account/DeleteAccountSection'
import { LanguageSwitcher } from '@/components/language/LanguageSwitcher'
import { CheckboxField, FormField } from '@/components/forms'
import { Badge, Button, Input } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { useHealthQuery, useLocalizationContextQuery } from '@/features/meta/meta.api'
import { useChangePasswordMutation } from '@/features/auth/auth.api'
import { useRenameShopMutation } from '@/features/organizations/organizations.api'
import { usePageVisibilityQuery, useUpdatePageVisibilityMutation } from '@/features/organizations/pageVisibility.api'
import { normalizeBackendLanguage } from '@/lib/locale'
import { formatDateTime, parseApiError } from '@/lib/utils'

const PAGE_VISIBILITY_ADMIN_ROLES = ['SUPER_ADMIN', 'ORG_ADMIN']

const passwordSchema = z
  .object({
    currentPassword: z.string().min(8),
    newPassword: z.string().min(8),
    confirmPassword: z.string().min(8),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

type PasswordFormValues = z.infer<typeof passwordSchema>

/** A name typed wrong at sign-up, or a shop with a new sign. */
function ShopNameSection() {
  const { role, memberships, activeOrganizationId } = useAuth()
  const current = memberships.find((membership) => membership.organizationId === activeOrganizationId)?.organization.name
  const rename = useRenameShopMutation()
  const [typed, setTyped] = useState<string | null>(null)
  const name = (typed ?? current ?? '').trim()

  if (!current || !PAGE_VISIBILITY_ADMIN_ROLES.includes(role ?? '')) {
    return null
  }

  const save = async () => {
    try {
      await rename.mutateAsync(name)
      setTyped(null)
      toast.success('Shop name changed')
    } catch (error) {
      toast.error(parseApiError(error).message)
    }
  }

  return (
    <SectionCard title="Shop name" description="Customers see a new name after NearCart has checked it.">
      <form
        className="flex max-w-md items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Input aria-label="Shop name" maxLength={80} value={typed ?? current} onChange={(event) => setTyped(event.target.value)} />
        <Button type="submit" disabled={name.length < 2 || name === current} loading={rename.isPending} loadingText="Saving">
          Save
        </Button>
      </form>
    </SectionCard>
  )
}

function SidebarPagesSection() {
  const { role } = useAuth()
  const canManage = PAGE_VISIBILITY_ADMIN_ROLES.includes(role ?? '')
  const pageVisibilityQuery = usePageVisibilityQuery()
  const updateMutation = useUpdatePageVisibilityMutation()
  const [pendingKey, setPendingKey] = useState<string | null>(null)

  if (!canManage) {
    return null
  }

  const handleToggle = async (key: string, label: string, checked: boolean) => {
    setPendingKey(key)
    try {
      await updateMutation.mutateAsync({ [key]: checked })
      toast.success(`${label} ${checked ? 'shown in' : 'hidden from'} the sidebar`)
    } catch (error) {
      toast.error(parseApiError(error).message)
    } finally {
      setPendingKey(null)
    }
  }

  return (
    <SectionCard
      title="Sidebar pages"
      description="Choose which modules show up in the sidebar for everyone in this organization. Hiding a module here only declutters navigation — it does not restrict API access to that module."
      className="xl:col-span-2"
    >
      {pageVisibilityQuery.isLoading ? (
        <LoadingState label="Loading sidebar settings..." variant="compact" />
      ) : pageVisibilityQuery.isError ? (
        <ErrorState description="Sidebar settings could not be loaded right now." onRetry={() => void pageVisibilityQuery.refetch()} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {(pageVisibilityQuery.data?.modules ?? []).map((module) =>
            module.required ? (
              <div
                key={module.key}
                className="flex items-start gap-3 rounded-md border border-slate-200 bg-slate-100 px-4 py-3.5 text-left"
              >
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="space-y-1">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    {module.label}
                    <Badge tone="muted">Required</Badge>
                  </span>
                  <span className="block text-xs leading-5 text-slate-500">{module.description}</span>
                </span>
              </div>
            ) : (
              <CheckboxField
                key={module.key}
                label={module.label}
                description={module.description}
                checked={pageVisibilityQuery.data?.enabledPages[module.key] ?? module.defaultEnabled}
                disabled={pendingKey === module.key}
                onCheckedChange={(checked) => void handleToggle(module.key, module.label, checked)}
              />
            ),
          )}
        </div>
      )}
    </SectionCard>
  )
}

export function SettingsPage() {
  const { t } = useTranslation(['settings', 'common'])
  const { user, memberships, activeOrganizationId } = useAuth()
  const localizationQuery = useLocalizationContextQuery()
  const healthQuery = useHealthQuery()
  const changePasswordMutation = useChangePasswordMutation()
  const form = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  })

  const activeMembership = useMemo(
    () => memberships.find((membership) => membership.organizationId === activeOrganizationId),
    [activeOrganizationId, memberships],
  )

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await changePasswordMutation.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      toast.success('Password changed. Every other phone and computer is logged out.')
      form.reset()
    } catch (error) {
      toast.error(parseApiError(error).message)
    }
  })

  return (
    <div className="space-y-6">
      <PageHeader title={t('title')} description={t('description')} />

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title={t('profileBasics')} description={t('profileDescription')}>
          <DetailGrid className="xl:grid-cols-2">
            <DetailItem label={t('name', { ns: 'common' })} value={user?.fullName ?? '—'} />
            <DetailItem label={t('email', { ns: 'common' })} value={user?.email ?? '—'} />
            <DetailItem label={t('platformRole')} value={<Badge>{user?.platformRole ?? activeMembership?.role ?? '—'}</Badge>} />
            <DetailItem label={t('lastLogin')} value={formatDateTime(user?.lastLoginAt)} />
          </DetailGrid>
        </SectionCard>

        <ShopNameSection />

        <SectionCard title={t('preferredLanguage')} description={t('preferredLanguageDescription')}>
          <div className="max-w-xs">
            <LanguageSwitcher />
          </div>
        </SectionCard>

        <ChangeEmailSection />

        <SectionCard title={t('passwordTitle')} description={t('passwordDescription')}>
          <form className="space-y-4" onSubmit={onSubmit}>
            <FormField label={t('currentPassword')} error={form.formState.errors.currentPassword?.message}>
              <Input type="password" placeholder={t('passwordPlaceholder', { ns: 'common' })} {...form.register('currentPassword')} />
            </FormField>
            <FormField label={t('newPassword')} error={form.formState.errors.newPassword?.message}>
              <Input type="password" placeholder={t('passwordPlaceholder', { ns: 'common' })} {...form.register('newPassword')} />
            </FormField>
            <FormField label={t('confirmNewPassword')} error={form.formState.errors.confirmPassword?.message}>
              <Input type="password" placeholder={t('passwordPlaceholder', { ns: 'common' })} {...form.register('confirmPassword')} />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" loading={changePasswordMutation.isPending} loadingText={t('updatingPassword')}>
                {t('updatePassword')}
              </Button>
            </div>
          </form>
        </SectionCard>

        {/* Setup diagnostics: no use to a shop. */}
        {user?.platformRole === 'SUPER_ADMIN' ? (
          <>
            <SectionCard title={t('organizationLanguages')} description={t('organizationLanguagesDescription')}>
              <DetailGrid className="xl:grid-cols-2">
                <DetailItem label={t('activeOrganization')} value={activeMembership?.organization.name ?? '—'} />
                <DetailItem
                  label={t('resolvedLanguage')}
                  value={localizationQuery.data?.resolvedLanguage ? normalizeBackendLanguage(localizationQuery.data.resolvedLanguage) : '—'}
                />
                <DetailItem
                  label={t('organizationDefaultLanguage')}
                  value={localizationQuery.data?.orgDefaultLanguage ? normalizeBackendLanguage(localizationQuery.data.orgDefaultLanguage) : '—'}
                />
                <DetailItem
                  label={t('requestedLanguage')}
                  value={localizationQuery.data?.requestedLanguage ? normalizeBackendLanguage(localizationQuery.data.requestedLanguage) : '—'}
                />
              </DetailGrid>
            </SectionCard>

            <SectionCard title={t('backendInfo')} description={t('backendInfoDescription')}>
              <DetailGrid className="xl:grid-cols-2">
                <DetailItem label={t('apiBaseUrl')} value={import.meta.env.VITE_API_BASE_URL || '—'} className="xl:col-span-2" />
                <DetailItem label={t('healthStatus')} value={healthQuery.data?.status ?? 'Unavailable'} />
                <DetailItem label={t('healthTimestamp')} value={formatDateTime(healthQuery.data?.timestamp)} />
              </DetailGrid>
            </SectionCard>
          </>
        ) : null}

        <SidebarPagesSection />
        <DeleteAccountSection />
      </div>
    </div>
  )
}
