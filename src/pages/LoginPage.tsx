import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'

// UI-only scaffolding: real JWT authentication wiring happens in a later task.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type SubmitStatus =
  | { type: 'error'; message: string }
  | { type: 'success'; message: string }
  | null

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string | undefined>()
  const [passwordError, setPasswordError] = useState<string | undefined>()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>(null)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  function validate(trimmedEmail: string, rawPassword: string): boolean {
    let isValid = true

    if (!trimmedEmail) {
      setEmailError('Email is required.')
      isValid = false
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError('Please enter a valid email address.')
      isValid = false
    } else {
      setEmailError(undefined)
    }

    if (!rawPassword.trim()) {
      setPasswordError('Password is required.')
      isValid = false
    } else {
      setPasswordError(undefined)
    }

    return isValid
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return

    setSubmitStatus(null)
    const trimmedEmail = email.trim()

    if (!validate(trimmedEmail, password)) {
      return
    }

    setIsSubmitting(true)
    timerRef.current = window.setTimeout(() => {
      setIsSubmitting(false)
      if (trimmedEmail === 'fail@test.com') {
        setSubmitStatus({
          type: 'error',
          message: 'Invalid email or password.',
        })
      } else {
        setSubmitStatus({
          type: 'success',
          message: 'Login successful (UI test only - no real auth yet).',
        })
      }
    }, 800)
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-slate-900">
      <div className="w-full max-w-md">
        <Card>
          <div className="mb-6 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              UDAAN
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Sign in to your campus account
            </p>
          </div>

          {submitStatus && (
            <div
              role={submitStatus.type === 'error' ? 'alert' : 'status'}
              className={`mb-4 rounded-md border px-3 py-2 text-sm ${
                submitStatus.type === 'error'
                  ? 'border-red-600/20 bg-red-50 text-red-800'
                  : 'border-emerald-600/20 bg-emerald-50 text-emerald-800'
              }`}
            >
              {submitStatus.message}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@campus.edu"
              value={email}
              error={emailError}
              disabled={isSubmitting}
              onChange={(e) => {
                setEmail(e.target.value)
                if (emailError) setEmailError(undefined)
              }}
            />

            <Input
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              error={passwordError}
              disabled={isSubmitting}
              onChange={(e) => {
                setPassword(e.target.value)
                if (passwordError) setPasswordError(undefined)
              }}
            />

            <Button
              type="submit"
              variant="primary"
              loading={isSubmitting}
              className="w-full"
            >
              Sign in
            </Button>
          </form>
        </Card>
      </div>
    </main>
  )
}
