import { useNoticesQuery } from '@/features/notices/notices.api'
import { InlineNotice } from '@/components/common'
import { formatDateTime } from '@/lib/utils'

/** Messages from NearCart: heavy rain, a curfew, a pause of all orders. */
export function NoticeBanners() {
  const notices = useNoticesQuery().data?.items ?? []
  return notices.map((notice) => (
    <InlineNotice key={notice.id} tone="warning">
      <strong>{notice.title}.</strong> {notice.message}
      {notice.pausesOrders
        ? ` No new orders ${notice.areaName ? `${notice.areaName} ` : ''}until ${formatDateTime(notice.endsAt)}. Orders you already have go on.`
        : ''}
    </InlineNotice>
  ))
}
