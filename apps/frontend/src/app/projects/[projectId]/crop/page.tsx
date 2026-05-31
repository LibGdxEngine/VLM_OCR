'use client'

import { useRef, useState, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getPdfPages, triggerCrop, restoreOriginal } from '@/lib/api'
import type { PDFPage, RenderedPageImage, CropBox } from '@/lib/types'
import ConfirmDialog from '@/components/ConfirmDialog'

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'
const STAGE_WIDTH = 600
const STAGE_HEIGHT = 800

function bestImage(images: RenderedPageImage[]): RenderedPageImage | undefined {
  return (
    images.find((r) => r.variant_type === 'cropped') ??
    images.find((r) => r.variant_type === 'original_render')
  )
}

type Scope = 'current' | 'selected' | 'all'

function PageSelector({
  pages,
  activeId,
  selected,
  onActivate,
  onToggle,
}: {
  pages: PDFPage[]
  activeId: string | null
  selected: Set<string>
  onActivate: (id: string) => void
  onToggle: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-2 overflow-y-auto max-h-[800px] pr-1">
      {pages.map((page) => {
        const thumb = bestImage(page.rendered_images)
        const imgSrc = thumb
          ? thumb.image.startsWith('http') ? thumb.image : `${API_BASE}${thumb.image}`
          : null
        const isActive = activeId === page.id
        const isSelected = selected.has(page.id)

        return (
          <div key={page.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onToggle(page.id)}
              className="w-4 h-4 rounded border-gray-300 text-indigo-600"
            />
            <div
              onClick={() => onActivate(page.id)}
              className={`flex-1 cursor-pointer rounded border-2 overflow-hidden transition-all ${
                isActive ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="flex items-center gap-2 p-1.5">
                {imgSrc ? (
                  <img src={imgSrc} alt={`Page ${page.page_number}`} className="w-10 h-14 object-contain bg-gray-50" />
                ) : (
                  <div className="w-10 h-14 bg-gray-100 flex items-center justify-center text-gray-400 text-xs">?</div>
                )}
                <span className="text-xs text-gray-700 font-medium">Page {page.page_number}</span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function CropCanvas({
  imageSrc,
  cropBox,
  onCropChange,
}: {
  imageSrc: string | null
  cropBox: CropBox | null
  onCropChange: (box: CropBox) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const isDrawing = useRef(false)
  const startPos = useRef({ x: 0, y: 0 })
  const [naturalSize, setNaturalSize] = useState({ w: STAGE_WIDTH, h: STAGE_HEIGHT })

  const scaleX = STAGE_WIDTH / naturalSize.w
  const scaleY = STAGE_HEIGHT / naturalSize.h

  function getRelativePos(clientX: number, clientY: number) {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return null
    return {
      x: Math.max(0, Math.min(clientX - rect.left, STAGE_WIDTH)),
      y: Math.max(0, Math.min(clientY - rect.top, STAGE_HEIGHT)),
    }
  }

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const pos = getRelativePos(e.clientX, e.clientY)
    if (!pos) return
    isDrawing.current = true
    startPos.current = pos
  }, [])

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDrawing.current) return
    const pos = getRelativePos(e.clientX, e.clientY)
    if (!pos) return
    const x = Math.min(startPos.current.x, pos.x)
    const y = Math.min(startPos.current.y, pos.y)
    const width = Math.abs(pos.x - startPos.current.x)
    const height = Math.abs(pos.y - startPos.current.y)
    if (width > 2 && height > 2) {
      onCropChange({
        x: Math.round(x / scaleX),
        y: Math.round(y / scaleY),
        width: Math.round(width / scaleX),
        height: Math.round(height / scaleY),
      })
    }
  }, [scaleX, scaleY, onCropChange])

  const handleMouseUp = useCallback(() => {
    isDrawing.current = false
  }, [])

  return (
    <div
      ref={containerRef}
      className="relative border rounded bg-gray-100 overflow-hidden cursor-crosshair select-none"
      style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {imageSrc ? (
        <img
          src={imageSrc}
          alt="Page preview"
          crossOrigin="anonymous"
          style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, objectFit: 'fill', display: 'block' }}
          onLoad={(e) => {
            const img = e.currentTarget
            setNaturalSize({ w: img.naturalWidth || STAGE_WIDTH, h: img.naturalHeight || STAGE_HEIGHT })
          }}
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-sm pointer-events-none">
          Select a page to preview
        </div>
      )}

      {cropBox && (
        <div
          className="pointer-events-none absolute"
          style={{
            left: cropBox.x * scaleX,
            top: cropBox.y * scaleY,
            width: cropBox.width * scaleX,
            height: cropBox.height * scaleY,
            border: '2px solid #6366f1',
            backgroundColor: 'rgba(99,102,241,0.1)',
          }}
        />
      )}
    </div>
  )
}

export default function CropPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params
  const queryClient = useQueryClient()

  const [activePageId, setActivePageId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [cropBox, setCropBox] = useState<CropBox | null>(null)
  const [scope, setScope] = useState<Scope>('current')
  const [lastJobId, setLastJobId] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingPayload, setPendingPayload] = useState<Parameters<typeof triggerCrop>[1] | null>(null)
  const [confirmMessage, setConfirmMessage] = useState('')

  const { data, isLoading, isError } = useQuery({
    queryKey: ['pdf-pages', projectId],
    queryFn: () => getPdfPages(projectId),
  })

  const pages = data?.results ?? []

  const activePage = pages.find((p) => p.id === activePageId) ?? null
  const activeThumb = activePage ? (bestImage(activePage.rendered_images) ?? null) : null
  const activeImgSrc = activeThumb
    ? activeThumb.image.startsWith('http') ? activeThumb.image : `${API_BASE}${activeThumb.image}`
    : null

  const mutation = useMutation({
    mutationFn: (payload: Parameters<typeof triggerCrop>[1]) => triggerCrop(projectId, payload),
    onSuccess: (data) => {
      setLastJobId(data.job_id)
      queryClient.invalidateQueries({ queryKey: ['pdf-pages', projectId] })
    },
  })

  const restoreMutation = useMutation({
    mutationFn: (pageId: string) => restoreOriginal(pageId),
    onSuccess: () => {
      setCropBox(null)
      queryClient.invalidateQueries({ queryKey: ['pdf-pages', projectId] })
    },
  })

  const activePageIsCropped = activePage?.rendered_images.some(
    (r: RenderedPageImage) => r.variant_type === 'cropped'
  ) ?? false

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function handleApply() {
    if (!cropBox) return

    let ids: string[] = []
    if (scope === 'current' && activePageId) {
      const thumb = activePage?.rendered_images.find(
        (r: RenderedPageImage) => r.variant_type === 'original_render'
      )
      if (thumb) ids = [thumb.id]
    } else if (scope === 'selected' && selected.size > 0) {
      ids = pages
        .filter((p) => selected.has(p.id))
        .flatMap((p) => p.rendered_images.filter((r: RenderedPageImage) => r.variant_type === 'original_render').map((r: RenderedPageImage) => r.id))
    } else if (scope === 'all') {
      ids = pages.flatMap((p) =>
        p.rendered_images.filter((r: RenderedPageImage) => r.variant_type === 'original_render').map((r: RenderedPageImage) => r.id)
      )
    }

    if (ids.length === 0) return

    setPendingPayload({ rendered_image_ids: ids, crop_box: cropBox, create_new_variant: true })
    setConfirmMessage(`Apply crop to ${ids.length} image${ids.length !== 1 ? 's' : ''}? This cannot be undone.`)
    setConfirmOpen(true)
  }

  function handleConfirmApply() {
    setConfirmOpen(false)
    if (pendingPayload) mutation.mutate(pendingPayload)
    setPendingPayload(null)
  }

  const canApply =
    !!cropBox &&
    ((scope === 'current' && !!activePageId) ||
      (scope === 'selected' && selected.size > 0) ||
      scope === 'all')

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4">Crop Pages</h2>

      {isLoading && (
        <p className="text-sm text-gray-500 animate-pulse">Loading pages…</p>
      )}
      {isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          Failed to load pages.
        </div>
      )}

      {pages.length === 0 && !isLoading && (
        <p className="text-sm text-gray-500">No pages yet. Process a PDF first.</p>
      )}

      {pages.length > 0 && (
        <div className="flex gap-6">
          <div className="w-48 flex-shrink-0">
            <p className="text-xs font-medium text-gray-500 mb-2 uppercase tracking-wide">Pages</p>
            <PageSelector
              pages={pages}
              activeId={activePageId}
              selected={selected}
              onActivate={setActivePageId}
              onToggle={toggleSelect}
            />
          </div>

          <div className="flex-1">
            <p className="text-xs font-medium text-gray-500 mb-2 uppercase tracking-wide">
              Draw crop rectangle
            </p>
            <div className="relative inline-block">
              <CropCanvas
                imageSrc={activeImgSrc}
                cropBox={cropBox}
                onCropChange={setCropBox}
              />
            </div>
            {cropBox && (
              <p className="mt-2 text-xs text-gray-500">
                Crop: x={cropBox.x} y={cropBox.y} {cropBox.width}×{cropBox.height}px
                <button
                  onClick={() => setCropBox(null)}
                  className="ml-2 text-red-500 hover:underline"
                >
                  Clear
                </button>
              </p>
            )}
          </div>

          <div className="w-52 flex-shrink-0 space-y-4">
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1 uppercase tracking-wide">Apply to</p>
              <div className="space-y-1">
                {([
                  { value: 'current', label: 'Current page' },
                  { value: 'selected', label: `Selected (${selected.size})` },
                  { value: 'all', label: `All pages (${pages.length})` },
                ] as { value: Scope; label: string }[]).map(({ value, label }) => (
                  <label key={value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="scope"
                      value={value}
                      checked={scope === value}
                      onChange={() => setScope(value)}
                      className="text-indigo-600"
                    />
                    <span className="text-sm text-gray-700">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              onClick={handleApply}
              disabled={!canApply || mutation.isPending}
              className="w-full bg-indigo-600 text-white rounded px-4 py-2 text-sm font-medium hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {mutation.isPending ? 'Cropping…' : 'Apply Crop'}
            </button>

            {activePageIsCropped && activePageId && (
              <button
                onClick={() => restoreMutation.mutate(activePageId)}
                disabled={restoreMutation.isPending}
                className="w-full border border-gray-300 text-gray-700 rounded px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {restoreMutation.isPending ? 'Restoring…' : 'Restore original'}
              </button>
            )}

            {restoreMutation.isError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                {restoreMutation.error instanceof Error ? restoreMutation.error.message : 'Restore failed'}
              </div>
            )}

            <ConfirmDialog
              open={confirmOpen}
              title="Apply Crop"
              message={confirmMessage}
              confirmLabel="Apply"
              onConfirm={handleConfirmApply}
              onCancel={() => { setConfirmOpen(false); setPendingPayload(null) }}
            />

            {mutation.isSuccess && lastJobId && (
              <div className="p-3 bg-green-50 border border-green-200 rounded text-sm text-green-800">
                <p className="font-medium">Crop started</p>
                <p className="text-xs mt-0.5 font-mono break-all">{lastJobId}</p>
              </div>
            )}

            {mutation.isError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                {mutation.error instanceof Error ? mutation.error.message : 'Crop failed'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
