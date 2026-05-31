import React from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi } from 'vitest'
import FilesPage from '@/app/projects/[projectId]/files/page'

vi.mock('@/lib/api', () => ({
  getFiles: vi.fn().mockResolvedValue([]),
  uploadFile: vi.fn().mockResolvedValue({}),
  triggerPdfProcessing: vi.fn().mockResolvedValue({}),
  triggerDocxProcessing: vi.fn().mockResolvedValue({}),
}))

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>
  )
}

describe('FilesPage smoke test', () => {
  test('mounts without crashing', () => {
    const { container } = renderWithQuery(
      <FilesPage params={{ projectId: 'test-project-id' }} />
    )
    expect(container).toBeTruthy()
  })

  test('renders file input element', () => {
    const { container } = renderWithQuery(
      <FilesPage params={{ projectId: 'test-project-id' }} />
    )
    const input = container.querySelector('input[type="file"]')
    expect(input).toBeInTheDocument()
  })
})
