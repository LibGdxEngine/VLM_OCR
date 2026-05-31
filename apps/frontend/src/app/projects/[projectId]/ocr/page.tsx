'use client'

import { useState, useEffect, useCallback, useMemo, use } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getPdfPages, triggerOcr, getJob, getOcrResults } from '@/lib/api'
import type { PDFPage, OCRResult } from '@/lib/types'

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'

const LANGUAGE_OPTIONS = [
  { value: 'ara+eng', label: 'Arabic + English' },
  { value: 'ara', label: 'Arabic only' },
  { value: 'eng', label: 'English only' },
]

// ── OCR result modal ──────────────────────────────────────────────────────────

function OCRResultModal({
  result,
  pageNumber,
  imgSrc,
  onClose,
}: {
  result: OCRResult
  pageNumber?: number
  imgSrc: string | null
  onClose: () => void
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.text_output)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
    setTimeout(() => setCopyState('idle'), 1500)
  }

  const confidenceColor =
    result.mean_confidence == null
      ? 'bg-gray-100 text-gray-500'
      : result.mean_confidence >= 80
      ? 'bg-green-100 text-green-700'
      : result.mean_confidence >= 50
      ? 'bg-yellow-100 text-yellow-700'
      : 'bg-red-100 text-red-700'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`OCR result for page ${pageNumber ?? ''}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-gray-800">
              {pageNumber != null ? `Page ${pageNumber}` : 'OCR Result'}
            </span>
            {result.mean_confidence != null && (
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${confidenceColor}`}>
                {result.mean_confidence.toFixed(1)}% confidence
              </span>
            )}
            <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
              {result.language}
            </span>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden min-h-0">
          {imgSrc && (
            <div className="w-48 shrink-0 bg-gray-50 border-r border-gray-200 p-3 flex items-start justify-center overflow-y-auto">
              <img src={imgSrc} alt={`Page ${pageNumber}`} className="w-full object-contain rounded" />
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-5">
            <pre className="text-sm text-gray-800 bg-gray-50 rounded-lg p-4 whitespace-pre-wrap font-mono leading-relaxed min-h-full">
              {result.text_output || <span className="text-gray-400 italic">No text extracted.</span>}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-200 bg-gray-50 rounded-b-xl">
          <span className="text-xs text-gray-400">
            Engine: {result.engine} · Status: {result.status}
          </span>
          <button
            onClick={handleCopy}
            className={`text-sm px-4 py-1.5 rounded border transition-colors ${
              copyState === 'failed'
                ? 'border-red-300 text-red-600 bg-red-50'
                : 'border-gray-300 text-gray-600 hover:bg-white'
            }`}
          >
            {copyState === 'copied' ? 'Copied!' : copyState === 'failed' ? 'Copy failed' : 'Copy Text'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Page selector ────────────────────────────────────────────────────────────

function PageSelector({
  pages,
  selected,
  onToggle,
  onSetAll,
  processedMap,
  imgSrcMap,
}: {
  pages: PDFPage[]
  selected: Set<string>
  onToggle: (id: string) => void
  onSetAll: (ids: string[]) => void
  processedMap: Map<string, OCRResult>
  imgSrcMap: Map<string, string | null>
}) {
  const [modalState, setModalState] = useState<{ result: OCRResult; page: PDFPage } | null>(null)

  const allSelected = pages.length > 0 && pages.every((p) => selected.has(p.id))

  const toggleAll = () => {
    onSetAll(allSelected ? [] : pages.map((p) => p.id))
  }

  return (
    <>
      <div>
        <div className="flex items-center gap-3 mb-3">
          <button
            onClick={toggleAll}
            className="text-sm text-indigo-600 hover:text-indigo-800 font-medium"
          >
            {allSelected ? 'Deselect All' : 'Select All'}
          </button>
          <span className="text-sm text-gray-500">{selected.size} selected</span>
          {processedMap.size > 0 && (
            <span className="text-sm text-green-600 font-medium">
              {processedMap.size} processed
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {pages.map((page) => {
            const imgSrc = imgSrcMap.get(page.id) ?? null
            const isSelected = selected.has(page.id)
            const ocrResult = processedMap.get(page.id)
            const isProcessed = !!ocrResult

            const handleImageActivate = () => {
              if (isProcessed) setModalState({ result: ocrResult, page })
              else onToggle(page.id)
            }

            return (
              <div
                key={page.id}
                className={`relative rounded-lg border-2 overflow-hidden transition-all ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-200'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                {/* Selection checkbox */}
                <div
                  role="checkbox"
                  aria-checked={isSelected}
                  tabIndex={0}
                  className="absolute top-1.5 left-1.5 z-10 cursor-pointer"
                  onClick={() => onToggle(page.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onToggle(page.id)}
                >
                  <div
                    className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                      isSelected ? 'bg-indigo-600 border-indigo-600' : 'bg-white border-gray-300'
                    }`}
                  >
                    {isSelected && (
                      <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 12 12">
                        <path d="M10 3L5 8.5 2 5.5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                </div>

                {/* Processed badge */}
                {isProcessed && (
                  <div className="absolute top-1.5 right-1.5 z-10 pointer-events-none">
                    <div className="w-5 h-5 rounded-full bg-green-500 flex items-center justify-center shadow-sm">
                      <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 12 12" stroke="currentColor">
                        <path d="M2 6l3 3 5-5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>
                  </div>
                )}

                {/* Image area */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={
                    isProcessed
                      ? `View OCR result for page ${page.page_number}`
                      : `Select page ${page.page_number}`
                  }
                  className="aspect-[3/4] bg-gray-100 flex items-center justify-center relative cursor-pointer"
                  onClick={handleImageActivate}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && handleImageActivate()}
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={`Page ${page.page_number}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-gray-400 text-xs">No image</span>
                  )}
                  {isProcessed && (
                    <div className="absolute inset-0 bg-black/0 hover:bg-black/10 transition-colors flex items-center justify-center opacity-0 hover:opacity-100">
                      <span className="text-white text-xs font-medium bg-black/50 px-2 py-1 rounded">
                        View OCR
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-1.5 text-xs text-gray-500 bg-white flex items-center justify-between">
                  <span>Page {page.page_number}</span>
                  {isProcessed && ocrResult.mean_confidence != null && (
                    <span className="text-green-600 font-medium">{ocrResult.mean_confidence.toFixed(0)}%</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {modalState && (
        <OCRResultModal
          result={modalState.result}
          pageNumber={modalState.page.page_number}
          imgSrc={imgSrcMap.get(modalState.page.id) ?? null}
          onClose={() => setModalState(null)}
        />
      )}
    </>
  )
}

// ── Job progress ─────────────────────────────────────────────────────────────

function JobProgress({ jobId, onComplete }: { jobId: string; onComplete: () => void }) {
  const { data: job } = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => getJob(jobId),
    refetchInterval: (query) => {
      const s = query.state.data?.status
      return s === 'completed' || s === 'failed' ? false : 2000
    },
  })

  useEffect(() => {
    if (job?.status === 'completed' || job?.status === 'failed') onComplete()
  }, [job?.status, onComplete])

  if (!job) return null

  const pct = job.progress_total > 0
    ? Math.round((job.progress_current / job.progress_total) * 100)
    : 0

  const statusColor =
    job.status === 'completed' ? 'bg-green-100 text-green-700'
    : job.status === 'failed' ? 'bg-red-100 text-red-700'
    : 'bg-blue-100 text-blue-700'

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-medium text-gray-700">OCR in progress…</span>
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusColor}`}>
          {job.status}
        </span>
      </div>
      <div className="w-full bg-gray-100 rounded-full h-2 mb-1">
        <div
          className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-gray-500">{job.progress_current} / {job.progress_total} pages</p>
      {job.error_message && <p className="mt-2 text-xs text-red-600">{job.error_message}</p>}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function OcrPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params)
  const qc = useQueryClient()

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [language, setLanguage] = useState('ara+eng')
  const [activeJobId, setActiveJobId] = useState<string | null>(null)

  const { data: pagesData, isLoading: pagesLoading } = useQuery({
    queryKey: ['pdf-pages', projectId],
    queryFn: () => getPdfPages(projectId),
  })
  const pages = pagesData?.results ?? []

  // Fetch all OCR results (paginated if needed) to power processed badges and click-to-view
  const { data: resultsData } = useQuery({
    queryKey: ['ocr-results', projectId],
    queryFn: () => getOcrResults(projectId, undefined, 1000, 0),
  })

  const hasTruncatedResults =
    resultsData != null && resultsData.count > resultsData.results.length

  // Map pageId → most recent OCR result. API default ordering is assumed newest-first;
  // the first entry per page we encounter is kept.
  const processedMap = useMemo(() => {
    const map = new Map<string, OCRResult>()
    for (const r of resultsData?.results ?? []) {
      if (!map.has(r.pdf_page)) map.set(r.pdf_page, r)
    }
    return map
  }, [resultsData])

  // Precompute image src per page to avoid repeated .find() calls in render
  const imgSrcMap = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const page of pages) {
      const thumb = page.rendered_images.find((r) => r.variant_type === 'original_render')
      map.set(
        page.id,
        thumb ? (thumb.image.startsWith('http') ? thumb.image : `${API_BASE}${thumb.image}`) : null
      )
    }
    return map
  }, [pages])

  const togglePage = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const setAllPages = (ids: string[]) => setSelected(new Set(ids))

  const { mutate: startOcr, isPending } = useMutation({
    mutationFn: () =>
      triggerOcr(projectId, {
        page_ids: selected.size > 0 ? [...selected] : undefined,
        language,
      }),
    onSuccess: (data) => {
      setActiveJobId(data.job_id)
      setSelected(new Set())
    },
  })

  const handleJobComplete = useCallback(() => {
    setActiveJobId(null)
    qc.invalidateQueries({ queryKey: ['ocr-results', projectId] })
  }, [qc, projectId])

  return (
    <div>
      <h2 className="text-lg font-semibold mb-1">OCR — Tesseract</h2>
      <p className="text-sm text-gray-500 mb-6">
        Select pages to run OCR on, or leave all unselected to process the entire project. Click a processed page to view its OCR result.
      </p>

      {hasTruncatedResults && (
        <div className="mb-4 rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          Showing {resultsData!.results.length} of {resultsData!.count} OCR results — processed badges may be incomplete for pages beyond the first {resultsData!.results.length} results.
        </div>
      )}

      {/* Controls */}
      {!activeJobId && (
        <div className="flex items-center gap-3 mb-4">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="text-sm border border-gray-300 rounded px-2 py-1.5 text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <button
            onClick={() => startOcr()}
            disabled={isPending}
            className="px-4 py-1.5 text-sm font-medium rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isPending ? 'Starting…' : selected.size > 0 ? `Run OCR (${selected.size} pages)` : 'Run OCR (all pages)'}
          </button>
        </div>
      )}

      {/* Job progress */}
      {activeJobId && (
        <div className="mb-6">
          <JobProgress jobId={activeJobId} onComplete={handleJobComplete} />
        </div>
      )}

      {/* Page selector */}
      {!activeJobId && (
        <div className="mb-8">
          {pagesLoading && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] bg-white rounded border animate-pulse" />
              ))}
            </div>
          )}
          {!pagesLoading && pages.length === 0 && (
            <p className="text-sm text-gray-500">No pages yet. Upload and process a PDF file first.</p>
          )}
          {!pagesLoading && pages.length > 0 && (
            <PageSelector
              pages={pages}
              selected={selected}
              onToggle={togglePage}
              onSetAll={setAllPages}
              processedMap={processedMap}
              imgSrcMap={imgSrcMap}
            />
          )}
        </div>
      )}
    </div>
  )
}
