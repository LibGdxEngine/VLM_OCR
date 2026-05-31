'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getPdfPages, updatePdfPage } from '@/lib/api'
import { EXCLUSION_REASONS } from '@/lib/constants'
import type { PDFPage } from '@/lib/types'

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'

const MIN_SCALE = 1
const MAX_SCALE = 8

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function pageImageSrc(page: PDFPage): string | null {
  const thumb = page.rendered_images.find((r) => r.variant_type === 'original_render')
  if (!thumb) return null
  return thumb.image.startsWith('http') ? thumb.image : `${API_BASE}${thumb.image}`
}

type ViewerItem = {
  id: string
  src: string
  pageNumber: number
  width: number
  height: number
}

// Fullscreen page viewer with zoom (wheel / buttons / keyboard), drag-to-pan,
// double-click toggle, and prev/next navigation across pages.
function ImageViewer({
  items,
  index,
  onIndexChange,
  onClose,
}: {
  items: ViewerItem[]
  index: number
  onIndexChange: (i: number) => void
  onClose: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const dragRef = useRef({ active: false, startX: 0, startY: 0, moved: false, downOnBackdrop: false })
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)

  const item = items[index]
  const canNavigate = items.length > 1

  const clampOffset = useCallback((x: number, y: number, scale: number) => {
    const c = containerRef.current
    const img = imgRef.current
    if (!c || !img) return { x, y }
    const maxX = Math.max(0, (img.offsetWidth * scale - c.clientWidth) / 2)
    const maxY = Math.max(0, (img.offsetHeight * scale - c.clientHeight) / 2)
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) }
  }, [])

  const reset = useCallback(() => setView({ scale: 1, x: 0, y: 0 }), [])

  // Zoom toward an anchor point (px, py measured from the stage center).
  const zoomTo = useCallback(
    (nextScale: number, px = 0, py = 0) => {
      setView((prev) => {
        const s = clamp(nextScale, MIN_SCALE, MAX_SCALE)
        const k = s / prev.scale
        const next = clampOffset(px * (1 - k) + k * prev.x, py * (1 - k) + k * prev.y, s)
        return { scale: s, x: next.x, y: next.y }
      })
    },
    [clampOffset],
  )

  const go = useCallback(
    (delta: number) => onIndexChange((index + delta + items.length) % items.length),
    [index, items.length, onIndexChange],
  )

  // Reset zoom/pan whenever the displayed image changes.
  useEffect(() => {
    reset()
  }, [index, reset])

  // Native wheel listener so we can preventDefault the page scroll.
  useEffect(() => {
    const c = containerRef.current
    if (!c) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = c.getBoundingClientRect()
      const px = e.clientX - rect.left - rect.width / 2
      const py = e.clientY - rect.top - rect.height / 2
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2
      setView((prev) => {
        const s = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE)
        const k = s / prev.scale
        const next = clampOffset(px * (1 - k) + k * prev.x, py * (1 - k) + k * prev.y, s)
        return { scale: s, x: next.x, y: next.y }
      })
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  }, [clampOffset])

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === '+' || e.key === '=') zoomTo(view.scale * 1.25)
      else if (e.key === '-' || e.key === '_') zoomTo(view.scale / 1.25)
      else if (e.key === '0') reset()
      else if (e.key === 'ArrowRight' && canNavigate) go(1)
      else if (e.key === 'ArrowLeft' && canNavigate) go(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, zoomTo, reset, go, view.scale, canNavigate])

  // Lock background scroll while the viewer is open.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  const onPointerDown = (e: React.PointerEvent) => {
    // Record the backdrop hit-test now: setPointerCapture below retargets later events.
    dragRef.current = {
      active: view.scale > 1,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      downOnBackdrop: e.target === containerRef.current,
    }
    if (view.scale > 1) {
      setDragging(true)
      ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d.active) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true
    d.startX = e.clientX
    d.startY = e.clientY
    setView((prev) => {
      const next = clampOffset(prev.x + dx, prev.y + dy, prev.scale)
      return { ...prev, x: next.x, y: next.y }
    })
  }

  const onPointerUp = () => {
    const d = dragRef.current
    d.active = false
    setDragging(false)
    // A click (no drag) on the dark backdrop — not the image — closes the viewer.
    if (!d.moved && d.downOnBackdrop) onClose()
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    const c = containerRef.current
    if (!c) return
    const rect = c.getBoundingClientRect()
    const px = e.clientX - rect.left - rect.width / 2
    const py = e.clientY - rect.top - rect.height / 2
    zoomTo(view.scale > 1 ? 1 : 2.5, px, py)
  }

  if (!item) return null

  const toolBtn =
    'w-8 h-8 flex items-center justify-center rounded text-white/90 hover:bg-white/15 transition-colors'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Page ${item.pageNumber} viewer`}
      className="fixed inset-0 z-50 flex flex-col bg-black/85"
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-3 text-white/90">
        <span className="text-sm font-medium">
          Page {item.pageNumber}
          <span className="ml-2 text-white/50">
            {item.width} × {item.height}
          </span>
          {canNavigate && <span className="ml-2 text-white/50">· {index + 1} / {items.length}</span>}
        </span>
        <div className="flex items-center gap-1">
          <button onClick={() => zoomTo(view.scale / 1.25)} className={toolBtn} aria-label="Zoom out">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14" />
            </svg>
          </button>
          <button
            onClick={reset}
            className="min-w-[3.5rem] h-8 px-2 rounded text-xs tabular-nums text-white/90 hover:bg-white/15 transition-colors"
            aria-label="Reset zoom"
            title="Reset zoom"
          >
            {Math.round(view.scale * 100)}%
          </button>
          <button onClick={() => zoomTo(view.scale * 1.25)} className={toolBtn} aria-label="Zoom in">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <a
            href={item.src}
            target="_blank"
            rel="noopener noreferrer"
            className={toolBtn}
            aria-label="Open original in new tab"
            title="Open original in new tab"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5M19 5l-7 7M12 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-6" />
            </svg>
          </a>
          <button onClick={onClose} className={toolBtn} aria-label="Close viewer">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Stage */}
      <div
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onDoubleClick}
        className="relative flex-1 overflow-hidden flex items-center justify-center select-none touch-none"
        style={{ cursor: view.scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'zoom-in' }}
      >
        <img
          ref={imgRef}
          src={item.src}
          alt={`Page ${item.pageNumber}`}
          draggable={false}
          onLoad={() =>
            setView((v) => {
              const next = clampOffset(v.x, v.y, v.scale)
              return { ...v, x: next.x, y: next.y }
            })
          }
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            transition: dragging ? 'none' : 'transform 0.12s ease-out',
          }}
          className="max-h-full max-w-full object-contain will-change-transform"
        />

        {canNavigate && (
          <>
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => go(-1)}
              aria-label="Previous page"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full bg-black/40 hover:bg-black/70 text-white transition-colors"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => go(1)}
              aria-label="Next page"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full bg-black/40 hover:bg-black/70 text-white transition-colors"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </>
        )}
      </div>

      {/* Hint */}
      <div className="px-4 py-2 text-center text-xs text-white/40">
        Scroll or +/− to zoom · drag to pan · double-click to toggle · Esc to close
      </div>
    </div>
  )
}

export default function PagesPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params
  const queryClient = useQueryClient()

  const PAGE_LIMIT = 100
  const [excludingId, setExcludingId] = useState<string | null>(null)
  const [pendingReason, setPendingReason] = useState<string>('blank')
  const [offset, setOffset] = useState(0)
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)

  const { data, isLoading, isError } = useQuery({
    queryKey: ['pdf-pages', projectId, offset],
    queryFn: () => getPdfPages(projectId, undefined, PAGE_LIMIT, offset),
  })

  const mutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<PDFPage> }) =>
      updatePdfPage(id, patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pdf-pages', projectId] })
      setExcludingId(null)
    },
  })

  function handleExclude(pageId: string) {
    mutation.mutate({ id: pageId, patch: { is_excluded: true, exclusion_reason: pendingReason } })
  }

  function handleReinclude(pageId: string) {
    mutation.mutate({ id: pageId, patch: { is_excluded: false, exclusion_reason: '' } })
  }

  // Pages that have a rendered image, in display order — the set the viewer pages through.
  const viewable: ViewerItem[] = (data?.results ?? []).flatMap((page) => {
    const src = pageImageSrc(page)
    return src ? [{ id: page.id, src, pageNumber: page.page_number, width: page.width, height: page.height }] : []
  })

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4">PDF Pages</h2>

      {isLoading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] bg-gray-100 rounded-lg border border-gray-200 animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          Failed to load pages.
        </div>
      )}

      {data && data.results.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 px-4">
          <div className="bg-white border border-gray-200 rounded-xl p-10 max-w-md w-full text-center shadow-sm space-y-4">
            <div className="text-5xl">📄</div>
            <h3 className="text-lg font-semibold text-gray-900">No pages found</h3>
            <p className="text-sm text-gray-500">
              Upload a PDF file and run processing to generate page images.
            </p>
            <Link
              href={`/projects/${projectId}/files`}
              className="inline-block mt-2 px-5 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Go to Files
            </Link>
          </div>
        </div>
      )}

      {data && data.count > PAGE_LIMIT && (
        <div className="flex items-center justify-between mb-4 text-sm text-gray-600">
          <span>
            Showing {offset + 1}–{Math.min(offset + PAGE_LIMIT, data.count)} of {data.count} pages
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_LIMIT))}
              disabled={offset === 0}
              className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setOffset((o) => o + PAGE_LIMIT)}
              disabled={offset + PAGE_LIMIT >= data.count}
              className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {data && data.results.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {data.results.map((page) => {
            const imgSrc = pageImageSrc(page)
            const isExcluding = excludingId === page.id
            const isPending = mutation.isPending && mutation.variables?.id === page.id

            return (
              <div
                key={page.id}
                className={`bg-white rounded-lg border overflow-hidden hover:shadow-sm transition-shadow ${
                  page.is_excluded ? 'opacity-60 border-dashed border-red-300' : ''
                }`}
              >
                {imgSrc ? (
                  <button
                    type="button"
                    onClick={() => setViewerIndex(viewable.findIndex((v) => v.id === page.id))}
                    aria-label={`View page ${page.page_number} larger`}
                    className="group relative block w-full aspect-[3/4] bg-gray-100 cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
                  >
                    <img
                      src={imgSrc}
                      alt={`Page ${page.page_number}`}
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 group-hover:bg-black/10 group-hover:opacity-100 transition-all">
                      <span className="rounded-full bg-white/90 p-2 shadow">
                        <svg className="w-5 h-5 text-gray-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 8v6M8 11h6M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                        </svg>
                      </span>
                    </span>
                  </button>
                ) : (
                  <div className="aspect-[3/4] bg-gray-100 flex items-center justify-center">
                    <span className="text-gray-400 text-xs">No image</span>
                  </div>
                )}

                <div className="p-2 text-xs text-gray-500">
                  <p className="font-medium text-gray-700">Page {page.page_number}</p>
                  <p>
                    {page.width} × {page.height}
                  </p>

                  {page.is_excluded ? (
                    <div className="mt-1 space-y-1">
                      <span className="inline-block px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-xs">
                        excluded
                        {page.exclusion_reason ? ` · ${page.exclusion_reason}` : ''}
                      </span>
                      <button
                        onClick={() => handleReinclude(page.id)}
                        disabled={isPending}
                        className="block w-full text-left text-blue-600 hover:underline disabled:opacity-50"
                      >
                        {isPending ? 'Saving…' : 'Re-include'}
                      </button>
                    </div>
                  ) : isExcluding ? (
                    <div className="mt-1 space-y-1">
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
                          onClick={() => handleExclude(page.id)}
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
                        setExcludingId(page.id)
                      }}
                      className="mt-1 text-gray-400 hover:text-red-600 transition-colors"
                    >
                      Exclude
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {viewerIndex !== null && viewable[viewerIndex] && (
        <ImageViewer
          items={viewable}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </div>
  )
}
