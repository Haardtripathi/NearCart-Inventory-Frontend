import { useState } from 'react'
import { toast } from 'react-hot-toast'

import { useAnswerReviewMutation, useReportReviewMutation, useReviewsQuery, type ReviewReportReason, type ShopReview } from '@/features/reviews/reviews.api'
import { usePermissions } from '@/hooks/usePermissions'
import { EmptyState, ErrorState, LoadingState, PageHeader, PaginationControls } from '@/components/common'
import { Stars } from '@/components/common/Stars'
import { BranchSelector } from '@/components/inventory/selectors'
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Label, Textarea } from '@/components/ui'
import { formatDateTime, parseApiError, failed } from '@/lib/utils'

/** What customers wrote about the shop. The answer is public: everyone reads both. */
export function ReviewsPage() {
  const canAnswer = usePermissions().canManageSalesOrderLifecycle
  const [branchId, setBranchId] = useState('')
  const [toAnswer, setToAnswer] = useState(false)
  const [page, setPage] = useState(1)
  const [answering, setAnswering] = useState<ShopReview | null>(null)
  const [reporting, setReporting] = useState<ShopReview | null>(null)
  const query = useReviewsQuery({ branchId: branchId || undefined, page, toAnswer })
  const meta = query.data?.meta
  const reviews = query.data?.items ?? []
  const severalShops = new Set(reviews.map((review) => review.shopName)).size > 1
  const show = (onlyToAnswer: boolean) => {
    setPage(1)
    setToAnswer(onlyToAnswer)
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title="Customer reviews"
        description={
          meta?.averageRating
            ? `${meta.averageRating.toFixed(1)} of 5 stars, ${meta.reviewCount} review${meta.reviewCount === 1 ? '' : 's'}`
            : 'What customers say about your shop after a delivery.'
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={toAnswer ? 'outline' : 'default'} aria-pressed={!toAnswer} onClick={() => show(false)}>
          All
        </Button>
        <Button variant={toAnswer ? 'default' : 'outline'} aria-pressed={toAnswer} onClick={() => show(true)}>
          To answer{meta?.toAnswer ? ` (${meta.toAnswer})` : ''}
        </Button>
        <div className="w-full sm:ml-auto sm:w-64">
          <BranchSelector
            includeAll
            value={branchId}
            onChange={(value) => {
              setPage(1)
              setBranchId(value)
            }}
          />
        </div>
      </div>
      {query.isPending ? (
        <LoadingState label="Loading reviews..." variant="list" />
      ) : failed(query) ? (
        <ErrorState description={parseApiError(query.error).message} onRetry={() => void query.refetch()} />
      ) : reviews.length === 0 ? (
        toAnswer ? (
          <EmptyState title="All answered" description="Reviews with words that have no answer yet show up here." />
        ) : (
          <EmptyState title="No reviews yet" description="Customers can rate your shop after each delivery." />
        )
      ) : (
        <ul className="space-y-3">
          {reviews.map((review) => (
            <li key={review.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">{review.reviewerName}</p>
                  <Stars rating={review.rating} />
                </div>
                {review.comment ? <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{review.comment}</p> : null}
                <p className="mt-1 text-xs text-slate-500">
                  {formatDateTime(review.createdAt)} · #{review.orderNumber}
                  {severalShops ? ` · ${review.shopName}` : ''}
                </p>
                {review.reply ? (
                  <div className="mt-3 border-l-4 border-primary pl-3">
                    <p className="text-xs text-slate-500">Your answer</p>
                    <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{review.reply}</p>
                  </div>
                ) : null}
                {canAnswer ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setAnswering(review)}>
                      {review.reply ? 'Change answer' : 'Answer'}
                    </Button>
                    {review.comment ? (
                      <Button size="sm" variant="ghost" onClick={() => setReporting(review)}>
                        Report
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {meta && meta.totalPages > 1 ? (
        <PaginationControls
          pagination={{
            page: meta.page,
            limit: reviews.length,
            totalItems: toAnswer ? meta.toAnswer : meta.reviewCount,
            totalPages: meta.totalPages,
          }}
          onPageChange={setPage}
        />
      ) : null}
      {answering ? <AnswerDialog key={answering.id} review={answering} onClose={() => setAnswering(null)} /> : null}
      {reporting ? <ReportDialog key={reporting.id} review={reporting} onClose={() => setReporting(null)} /> : null}
    </div>
  )
}

const REASONS: Array<{ value: ReviewReportReason; label: string }> = [
  { value: 'RUDE', label: "It's rude or hateful" },
  { value: 'PRIVATE', label: "It shows someone's private details" },
  { value: 'NOT_TRUE', label: "It's not true" },
  { value: 'OTHER', label: 'Something else' },
]

function ReportDialog({ review, onClose }: { review: ShopReview; onClose: () => void }) {
  const report = useReportReviewMutation()
  return (
    <Dialog open onOpenChange={(open) => (open || report.isPending ? undefined : onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>What's wrong with this review?</DialogTitle>
          <DialogDescription>NearCart looks at it and can take the words away. The stars stay. A bad but honest review is not removed: answer it instead.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {REASONS.map((reason) => (
            <Button
              key={reason.value}
              variant="outline"
              className="justify-start"
              disabled={report.isPending}
              onClick={() =>
                report.mutate(
                  { id: review.id, reason: reason.value },
                  {
                    onSuccess: () => {
                      toast.success('Reported. NearCart will look at it.')
                      onClose()
                    },
                  },
                )
              }
            >
              {reason.label}
            </Button>
          ))}
          {report.isError ? (
            <p role="alert" className="text-sm text-rose-700">
              {parseApiError(report.error).message}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AnswerDialog({ review, onClose }: { review: ShopReview; onClose: () => void }) {
  const answer = useAnswerReviewMutation()
  const [text, setText] = useState(review.reply ?? '')
  const send = async (value: string) => {
    try {
      await answer.mutateAsync({ id: review.id, text: value })
      toast.success(value ? 'Answer sent' : 'Answer removed')
      onClose()
    } catch {
      // Shown below the text.
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || answer.isPending ? undefined : onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Answer {review.reviewerName}</DialogTitle>
          <DialogDescription>Everyone who opens your shop can read this. A short, friendly answer works best.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="review-answer">Your answer</Label>
            <Textarea
              id="review-answer"
              rows={4}
              maxLength={500}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="e.g. Sorry about that. Please call us and we'll replace it."
            />
            {answer.isError ? (
              <p role="alert" className="text-sm text-rose-700">
                {parseApiError(answer.error).message}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {review.reply ? (
              <Button variant="outline" disabled={answer.isPending} onClick={() => void send('')}>
                Remove answer
              </Button>
            ) : null}
            <Button loading={answer.isPending} loadingText="Sending..." disabled={!text.trim()} onClick={() => void send(text.trim())}>
              Send answer
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
