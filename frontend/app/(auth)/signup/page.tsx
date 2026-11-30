import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { SignupForm } from '../../../components/auth/forms'

export const metadata: Metadata = { title: 'Create account' }

export default function Page() {
  return (
    <AuthLayout>
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthLayout>
  )
}
