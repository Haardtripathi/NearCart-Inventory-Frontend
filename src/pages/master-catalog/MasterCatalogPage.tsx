import { usePermissions } from '@/hooks/usePermissions'
import { CatalogShopPage } from './CatalogShopPage'
import { MasterCatalogAdminPage } from './MasterCatalogAdminPage'

/** NearCart's own people maintain the catalog here; shops pick what they sell from it. */
export function MasterCatalogPage() {
  const { canManageMasterPlatform } = usePermissions()

  return canManageMasterPlatform ? <MasterCatalogAdminPage /> : <CatalogShopPage />
}
