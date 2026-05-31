import '@testing-library/jest-dom'
import { vi } from 'vitest'
import React from 'react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), forward: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/projects/test-id/files',
  useParams: () => ({ projectId: 'test-id' }),
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegment: () => null,
  useSelectedLayoutSegments: () => [],
}))

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) =>
    React.createElement('img', { src, alt }),
}))

vi.mock('next/link', () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) =>
    React.createElement('a', { href, className }, children),
}))

vi.mock('next/dynamic', () => ({
  default: (_fn: unknown, opts: { loading?: () => React.ReactNode } = {}) => {
    if (opts?.loading) {
      return opts.loading
    }
    return () => React.createElement('div', null, 'dynamic-placeholder')
  },
}))
