import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { BreadcrumbTrail } from '@/components/common'
import { FormField } from '@/components/forms'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@/components/ui'
import { useForgotPasswordMutation, useLoginMutation, useResetPasswordWithCodeMutation } from '@/features/auth/auth.api'
import { parseApiError } from '@/lib/utils'

/** The server sends a new code at most once a minute. */
const RESEND_SECONDS = 60

/** "Forgot password?": an emailed code, a new password, and straight in. */
export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState(((useLocation().state as { email?: string } | null)?.email ?? '').trim())
  /** Where the code went; null until one has been asked for. */
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [wait, setWait] = useState(0)

  const sendMutation = useForgotPasswordMutation()
  const resetMutation = useResetPasswordWithCodeMutation()
  const loginMutation = useLoginMutation()

  useEffect(() => {
    if (wait === 0) return
    const timer = window.setTimeout(() => setWait(wait - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [wait])

  const send = () => {
    const address = email.trim()
    sendMutation.mutate(address, {
      onSuccess: () => {
        setSentTo(address)
        setWait(RESEND_SECONDS)
        resetMutation.reset()
      },
    })
  }

  const save = () => {
    if (!sentTo) return
    const login = () => loginMutation.mutate({ email: sentTo, password }, { onSuccess: () => navigate('/dashboard', { replace: true }) })
    // The code works once: if only the login after it failed, don't send it again.
    if (resetMutation.isSuccess) return login()
    resetMutation.mutate({ email: sentTo, code, password }, { onSuccess: login })
  }

  const message =
    sentTo && resetMutation.isError
      ? parseApiError(resetMutation.error).message
      : sentTo && loginMutation.isError
        ? `Your password is changed, but we couldn't sign you in. ${parseApiError(loginMutation.error).message}`
        : sendMutation.isError
          ? parseApiError(sendMutation.error).message
          : null

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
        <BreadcrumbTrail items={[{ label: 'Sign in', to: '/login' }, { label: 'Forgot password' }]} />

        <Card className="w-full rounded-[2rem]">
          <CardHeader className="p-7 sm:p-8">
            <CardTitle>{sentTo ? 'Choose a new password' : 'Forgot password?'}</CardTitle>
            <CardDescription>
              {sentTo
                ? `If ${sentTo} has an account, we sent it a 6-digit code. Check spam too.`
                : "Enter your email and we'll send you a code to choose a new password."}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-7 pt-0 sm:p-8 sm:pt-0">
            <form
              className="space-y-5"
              onSubmit={(event) => {
                event.preventDefault()
                if (sentTo) save()
                else send()
              }}
            >
              {sentTo ? (
                <>
                  <FormField label="Code from the email">
                    <Input
                      autoComplete="one-time-code"
                      disabled={resetMutation.isSuccess}
                      inputMode="numeric"
                      maxLength={6}
                      onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      value={code}
                    />
                  </FormField>
                  <FormField label="New password">
                    <Input
                      autoComplete="new-password"
                      disabled={resetMutation.isSuccess}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 8 characters"
                      type="password"
                      value={password}
                    />
                  </FormField>
                </>
              ) : (
                <FormField label="Email">
                  <Input
                    autoComplete="email"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="owner@yourshop.com"
                    required
                    type="email"
                    value={email}
                  />
                </FormField>
              )}

              {message ? (
                <p className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">
                  {message}
                </p>
              ) : null}

              <Button
                className="w-full"
                disabled={sentTo ? code.length !== 6 || password.length < 8 : !email.trim()}
                loading={sendMutation.isPending || resetMutation.isPending || loginMutation.isPending}
                type="submit"
              >
                {sentTo ? 'Save and sign in' : 'Send code'}
              </Button>
              {sentTo && !resetMutation.isSuccess ? (
                <Button className="w-full" disabled={wait > 0 || sendMutation.isPending} onClick={send} type="button" variant="outline">
                  {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}
                </Button>
              ) : null}
              <p className="text-center text-sm text-slate-500">
                <Link className="font-semibold text-primary" to="/login">
                  Back to sign in
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
