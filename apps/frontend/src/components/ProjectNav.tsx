'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const tabs = [
  { label: 'Dashboard', href: 'dashboard' },
  { label: 'Files', href: 'files' },
  { label: 'Pages', href: 'pages' },
  { label: 'Sections', href: 'sections' },
  { label: 'Jobs', href: 'jobs' },
  { label: 'OCR', href: 'ocr' },
  { label: 'Crop', href: 'crop' },
  { label: 'Align', href: 'align' },
  { label: 'Validate', href: 'validate' },
  { label: 'Dataset', href: 'dataset' },
  { label: 'Guidelines', href: 'guidelines' },
  { label: 'Predictions', href: 'predictions' },
  { label: 'Evaluate', href: 'evaluate' },
]

export default function ProjectNav({ projectId }: { projectId: string }) {
  const pathname = usePathname()

  return (
    <nav className="flex gap-1 border-b border-gray-200 mb-6">
      {tabs.map(({ label, href }) => {
        const fullHref = `/projects/${projectId}/${href}`
        const active = pathname === fullHref
        return (
          <Link
            key={href}
            href={fullHref}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              active
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300'
            }`}
          >
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
