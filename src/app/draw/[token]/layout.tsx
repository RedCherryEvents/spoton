import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'SPOT ON — Winners',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default function DrawLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-background">{children}</div>
}
