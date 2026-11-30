import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { LoginForm } from '../../../components/auth/forms'

export const metadata: Metadata = { title: 'Sign in' }

export default function Page() {
  return (
    <AuthLayout>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthLayout>
  )
}
