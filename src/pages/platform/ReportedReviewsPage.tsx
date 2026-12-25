import { toast } from 'react-hot-toast'

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common'
import { Stars } from '@/components/common/Stars'
import { Button, Card } from '@/components/ui'
import { useDecideReportedReviewMutation, useReportedReviewsQuery, type ReportedReview, type ReportedReviewDecision } from '@/features/reviews/reported-reviews.api'
import { formatDateTime, parseApiError } from '@/lib/utils'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'
import { useAuthStore } from '@/store/auth.store'

const DONE: Record<ReportedReviewDecision, string> = { KEEP: 'The review stays', REMOVE_WORDS: 'The words are gone', REMOVE_ANSWER: "The shop's answer is gone" }

/** NearCart admins only. The stars always stay: they come from a real order. */
export function ReportedReviewsPage() {
  const role = useAuthStore((state) => state.role)
  const reported = useReportedReviewsQuery()
  if (role !== 'SUPER_ADMIN') return <AccessDeniedPage />
  return (
    <div className="space-y-4">
      <PageHeader title="Reported reviews" description="You can take away words. The stars stay." />
      {reported.isPending ? (
        <LoadingState label="Loading reported reviews..." variant="list" />
      ) : reported.isError ? (
        <ErrorState description={parseApiError(reported.error).message} onRetry={() => void reported.refetch()} />
      ) : reported.data.items.length === 0 ? (
        <EmptyState title="Nothing to decide" description="Reviews that customers or shops report show up here." />
      ) : (
        reported.data.items.map((review) => <ReportCard key={review.id} review={review} />)
      )}
    </div>
  )
}

function ReportCard({ review }: { review: ReportedReview }) {
  const decide = useDecideReportedReviewMutation()
  const button = (decision: ReportedReviewDecision, label: string, variant: 'destructive' | 'outline') => (
    <Button
      size="sm"
      variant={variant}
      loading={decide.isPending && decide.variables.decision === decision}
      disabled={decide.isPending}
      onClick={() =>
        decide.mutate(
          { id: review.id, decision },
          { onSuccess: () => toast.success(DONE[decision]), onError: (error) => toast.error(parseApiError(error).message) },
        )
      }
    >
      {label}
    </Button>
  )

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-slate-900">{review.shopName}</h2>
        <Stars rating={review.rating} />
      </div>
      <p className="text-xs text-slate-500">
        {review.reviewerName} · #{review.orderNumber} · {formatDateTime(review.createdAt)}
      </p>
      {review.comment ? <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{review.comment}</p> : null}
      {review.reply ? (
        <div className="border-l-4 border-primary pl-3">
          <p className="text-xs text-slate-500">The shop's answer</p>
          <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{review.reply}</p>
        </div>
      ) : null}
      <ul className="text-sm font-medium text-rose-700">
        {review.reports.map((report, index) => (
          <li key={index}>
            {report.from === 'SHOP' ? 'The shop' : 'A customer'}: {report.reason}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">First reported {formatDateTime(review.reportedAt)}</p>
      <div className="flex flex-wrap gap-2">
        {review.comment ? button('REMOVE_WORDS', 'Remove the words', 'destructive') : null}
        {review.reply ? button('REMOVE_ANSWER', "Remove the shop's answer", 'destructive') : null}
        {button('KEEP', 'Leave it as it is', 'outline')}
      </div>
    </Card>
  )
}
