import { useState } from 'react'
import { toast } from 'react-hot-toast'

import { SectionCard } from '@/components/common'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label } from '@/components/ui'
import { useAccountDeletionPreview, useDeleteAccountMutation } from '@/features/auth/auth.api'
import { parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'

export function DeleteAccountSection() {
  const [open, setOpen] = useState(false)
  return (
    <SectionCard title="Delete my account" description="Your name, email and password are deleted for good.">
      <Button variant="destructive" onClick={() => setOpen(true)}>
        Delete my account
      </Button>
      {open ? <DeleteAccountDialog onClose={() => setOpen(false)} /> : null}
    </SectionCard>
  )
}

/** Says what goes and what stays, then asks for the password. There is no undo. */
function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('')
  const preview = useAccountDeletionPreview()
  const remove = useDeleteAccountMutation()
  const closes = preview.data?.closes ?? []
  const problem = remove.error ?? preview.error

  return (
    <Dialog open onOpenChange={(open) => (open || remove.isPending ? undefined : onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>
            Your name, email and password are deleted now{closes.length > 0 ? ", with the shop's phone number, photo and customer list" : ''}. You can't undo this.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4 text-sm text-slate-700"
          onSubmit={(event) => {
            event.preventDefault()
            remove.mutate(password, {
              onSuccess: () => {
                toast.success('Your account is deleted')
                useAuthStore.getState().clearSession()
              },
            })
          }}
        >
          {closes.length > 0 ? (
            <>
              <p className="rounded-md bg-rose-50 p-3 font-medium text-rose-800">
                You are the only owner of {closes.join(' and ')}. The shop closes for good: customers no longer see it and your staff can't open it.
              </p>
              <p>Is somebody taking over? Make them an owner first, under Users.</p>
            </>
          ) : null}
          <p>Past orders and payments stay for the customers and drivers.</p>
          <div className="space-y-1.5">
            <Label htmlFor="delete-account-password">Your password</Label>
            <Input
              id="delete-account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                if (remove.isError) remove.reset()
              }}
            />
            {problem ? (
              <p role="alert" className="text-rose-700">
                {parseApiError(problem).message}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={remove.isPending} onClick={onClose}>
              Keep my account
            </Button>
            <Button type="submit" variant="destructive" loading={remove.isPending} disabled={!password || !preview.data}>
              {closes.length > 0 ? 'Delete my account and close the shop' : 'Delete my account'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
