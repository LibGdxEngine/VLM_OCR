'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import type { PDFPage, DocxSection, SourceFile, Alignment, AnnotationSpec } from '@/lib/types'
import {
  fetchAlignments,
  createAlignment,
  updateAlignment,
  getActiveSpec,
  getPdfPages,
  getDocxSections,
  getFiles,
  triggerOcr,
  getOcrResults,
  getJob,
} from '@/lib/api'
import PageThumbnail from './components/PageThumbnail'
import MarkdownEditor from './components/MarkdownEditor'
import RightPanelToolbar from './components/RightPanelToolbar'

const STATUSES = ['all', 'raw', 'auto_aligned', 'needs_review', 'reviewed', 'approved', 'rejected']
const ZOOM_STEP = 0.25
const ZOOM_MIN = 0.25
const ZOOM_MAX = 3
// resize handle (6px) + toolbar row (~31px)
const EDITOR_COLLAPSED_HEIGHT = 37

export default function AlignPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const searchParams = useSearchParams()
  const router = useRouter()

  // Files
  const [pdfFiles, setPdfFiles] = useState<SourceFile[]>([])
  const [docxFiles, setDocxFiles] = useState<SourceFile[]>([])
  const [selectedPdfFileId, setSelectedPdfFileId] = useState<string>('')
  const [selectedDocxFileId, setSelectedDocxFileId] = useState<string>('')

  // Pages + sections
  const [pages, setPages] = useState<PDFPage[]>([])
  const [sections, setSections] = useState<DocxSection[]>([])

  // Selection
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null)
  const [selectedSectionIds, setSelectedSectionIds] = useState<Set<string>>(new Set())
  const lastClickedSectionIdxRef = useRef<number>(-1)

  // Alignment
  const [alignments, setAlignments] = useState<Alignment[]>([])
  const [currentAlignment, setCurrentAlignment] = useState<Alignment | null>(null)
  const [markdownText, setMarkdownText] = useState('')
  const markdownTextRef = useRef('')
  markdownTextRef.current = markdownText
  const [notes, setNotes] = useState('')

  // UI state
  const [isSaving, setIsSaving] = useState(false)
  const [isLoadingPages, setIsLoadingPages] = useState(false)
  const [isLoadingSections, setIsLoadingSections] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeSpec, setActiveSpec] = useState<AnnotationSpec | null>(null)
  const [lastSaved, setLastSaved] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)

  // Bottom markdown editor panel
  const [editorHeight, setEditorHeight] = useState(280)
  const [isEditorCollapsed, setIsEditorCollapsed] = useState(false)
  const [editorDirection, setEditorDirection] = useState<'ltr' | 'rtl'>('ltr')
  const [isOcrRunning, setIsOcrRunning] = useState(false)
  const editorViewRef = useRef<any>(null)
  const isResizingRef = useRef(false)
  const resizeStartYRef = useRef(0)
  const resizeStartHeightRef = useRef(0)

  // Filter state from URL
  const statusFilter = searchParams.get('status') ?? 'all'
  const searchText = searchParams.get('search') ?? ''
  const showExcluded = searchParams.get('is_excluded') === 'true'

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString())
      if (!value || value === 'all' || value === 'false') {
        params.delete(key)
      } else {
        params.set(key, value)
      }
      router.replace(`?${params.toString()}`)
    },
    [searchParams, router]
  )

  // Lock body scroll while this full-screen overlay is mounted
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  // Resize drag for bottom editor panel
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return
      const delta = resizeStartYRef.current - e.clientY
      const next = Math.max(120, Math.min(window.innerHeight - 200, resizeStartHeightRef.current + delta))
      setEditorHeight(next)
    }
    const onMouseUp = () => {
      isResizingRef.current = false
      document.body.style.userSelect = ''
    }
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
    return () => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }
  }, [])

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    isResizingRef.current = true
    resizeStartYRef.current = e.clientY
    resizeStartHeightRef.current = editorHeight
    document.body.style.userSelect = 'none'
    e.preventDefault()
  }

  const handleResizeKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setEditorHeight((h) => Math.min(window.innerHeight - 200, h + 20))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setEditorHeight((h) => Math.max(120, h - 20))
    }
  }

  const insertMarkdown = useCallback((before: string, after = '', placeholder = '') => {
    const view = editorViewRef.current
    if (!view) return
    const { from, to } = view.state.selection.main
    const selected = view.state.sliceDoc(from, to) || placeholder
    view.dispatch({
      changes: { from, to, insert: `${before}${selected}${after}` },
      selection: { anchor: from + before.length, head: from + before.length + selected.length },
    })
    view.focus()
  }, [])

  const insertLinePrefix = useCallback((prefix: string) => {
    const view = editorViewRef.current
    if (!view) return
    const { from } = view.state.selection.main
    const line = view.state.doc.lineAt(from)
    const lineText = view.state.sliceDoc(line.from, line.to)
    if (lineText.startsWith(prefix)) {
      view.dispatch({ changes: { from: line.from, to: line.from + prefix.length, insert: '' } })
    } else {
      view.dispatch({ changes: { from: line.from, to: line.from, insert: prefix } })
    }
    view.focus()
  }, [])

  // Fill the editor with the OCR text of the current page. Reuses an existing
  // OCR result when one exists, otherwise triggers a job and polls for it.
  const handleRunOcr = useCallback(async () => {
    const page = pages.find((p) => p.id === selectedPageId)
    if (!page) {
      setError('Select a page first')
      return
    }
    if (markdownTextRef.current.trim() && !window.confirm('Replace the current markdown with the OCR result?')) {
      return
    }

    const latestOcr = async () => {
      const resp = await getOcrResults(projectId, page.id, 10)
      const completed = resp.results.filter((r) => r.status === 'completed')
      completed.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      return completed[0] ?? null
    }

    setIsOcrRunning(true)
    setError(null)
    try {
      let result = await latestOcr()
      if (!result) {
        const variant =
          page.rendered_images.find((i) => i.variant_type === 'original_render')?.variant_type ??
          page.rendered_images[0]?.variant_type ??
          'original_render'
        const { job_id } = await triggerOcr(projectId, { page_ids: [page.id], image_variant: variant })
        let done = false
        for (let i = 0; i < 120; i++) {
          const job = await getJob(job_id)
          if (job.status === 'completed') {
            done = true
            break
          }
          if (job.status === 'failed') throw new Error(job.error_message || 'OCR job failed')
          await new Promise((r) => setTimeout(r, 1000))
        }
        if (!done) throw new Error('OCR timed out')
        result = await latestOcr()
      }
      if (!result) throw new Error('No OCR result found for this page')
      setMarkdownText(result.text_output ?? '')
    } catch (err) {
      setError(String(err))
    } finally {
      setIsOcrRunning(false)
    }
  }, [projectId, pages, selectedPageId])

  // Load active annotation spec
  useEffect(() => {
    if (!projectId) return
    getActiveSpec(projectId).then(setActiveSpec).catch(() => {})
  }, [projectId])

  // Load all files on mount
  useEffect(() => {
    if (!projectId) return
    getFiles(projectId).then((files) => {
      const pdfs = files.filter((f) => f.file_type === 'pdf' && f.upload_status === 'completed')
      const docxs = files.filter((f) => f.file_type === 'docx' && f.upload_status === 'completed')
      setPdfFiles(pdfs)
      setDocxFiles(docxs)
      if (pdfs.length > 0) setSelectedPdfFileId(pdfs[0].id)
      if (docxs.length > 0) setSelectedDocxFileId(docxs[0].id)
    }).catch((err) => setError(String(err)))
  }, [projectId])

  // Load PDF pages when file or filters change
  useEffect(() => {
    if (!projectId || !selectedPdfFileId) return
    setIsLoadingPages(true)

    const alignmentParams: Record<string, string> = {}
    if (statusFilter && statusFilter !== 'all') alignmentParams.status = statusFilter
    if (searchText) alignmentParams.search = searchText
    if (showExcluded) alignmentParams.is_excluded = 'true'

    Promise.all([
      getPdfPages(projectId, selectedPdfFileId).then((d) => d.results),
      fetchAlignments(projectId, alignmentParams),
    ])
      .then(([pagesData, alignmentsData]) => {
        setPages(showExcluded ? pagesData : pagesData.filter((p) => !p.is_excluded))
        setAlignments(alignmentsData)
      })
      .catch((err) => setError(String(err)))
      .finally(() => setIsLoadingPages(false))
  }, [projectId, selectedPdfFileId, statusFilter, searchText, showExcluded])

  // Load DOCX sections when file changes
  useEffect(() => {
    if (!projectId || !selectedDocxFileId) return
    setIsLoadingSections(true)
    getDocxSections(projectId, selectedDocxFileId)
      .then((d) => setSections(d.results.filter((s) => !s.is_excluded)))
      .catch((err) => setError(String(err)))
      .finally(() => setIsLoadingSections(false))
  }, [projectId, selectedDocxFileId])

  // Derived indices
  const currentPageIndex = pages.findIndex((p) => p.id === selectedPageId)

  // Handle page selection
  const handlePageClick = useCallback(
    async (page: PDFPage) => {
      setSelectedPageId(page.id)
      let alignment = alignments.find((a) => a.pdf_page === page.id) ?? null

      if (!alignment) {
        try {
          alignment = await createAlignment({
            project: projectId,
            pdf_page: page.id,
            markdown_text: '',
            status: 'raw',
          })
          setAlignments((prev) => [...prev, alignment!])
        } catch (err) {
          setError(String(err))
          return
        }
      }

      setCurrentAlignment(alignment)
      setMarkdownText(alignment.markdown_text)
      setNotes(alignment.notes)
    },
    [alignments, projectId]
  )

  // Handle section selection — append section markdown to editor content
  const handleSectionClick = useCallback(
    (section: DocxSection, idx: number, e: React.MouseEvent) => {
      if (e.shiftKey && lastClickedSectionIdxRef.current >= 0) {
        // Range select — no append
        const lo = Math.min(lastClickedSectionIdxRef.current, idx)
        const hi = Math.max(lastClickedSectionIdxRef.current, idx)
        setSelectedSectionIds((prev) => {
          const next = new Set(prev)
          for (let i = lo; i <= hi; i++) next.add(sections[i].id)
          return next
        })
      } else if (e.ctrlKey || e.metaKey) {
        // Toggle — no append
        setSelectedSectionIds((prev) => {
          const next = new Set(prev)
          if (next.has(section.id)) next.delete(section.id)
          else next.add(section.id)
          return next
        })
        lastClickedSectionIdxRef.current = idx
      } else {
        // Plain click — single select + append to editor
        setSelectedSectionIds(new Set([section.id]))
        lastClickedSectionIdxRef.current = idx
        const current = markdownTextRef.current.trimEnd()
        setMarkdownText(current ? `${current}\n\n${section.markdown_text}` : section.markdown_text)
      }
    },
    [sections]
  )

  const handleInsertSelectedSections = useCallback(() => {
    const ordered = sections.filter((s) => selectedSectionIds.has(s.id))
    if (!ordered.length) return
    const joined = ordered.map((s) => s.markdown_text).join('\n\n')
    const current = markdownTextRef.current.trimEnd()
    setMarkdownText(current ? `${current}\n\n${joined}` : joined)
  }, [sections, selectedSectionIds])

  // Navigate PDF pages only — DOCX sections are appended independently
  const goToNext = useCallback(() => {
    if (currentPageIndex < pages.length - 1) handlePageClick(pages[currentPageIndex + 1])
  }, [currentPageIndex, pages, handlePageClick])

  const goToPrev = useCallback(() => {
    if (currentPageIndex > 0) handlePageClick(pages[currentPageIndex - 1])
  }, [currentPageIndex, pages, handlePageClick])

  // Save handler
  const handleSave = useCallback(
    async (patch: Partial<Alignment>) => {
      if (!currentAlignment) return
      setIsSaving(true)
      try {
        const updated = await updateAlignment(currentAlignment.id, {
          markdown_text: markdownText,
          ...patch,
        })
        setCurrentAlignment(updated)
        setAlignments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
        setNotes(updated.notes)
        setLastSaved(Date.now())
      } catch (err) {
        setError(String(err))
      } finally {
        setIsSaving(false)
      }
    },
    [currentAlignment, markdownText]
  )

  // Restore handler
  const handleRestored = useCallback(async () => {
    if (!currentAlignment || !projectId) return
    try {
      const alignmentsData = await fetchAlignments(projectId)
      const updated = alignmentsData.find((a) => a.id === currentAlignment.id) ?? null
      if (updated) {
        setCurrentAlignment(updated)
        setMarkdownText(updated.markdown_text)
        setNotes(updated.notes)
        setAlignments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      }
    } catch (err) {
      setError(String(err))
    }
  }, [currentAlignment, projectId])

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement)?.tagName
      const inInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (document.activeElement as HTMLElement)?.isContentEditable

      // Ctrl+S — save
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        if (currentAlignment) handleSave({ notes })
        return
      }

      // Ctrl+= / Ctrl++ — zoom in
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        setZoom((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 100) / 100))
        return
      }

      // Ctrl+- — zoom out
      if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault()
        setZoom((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 100) / 100))
        return
      }

      // Ctrl+0 — reset zoom
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault()
        setZoom(1)
        return
      }

      if (inInput) return

      if (e.key === 'a' || e.key === 'A') {
        if (currentAlignment) handleSave({ status: 'approved', notes })
      } else if (e.key === 'r' || e.key === 'R') {
        if (currentAlignment) handleSave({ status: 'rejected', notes })
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'ArrowRight') {
        goToNext()
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'ArrowLeft') {
        goToPrev()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [currentAlignment, handleSave, notes, goToNext, goToPrev])

  const selectedPage = pages.find((p) => p.id === selectedPageId)
  const selectedImage =
    selectedPage?.rendered_images.find((img) => img.variant_type === 'original_render') ??
    selectedPage?.rendered_images[0]

  return (
    <div className="fixed inset-0 z-10 bg-white flex flex-col overflow-hidden">
      {/* Minimal header */}
      <header className="flex items-center justify-between px-4 py-2 border-b bg-white shrink-0 text-sm">
        <Link href={`/projects/${projectId}`} className="text-gray-500 hover:text-gray-800">
          ← Back
        </Link>
        <div className="flex items-center gap-4 text-gray-500 text-xs">
          <span>
            Page {currentPageIndex >= 0 ? currentPageIndex + 1 : '–'} / {pages.length}
          </span>
        </div>
        <div className="w-16" />
      </header>

      {/* Main 3-panel body */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Left panel — PDF file selector + page thumbnails */}
        <aside className="w-52 border-r overflow-hidden flex flex-col bg-gray-50 shrink-0">
          <div className="p-2 border-b bg-white space-y-1.5">
            <select
              value={selectedPdfFileId}
              onChange={(e) => setSelectedPdfFileId(e.target.value)}
              className="w-full border rounded px-2 py-1 text-xs"
            >
              {pdfFiles.length === 0 && <option value="">No PDF files</option>}
              {pdfFiles.map((f) => (
                <option key={f.id} value={f.id}>{f.original_filename}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => updateFilter('status', e.target.value)}
              className="w-full border rounded px-2 py-1 text-xs"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s === 'all' ? 'All statuses' : s.replace('_', ' ')}</option>
              ))}
            </select>
            <input
              value={searchText}
              onChange={(e) => updateFilter('search', e.target.value)}
              placeholder="Search markdown…"
              className="w-full border rounded px-2 py-1 text-xs"
            />
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showExcluded}
                onChange={(e) => updateFilter('is_excluded', e.target.checked ? 'true' : 'false')}
                className="rounded"
              />
              <span className="text-xs text-gray-600">Show excluded</span>
            </label>
          </div>
          <div className="flex flex-col gap-1 p-2 overflow-y-auto flex-1">
            {isLoadingPages ? (
              <span className="text-xs text-gray-400 px-1">Loading…</span>
            ) : (
              pages.map((page) => (
                <PageThumbnail
                  key={page.id}
                  page={page}
                  isSelected={selectedPageId === page.id}
                  alignment={alignments.find((a) => a.pdf_page === page.id)}
                  onClick={() => handlePageClick(page)}
                />
              ))
            )}
          </div>
        </aside>

        {/* Center panel — image viewer with zoom */}
        <main className="flex-1 flex flex-col overflow-hidden">
          {/* Nav + zoom bar */}
          <div className="flex items-center justify-between px-3 py-1.5 border-b bg-gray-50 shrink-0 gap-2">
            <button
              onClick={goToPrev}
              disabled={currentPageIndex <= 0}
              className="px-3 py-1 text-sm rounded border bg-white hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              ← Prev
            </button>
            {/* Zoom controls */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => setZoom((z) => Math.max(ZOOM_MIN, Math.round((z - ZOOM_STEP) * 100) / 100))}
                className="w-6 h-6 rounded border bg-white hover:bg-gray-100 text-sm leading-none"
                title="Zoom out (Ctrl+−)"
              >
                −
              </button>
              <button
                onClick={() => setZoom(1)}
                className="px-2 py-0.5 text-xs rounded border bg-white hover:bg-gray-100 min-w-[48px] text-center"
                title="Reset zoom (Ctrl+0)"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                onClick={() => setZoom((z) => Math.min(ZOOM_MAX, Math.round((z + ZOOM_STEP) * 100) / 100))}
                className="w-6 h-6 rounded border bg-white hover:bg-gray-100 text-sm leading-none"
                title="Zoom in (Ctrl+=)"
              >
                +
              </button>
            </div>
            <button
              onClick={goToNext}
              disabled={currentPageIndex < 0 || currentPageIndex >= pages.length - 1}
              className="px-3 py-1 text-sm rounded border bg-white hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next →
            </button>
          </div>

          {/* Image area */}
          <div className="flex-1 overflow-hidden bg-gray-100 p-4">
            {selectedImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selectedImage.image}
                alt={`Page ${selectedPage?.page_number}`}
                style={{ width: `${zoom * 100}%` }}
                className="shadow-md rounded bg-white block mx-auto"
              />
            ) : (
              <div className="flex items-center justify-center h-full text-gray-400 text-sm">
                {selectedPage ? 'No rendered image available' : 'Select a page from the left panel'}
              </div>
            )}
          </div>
        </main>

        {/* Right panel — toolbar + DOCX sections */}
        <aside className="w-[480px] border-l flex flex-col overflow-hidden bg-white shrink-0">
          {/* Top toolbar — notes / save / revisions / shortcuts / guidelines popups */}
          <RightPanelToolbar
            alignment={currentAlignment}
            onSave={handleSave}
            isSaving={isSaving}
            notes={notes}
            onNotesChange={setNotes}
            lastSaved={lastSaved}
            onRestored={handleRestored}
            activeSpec={activeSpec}
          />

          {/* DOCX file selector */}
          <div className="p-2 border-b bg-gray-50 flex items-center gap-2 shrink-0">
            <select
              value={selectedDocxFileId}
              onChange={(e) => setSelectedDocxFileId(e.target.value)}
              className="flex-1 border rounded px-2 py-1 text-xs"
            >
              {docxFiles.length === 0 && <option value="">No DOCX files</option>}
              {docxFiles.map((f) => (
                <option key={f.id} value={f.id}>{f.original_filename}</option>
              ))}
            </select>
            {selectedSectionIds.size > 0 && (
              <button
                onClick={handleInsertSelectedSections}
                className="shrink-0 px-2 py-1 text-xs rounded bg-blue-600 text-white hover:bg-blue-700"
              >
                Insert {selectedSectionIds.size}
              </button>
            )}
          </div>

          {/* Multi-select count bar */}
          {selectedSectionIds.size > 1 && (
            <div className="px-3 py-1 text-xs text-blue-600 bg-blue-50 border-b flex items-center justify-between shrink-0">
              <span>{selectedSectionIds.size} sections selected</span>
              <button
                onClick={() => setSelectedSectionIds(new Set())}
                className="text-blue-400 hover:text-blue-700"
              >
                Clear
              </button>
            </div>
          )}

          {/* Section list — fills remaining space */}
          <div className="flex-1 overflow-y-auto select-none min-h-0">
            {isLoadingSections ? (
              <div className="p-2 text-xs text-gray-400">Loading sections…</div>
            ) : sections.length === 0 ? (
              <div className="p-2 text-xs text-gray-400">
                {selectedDocxFileId ? 'No sections found' : 'Select a DOCX file above'}
              </div>
            ) : (
              sections.map((section, idx) => {
                const isSelected = selectedSectionIds.has(section.id)
                return (
                  <button
                    key={section.id}
                    onClick={(e) => handleSectionClick(section, idx, e)}
                    className={`w-full text-left px-3 py-2 text-xs border-b transition-colors ${
                      isSelected
                        ? 'bg-blue-50 border-l-2 border-l-blue-500 hover:bg-blue-100'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className={`shrink-0 ${isSelected ? 'text-blue-500' : 'text-gray-400'}`}>
                        {idx + 1}.
                      </span>
                      <span className={`font-medium truncate ${isSelected ? 'text-blue-800' : 'text-gray-800'}`}>
                        {section.heading || section.markdown_text.slice(0, 60) || '(empty)'}
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {/* Footer hint */}
          {sections.length > 0 && (
            <div className="px-3 py-1 text-xs text-gray-400 border-t bg-gray-50 shrink-0">
              Click to insert · Ctrl+click to toggle · Shift+click to range select
            </div>
          )}
        </aside>
      </div>

      {/* Bottom markdown editor panel — full width, resizable */}
      <div
        className="shrink-0 border-t bg-white flex flex-col"
        style={{ height: isEditorCollapsed ? EDITOR_COLLAPSED_HEIGHT : editorHeight }}
      >
        {/* Drag-to-resize handle */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize editor panel"
          tabIndex={0}
          className="h-1.5 bg-gray-200 hover:bg-blue-400 focus:bg-blue-400 cursor-row-resize shrink-0 transition-colors select-none outline-none"
          onMouseDown={handleResizeMouseDown}
          onKeyDown={handleResizeKeyDown}
        />

        {/* Toolbar header */}
        <div
          role="toolbar"
          aria-label="Markdown formatting"
          className="flex items-center justify-between px-3 py-1 border-b bg-gray-50 shrink-0 gap-2 text-xs select-none"
        >
          <div className="flex items-center gap-0.5">
            <span className="font-semibold text-gray-600 mr-2 text-xs">Markdown Editor</span>
            <button
              title="Fill the editor with the OCR text of the current page"
              aria-label="Fill editor with OCR of current page"
              onClick={handleRunOcr}
              disabled={isOcrRunning || !selectedPage}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
            >
              {isOcrRunning ? (
                <>
                  <span className="inline-block w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  OCR…
                </>
              ) : (
                'OCR'
              )}
            </button>
            <span aria-hidden="true" className="text-gray-300 mx-1">|</span>
            <button
              title="Bold" aria-label="Bold"
              onClick={() => insertMarkdown('**', '**', 'bold text')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 font-bold text-gray-700"
            >B</button>
            <button
              title="Italic" aria-label="Italic"
              onClick={() => insertMarkdown('*', '*', 'italic text')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 italic text-gray-700"
            >I</button>
            <button
              title="Strikethrough" aria-label="Strikethrough"
              onClick={() => insertMarkdown('~~', '~~', 'text')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 line-through text-gray-700"
            >S</button>
            <span aria-hidden="true" className="text-gray-300 mx-1">|</span>
            <button
              title="Heading 1" aria-label="Heading 1"
              onClick={() => insertLinePrefix('# ')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700 font-semibold"
            >H1</button>
            <button
              title="Heading 2" aria-label="Heading 2"
              onClick={() => insertLinePrefix('## ')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700 font-semibold"
            >H2</button>
            <button
              title="Heading 3" aria-label="Heading 3"
              onClick={() => insertLinePrefix('### ')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700 font-semibold"
            >H3</button>
            <span aria-hidden="true" className="text-gray-300 mx-1">|</span>
            <button
              title="Bullet list" aria-label="Bullet list"
              onClick={() => insertLinePrefix('- ')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700"
            >• List</button>
            <button
              title="Numbered list" aria-label="Numbered list"
              onClick={() => insertLinePrefix('1. ')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700"
            >1. List</button>
            <span aria-hidden="true" className="text-gray-300 mx-1">|</span>
            <button
              title="Inline code" aria-label="Inline code"
              onClick={() => insertMarkdown('`', '`', 'code')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 font-mono text-gray-700"
            >`code`</button>
            <button
              title="Code block" aria-label="Code block"
              onClick={() => insertMarkdown('\n```\n', '\n```\n', 'code here')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 font-mono text-gray-700"
            >```</button>
            <span aria-hidden="true" className="text-gray-300 mx-1">|</span>
            <button
              title="Blockquote" aria-label="Blockquote"
              onClick={() => insertLinePrefix('> ')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700"
            >&gt; Quote</button>
            <button
              title="Horizontal rule" aria-label="Horizontal rule"
              onClick={() => insertMarkdown('\n---\n', '', '')}
              className="px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700"
            >—</button>
            <span aria-hidden="true" className="text-gray-300 mx-1">|</span>
            <button
              title={editorDirection === 'ltr' ? 'Switch to RTL' : 'Switch to LTR'}
              aria-label={editorDirection === 'ltr' ? 'Switch to right-to-left' : 'Switch to left-to-right'}
              onClick={() => setEditorDirection((d) => (d === 'ltr' ? 'rtl' : 'ltr'))}
              className={`px-1.5 py-0.5 rounded hover:bg-gray-200 text-gray-700 font-mono ${editorDirection === 'rtl' ? 'bg-blue-100 text-blue-700' : ''}`}
            >
              {editorDirection === 'ltr' ? 'LTR' : 'RTL'}
            </button>
          </div>
          <button
            title={isEditorCollapsed ? 'Expand editor' : 'Collapse editor'}
            aria-label={isEditorCollapsed ? 'Expand editor' : 'Collapse editor'}
            aria-expanded={!isEditorCollapsed}
            onClick={() => {
              setIsEditorCollapsed((v) => {
                if (!v) editorViewRef.current = null
                return !v
              })
            }}
            className="px-2 py-0.5 rounded hover:bg-gray-200 text-gray-500 text-xs"
          >
            {isEditorCollapsed ? '▲' : '▼'}
          </button>
        </div>

        {/* Editor body */}
        {!isEditorCollapsed && (
          <div className="flex flex-col flex-1 overflow-hidden min-h-0 p-2">
            <MarkdownEditor
              value={markdownText}
              onChange={setMarkdownText}
              onEditorReady={(view) => { editorViewRef.current = view }}
              direction={editorDirection}
            />
          </div>
        )}
      </div>

      {/* Error toast */}
      {error && (
        <div className="fixed bottom-4 right-4 bg-red-600 text-white text-sm px-4 py-2 rounded shadow-lg z-50">
          {error}
          <button onClick={() => setError(null)} className="ml-3 font-bold">×</button>
        </div>
      )}
    </div>
  )
}
