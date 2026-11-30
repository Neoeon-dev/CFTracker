import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { ForgotForm } from '../../../components/auth/forms'

export const metadata: Metadata = { title: 'Reset password' }

export default function Page() {
  return (
    <AuthLayout>
      <Suspense>
        <ForgotForm />
      </Suspense>
    </AuthLayout>
  )
}
