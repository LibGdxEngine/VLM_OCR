'use client'

import { useEffect, useRef, useState } from 'react'
import { fetchRevisions, restoreRevision } from '@/lib/api'
import type { Alignment, AlignmentStatus, AnnotationSpec, MarkdownRevision } from '@/lib/types'

interface Props {
  alignment: Alignment | null
  onSave: (patch: Partial<Alignment>) => void
  isSaving: boolean
  notes: string
  onNotesChange: (v: string) => void
  lastSaved?: number | null
  onRestored: () => void
  activeSpec: AnnotationSpec | null
}

type PanelId = 'notes' | 'save' | 'revisions' | 'shortcuts' | 'guidelines'

const STATUS_CONFIG: Array<{ value: AlignmentStatus; label: string; color: string; hint?: string }> = [
  { value: 'needs_review', label: 'Needs Review', color: 'bg-yellow-100 text-yellow-800 hover:bg-yellow-200' },
  { value: 'reviewed', label: 'Reviewed', color: 'bg-blue-100 text-blue-800 hover:bg-blue-200' },
  { value: 'approved', label: 'Approved', color: 'bg-green-100 text-green-800 hover:bg-green-200', hint: 'A' },
  { value: 'rejected', label: 'Rejected', color: 'bg-red-100 text-red-800 hover:bg-red-200', hint: 'R' },
]

function statusPillClass(status: string): string {
  switch (status) {
    case 'approved': return 'bg-green-100 text-green-800'
    case 'needs_review': return 'bg-yellow-100 text-yellow-800'
    case 'reviewed': return 'bg-blue-100 text-blue-800'
    case 'rejected': return 'bg-red-100 text-red-800'
    case 'auto_aligned': return 'bg-purple-100 text-purple-800'
    default: return 'bg-gray-100 text-gray-700'
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform)
const saveHint = isMac ? '⌘S' : 'Ctrl+S'

const PANEL_WIDTH: Record<PanelId, string> = {
  notes: 'w-72',
  save: 'w-64',
  revisions: 'w-80',
  shortcuts: 'w-64',
  guidelines: 'w-96',
}

/** Revision list — fetches lazily when the panel opens. */
function RevisionsPanel({
  alignmentId,
  onRestored,
  onClose,
}: {
  alignmentId: string
  onRestored: () => void
  onClose: () => void
}) {
  const [revisions, setRevisions] = useState<MarkdownRevision[]>([])
  const [restoring, setRestoring] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetchRevisions(alignmentId)
      .then(setRevisions)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [alignmentId])

  const handleRestore = async (revId: string) => {
    setRestoring(revId)
    try {
      await restoreRevision(alignmentId, revId)
      onRestored()
      onClose()
    } finally {
      setRestoring(null)
    }
  }

  return (
    <div className="max-h-72 overflow-y-auto">
      {loading ? (
        <p className="px-3 py-3 text-xs text-gray-400">Loading…</p>
      ) : revisions.length === 0 ? (
        <p className="px-3 py-3 text-xs text-gray-400">No revisions yet</p>
      ) : (
        revisions.map((rev) => (
          <div
            key={rev.id}
            className="flex items-center justify-between px-3 py-1.5 hover:bg-gray-50 border-b last:border-0"
          >
            <div className="text-xs">
              <span className="font-medium">#{rev.revision_number}</span>
              <span className="text-gray-400 ml-2">{new Date(rev.created_at).toLocaleString()}</span>
              {rev.edited_by_name && <span className="text-gray-500 ml-1">({rev.edited_by_name})</span>}
            </div>
            <button
              onClick={() => handleRestore(rev.id)}
              disabled={restoring === rev.id}
              className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-50 ml-2"
            >
              {restoring === rev.id ? '…' : 'Restore'}
            </button>
          </div>
        ))
      )}
    </div>
  )
}

export default function RightPanelToolbar({
  alignment,
  onSave,
  isSaving,
  notes,
  onNotesChange,
  lastSaved,
  onRestored,
  activeSpec,
}: Props) {
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null)
  const [showSaved, setShowSaved] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Transient "✓ Saved" indicator
  useEffect(() => {
    if (lastSaved === null || lastSaved === undefined) return
    setShowSaved(true)
    const timer = setTimeout(() => setShowSaved(false), 2500)
    return () => clearTimeout(timer)
  }, [lastSaved])

  // Close the open popup on outside click / Escape
  useEffect(() => {
    if (!openPanel) return
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenPanel(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPanel(null)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [openPanel])

  const toggle = (id: PanelId) => setOpenPanel((cur) => (cur === id ? null : id))
  const close = () => setOpenPanel(null)
  const disabled = !alignment

  const triggerClass = (id: PanelId) =>
    `relative flex items-center gap-1 px-2 py-1 text-xs rounded border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
      openPanel === id
        ? 'bg-blue-50 border-blue-300 text-blue-700'
        : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
    }`

  return (
    <div ref={rootRef} className="shrink-0 border-b bg-gray-50 relative">
      <div className="px-2 py-1.5 flex items-center gap-1.5">
        {/* Status pill */}
        {alignment ? (
          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${statusPillClass(alignment.status)}`}>
            {alignment.status.replace('_', ' ')}
          </span>
        ) : (
          <span className="text-xs text-gray-400">No page selected</span>
        )}

        <div className="flex-1" />

        {/* Notes */}
        <button
          type="button"
          onClick={() => toggle('notes')}
          disabled={disabled}
          className={triggerClass('notes')}
          aria-haspopup="dialog"
          aria-expanded={openPanel === 'notes'}
        >
          Notes
          {!!notes.trim() && (
            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-blue-500" />
          )}
        </button>

        {/* Save & status */}
        <button
          type="button"
          onClick={() => toggle('save')}
          disabled={disabled}
          className={triggerClass('save')}
          aria-haspopup="dialog"
          aria-expanded={openPanel === 'save'}
        >
          Save
        </button>
        {showSaved && (
          <span className="text-xs text-green-600 font-medium whitespace-nowrap">✓ Saved</span>
        )}

        {/* Revisions */}
        <button
          type="button"
          onClick={() => toggle('revisions')}
          disabled={disabled}
          className={triggerClass('revisions')}
          aria-haspopup="dialog"
          aria-expanded={openPanel === 'revisions'}
        >
          Revisions
        </button>

        {/* Shortcuts */}
        <button
          type="button"
          onClick={() => toggle('shortcuts')}
          className={triggerClass('shortcuts')}
          aria-haspopup="dialog"
          aria-expanded={openPanel === 'shortcuts'}
        >
          Shortcuts
        </button>

        {/* Guidelines */}
        {activeSpec && (
          <button
            type="button"
            onClick={() => toggle('guidelines')}
            className={triggerClass('guidelines')}
            aria-haspopup="dialog"
            aria-expanded={openPanel === 'guidelines'}
          >
            Guidelines
          </button>
        )}
      </div>

      {/* Dropdown popup — right-aligned to the panel so it never clips */}
      {openPanel && (
        <div
          role="dialog"
          className={`absolute right-2 top-full z-30 mt-1 ${PANEL_WIDTH[openPanel]} bg-white border rounded-lg shadow-xl`}
        >
          {openPanel === 'notes' && (
            <div className="p-3">
              <label className="text-xs font-medium text-gray-500 mb-1 block">Notes</label>
              <textarea
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                rows={5}
                autoFocus
                className="w-full text-sm border rounded-md px-2 py-1.5 resize-none focus:outline-none focus:ring-2 focus:ring-blue-300"
                placeholder="Optional notes..."
              />
              <p className="text-[11px] text-gray-400 mt-1">Saved together with the markdown.</p>
            </div>
          )}

          {openPanel === 'save' && (
            <div className="p-3 flex flex-col gap-3">
              <div>
                <span className="text-xs font-medium text-gray-500 mb-1.5 block">Set status</span>
                <div className="flex flex-wrap gap-1.5">
                  {STATUS_CONFIG.map(({ value, label, color, hint }) => (
                    <button
                      key={value}
                      onClick={() => { onSave({ status: value, notes }); close() }}
                      disabled={isSaving || alignment?.status === value}
                      className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${color}`}
                    >
                      {label}
                      {hint && <span className="ml-1 opacity-50 font-normal">[{hint}]</span>}
                    </button>
                  ))}
                </div>
              </div>
              <button
                onClick={() => { onSave({ notes }); close() }}
                disabled={isSaving}
                className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSaving ? (
                  'Saving…'
                ) : (
                  <>
                    Save Markdown
                    <span className="ml-1 opacity-60 font-normal text-xs">{saveHint}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {openPanel === 'revisions' && alignment && (
            <RevisionsPanel alignmentId={alignment.id} onRestored={onRestored} onClose={close} />
          )}

          {openPanel === 'shortcuts' && (
            <ul className="p-3 text-xs text-gray-600 space-y-1">
              <li className="flex justify-between gap-4"><span>Next page</span><span className="font-mono text-gray-400">N / →</span></li>
              <li className="flex justify-between gap-4"><span>Previous page</span><span className="font-mono text-gray-400">P / ←</span></li>
              <li className="flex justify-between gap-4"><span>Approve</span><span className="font-mono text-gray-400">A</span></li>
              <li className="flex justify-between gap-4"><span>Reject</span><span className="font-mono text-gray-400">R</span></li>
              <li className="flex justify-between gap-4"><span>Save</span><span className="font-mono text-gray-400">{saveHint}</span></li>
              <li className="flex justify-between gap-4"><span>Zoom in / out / reset</span><span className="font-mono text-gray-400">Ctrl ± / 0</span></li>
            </ul>
          )}

          {openPanel === 'guidelines' && activeSpec && (
            <div className="p-3 max-h-80 overflow-y-auto">
              <p className="text-xs font-semibold text-gray-600 mb-1">
                {activeSpec.name} v{activeSpec.version}
              </p>
              <pre className="whitespace-pre-wrap text-xs text-gray-700">
                {activeSpec.content_markdown || '(No content)'}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
