import { useState } from 'react'
import { Trash2 } from 'lucide-react'

import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label } from '@/components/ui'

import type { ShopHoliday, ShopScheduleChanges, ShopStatusItem } from './shop-status.api'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Shop days are India dates, whatever time zone this computer is in. */
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
const dayText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const holidayText = ({ from, to, reason }: ShopHoliday) =>
  `${from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`}${reason ? ` · ${reason}` : ''}`

/** What a shop plans once: the daily break, the weekly day off and holidays. Mounted while open. */
export function ShopCalendarDialog({
  item,
  label,
  saving,
  onSave,
  onClose,
}: {
  item?: ShopStatusItem
  label: string
  saving: boolean
  onSave: (changes: ShopScheduleChanges) => void
  onClose: () => void
}) {
  const [hasBreak, setHasBreak] = useState(Boolean(item?.breakStart && item.breakEnd))
  const [breakFrom, setBreakFrom] = useState(item?.breakStart ?? '13:00')
  const [breakTo, setBreakTo] = useState(item?.breakEnd ?? '16:00')
  const [offDays, setOffDays] = useState<number[]>(item?.weeklyOffDays ?? [])
  const [holidays, setHolidays] = useState<ShopHoliday[]>(item?.holidays ?? [])
  const [draft, setDraft] = useState<ShopHoliday>({ from: '', to: '', reason: '' })

  const breakInvalid = hasBreak && (!breakFrom || !breakTo || breakFrom === breakTo)
  const draftReady = draft.from !== '' && draft.from >= today() && (draft.to || draft.from) >= draft.from
  const withDraft = () =>
    draftReady
      ? [...holidays, { from: draft.from, to: draft.to || draft.from, ...(draft.reason?.trim() ? { reason: draft.reason.trim() } : {}) }]
      : holidays

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Break and days off: {label}</DialogTitle>
          <DialogDescription>Set this once. Customers see when the shop is back, and we won't ask you to open on a day off.</DialogDescription>
        </DialogHeader>

        <fieldset className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
            <input type="checkbox" className="h-4 w-4" checked={hasBreak} onChange={(event) => setHasBreak(event.target.checked)} />
            Break every day
          </label>
          {hasBreak ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="shop-break-from">Break starts</Label>
                <Input id="shop-break-from" type="time" step={1800} value={breakFrom} onChange={(event) => setBreakFrom(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shop-break-to">Open again</Label>
                <Input id="shop-break-to" type="time" step={1800} value={breakTo} onChange={(event) => setBreakTo(event.target.value)} />
              </div>
            </div>
          ) : null}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-slate-900">Closed every week on</legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
            {DAYS.map((name, day) => (
              <label key={name} className="flex items-center gap-1.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={offDays.includes(day)}
                  disabled={!offDays.includes(day) && offDays.length >= 6}
                  onChange={(event) => setOffDays(event.target.checked ? [...offDays, day].sort() : offDays.filter((other) => other !== day))}
                />
                {name}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-900">Holidays</legend>
          {holidays.map((holiday, index) => (
            <div key={`${holiday.from}-${index}`} className="flex items-center justify-between gap-2 text-sm text-slate-700">
              {holidayText(holiday)}
              <Button size="sm" variant="ghost" aria-label={`Remove ${holidayText(holiday)}`} onClick={() => setHolidays(holidays.filter((_, other) => other !== index))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="shop-holiday-from">First day</Label>
              <Input id="shop-holiday-from" type="date" min={today()} value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shop-holiday-to">Last day</Label>
              <Input id="shop-holiday-to" type="date" min={draft.from || today()} value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
            </div>
          </div>
          <div className="flex gap-2">
            <Input aria-label="Reason (optional)" placeholder="Reason (optional), e.g. Uttarayan" maxLength={60} value={draft.reason} onChange={(event) => setDraft({ ...draft, reason: event.target.value })} />
            <Button
              variant="outline"
              disabled={!draftReady || holidays.length >= 20}
              onClick={() => {
                setHolidays(withDraft())
                setDraft({ from: '', to: '', reason: '' })
              }}
            >
              Add
            </Button>
          </div>
        </fieldset>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={breakInvalid}
            loading={saving}
            loadingText="Saving..."
            onClick={() => onSave({ breakTime: hasBreak ? { from: breakFrom, to: breakTo } : null, weeklyOffDays: offDays, holidays: withDraft() })}
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
