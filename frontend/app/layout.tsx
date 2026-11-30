import type { Metadata, Viewport } from 'next'
import { Inter, JetBrains_Mono } from 'next/font/google'
import type { ReactNode } from 'react'
import { AuthProvider } from '../components/auth/AuthProvider'
import { ToastProvider } from '../components/ui'
import { themeBootScript } from '../lib/theme'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-face', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'CF//QUEST', template: '%s · CF//QUEST' },
  description: 'Your competitive programming command center: daily missions, adaptive practice and real progress on Codeforces.',
}

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#0d0e11' }, { media: '(prefers-color-scheme: light)', color: '#f6f6f7' }],
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" className={`${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
