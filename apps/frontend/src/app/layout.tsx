import type { Metadata } from 'next'
import './globals.css'
import QueryProvider from '@/components/QueryProvider'
import TopNav from '@/components/TopNav'

export const metadata: Metadata = {
  title: 'VLM OCR Lab',
  description: 'VLM OCR Training Data Preparation Tool',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900">
        <QueryProvider>
          <TopNav />
          {children}
        </QueryProvider>
      </body>
    </html>
  )
}
