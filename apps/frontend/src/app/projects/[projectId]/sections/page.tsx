'use client'

import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getDocxSections, updateDocxSection } from '@/lib/api'
import { EXCLUSION_REASONS } from '@/lib/constants'
import type { DocxSection } from '@/lib/types'

export default function SectionsPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params
  const queryClient = useQueryClient()

  const [excludingId, setExcludingId] = useState<string | null>(null)
  const [pendingReason, setPendingReason] = useState<string>('blank')

  const { data, isLoading, isError } = useQuery({
    queryKey: ['docx-sections', projectId],
    queryFn: () => getDocxSections(projectId),
  })

  const mutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<DocxSection> }) =>
      updateDocxSection(id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['docx-sections', projectId] })
      setExcludingId(null)
    },
  })

  function handleExclude(sectionId: string) {
    mutation.mutate({ id: sectionId, patch: { is_excluded: true, exclusion_reason: pendingReason } })
  }

  function handleReinclude(sectionId: string) {
    mutation.mutate({ id: sectionId, patch: { is_excluded: false, exclusion_reason: '' } })
  }

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4">DOCX Sections</h2>

      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 bg-white rounded border animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          Failed to load sections.
        </div>
      )}

      {data && data.results.length === 0 && (
        <p className="text-gray-500 text-sm">
          No sections yet. Upload and process a DOCX file first.
        </p>
      )}

      {data && data.results.length > 0 && (
        <div className="space-y-3">
          {data.results.map((section) => {
            const isExcluding = excludingId === section.id
            const isPending = mutation.isPending && mutation.variables?.id === section.id

            return (
              <div
                key={section.id}
                className={`p-4 bg-white rounded-lg border ${
                  section.is_excluded ? 'opacity-50 border-dashed border-red-300' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-gray-400 font-mono">#{section.order_index}</span>
                      {section.heading && (
                        <h3 className="font-medium text-gray-900 truncate">{section.heading}</h3>
                      )}
                      {section.is_excluded && (
                        <span className="px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-xs">
                          excluded
                          {section.exclusion_reason ? ` · ${section.exclusion_reason}` : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-600 line-clamp-3 font-mono whitespace-pre-wrap">
                      {section.markdown_text}
                    </p>
                  </div>

                  <div className="shrink-0 text-xs">
                    {section.is_excluded ? (
                      <button
                        onClick={() => handleReinclude(section.id)}
                        disabled={isPending}
                        className="text-blue-600 hover:underline disabled:opacity-50"
                      >
                        {isPending ? 'Saving…' : 'Re-include'}
                      </button>
                    ) : isExcluding ? (
                      <div className="space-y-1 w-36">
                        <select
                          value={pendingReason}
                          onChange={(e) => setPendingReason(e.target.value)}
                          className="w-full text-xs border rounded px-1 py-0.5"
                        >
                          {EXCLUSION_REASONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleExclude(section.id)}
                            disabled={isPending}
                            className="flex-1 bg-red-600 text-white rounded px-1.5 py-0.5 hover:bg-red-700 disabled:opacity-50"
                          >
                            {isPending ? '…' : 'Confirm'}
                          </button>
                          <button
                            onClick={() => setExcludingId(null)}
                            className="flex-1 border rounded px-1.5 py-0.5 hover:bg-gray-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setPendingReason('blank')
                          setExcludingId(section.id)
                        }}
                        className="text-gray-400 hover:text-red-600 transition-colors"
                      >
                        Exclude
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
