import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthLayout } from '../../../components/auth/AuthLayout'
import { ResetForm } from '../../../components/auth/forms'

export const metadata: Metadata = { title: 'New password' }

export default function Page() {
  return (
    <AuthLayout>
      <Suspense>
        <ResetForm />
      </Suspense>
    </AuthLayout>
  )
}
