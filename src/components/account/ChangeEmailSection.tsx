import { useState } from 'react'
import { toast } from 'react-hot-toast'

import { SectionCard } from '@/components/common'
import { FormField } from '@/components/forms'
import { Button, Input } from '@/components/ui'
import { useFinishEmailChangeMutation, useStartEmailChangeMutation } from '@/features/auth/auth.api'
import { parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'

/** The new address counts only after the code we send there, so a typing mistake locks nobody out. */
export function ChangeEmailSection() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const start = useStartEmailChangeMutation()
  const finish = useFinishEmailChangeMutation()
  const sentTo = start.data?.sentTo

  const startOver = () => {
    start.reset()
    finish.reset()
    setCode('')
  }

  return (
    <SectionCard title="Change email" description="You log in with it. We send a code to the new address first.">
      {sentTo ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            finish.mutate(
              { email: sentTo, code },
              {
                onSuccess: (saved) => {
                  const { user, updateUser } = useAuthStore.getState()
                  if (user) updateUser({ ...user, email: saved.email })
                  toast.success('Your email is changed. Log in with the new one from now on.')
                  startOver()
                  setEmail('')
                  setPassword('')
                },
              },
            )
          }}
        >
          <p className="text-sm text-slate-700">We sent 6 numbers to {sentTo}. Look in the spam folder too.</p>
          <FormField label="Code" error={finish.isError ? parseApiError(finish.error).message : undefined}>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                if (finish.isError) finish.reset()
              }}
            />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={code.length !== 6} loading={finish.isPending} loadingText="Checking">
              Use this email
            </Button>
            <Button variant="ghost" disabled={finish.isPending} onClick={startOver}>
              Wrong address? Type it again
            </Button>
          </div>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            start.mutate({ email: email.trim(), password })
          }}
        >
          <FormField label="New email">
            <Input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </FormField>
          <FormField label="Your password" error={start.isError ? parseApiError(start.error).message : undefined}>
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                if (start.isError) start.reset()
              }}
            />
          </FormField>
          <Button type="submit" disabled={!/^\S+@\S+\.\S+$/.test(email.trim()) || !password} loading={start.isPending} loadingText="Sending">
            Send me a code
          </Button>
        </form>
      )}
    </SectionCard>
  )
}
