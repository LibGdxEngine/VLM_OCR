'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import type { AnnotationSpec } from '@/lib/types'
import { listAnnotationSpecs, createAnnotationSpec, updateAnnotationSpec, deleteAnnotationSpec, setActiveSpec } from '@/lib/api'

export default function GuidelinesPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const [specs, setSpecs] = useState<AnnotationSpec[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingSpec, setEditingSpec] = useState<AnnotationSpec | null>(null)
  const [form, setForm] = useState({ name: '', version: '1.0', content_markdown: '' })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    listAnnotationSpecs(projectId)
      .then((data) => { if (!cancelled) setSpecs(data) })
      .catch((e) => { if (!cancelled) setError(String(e)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [projectId])

  const loadSpecs = () => {
    if (!projectId) return
    listAnnotationSpecs(projectId)
      .then(setSpecs)
      .catch((e) => setError(String(e)))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      if (editingSpec) {
        await updateAnnotationSpec(editingSpec.id, form)
      } else {
        await createAnnotationSpec(projectId, form)
      }
      setForm({ name: '', version: '1.0', content_markdown: '' })
      setShowForm(false)
      setEditingSpec(null)
      loadSpecs()
    } catch (e) { setError(String(e)) }
    finally { setSubmitting(false) }
  }

  const handleSetActive = async (spec: AnnotationSpec) => {
    try {
      await setActiveSpec(spec.id)
      loadSpecs()
    } catch (e) { setError(String(e)) }
  }

  const handleDelete = async (spec: AnnotationSpec) => {
    if (!confirm('Delete this guideline?')) return
    try {
      await deleteAnnotationSpec(spec.id)
      loadSpecs()
    } catch (e) { setError(String(e)) }
  }

  const handleEdit = (spec: AnnotationSpec) => {
    setEditingSpec(spec)
    setForm({ name: spec.name, version: spec.version, content_markdown: spec.content_markdown })
    setShowForm(true)
  }

  if (loading) return <p className="text-gray-500">Loading guidelines...</p>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Annotation Guidelines</h2>
        <button
          onClick={() => { setShowForm(true); setEditingSpec(null); setForm({ name: '', version: '1.0', content_markdown: '' }) }}
          className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700"
        >
          New Guideline
        </button>
      </div>

      {error && <p className="text-red-600 mb-3">{error}</p>}

      {showForm && (
        <form onSubmit={handleSubmit} className="mb-6 border rounded-lg p-4 bg-gray-50">
          <h3 className="font-medium mb-3">{editingSpec ? 'Edit Guideline' : 'New Guideline'}</h3>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="block text-sm font-medium mb-1">Name</label>
              <input
                className="w-full border rounded px-2 py-1.5 text-sm"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Version</label>
              <input
                className="w-full border rounded px-2 py-1.5 text-sm"
                value={form.version}
                onChange={(e) => setForm((f) => ({ ...f, version: e.target.value }))}
              />
            </div>
          </div>
          <div className="mb-3">
            <label className="block text-sm font-medium mb-1">Content (Markdown)</label>
            <textarea
              className="w-full border rounded px-2 py-1.5 text-sm font-mono"
              rows={8}
              value={form.content_markdown}
              onChange={(e) => setForm((f) => ({ ...f, content_markdown: e.target.value }))}
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={submitting} className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50">
              {submitting ? 'Saving...' : 'Save'}
            </button>
            <button type="button" onClick={() => { setShowForm(false); setEditingSpec(null) }} className="px-3 py-1.5 text-sm border rounded hover:bg-gray-100">
              Cancel
            </button>
          </div>
        </form>
      )}

      {specs.length === 0 ? (
        <p className="text-gray-400 text-sm">No annotation guidelines yet.</p>
      ) : (
        <div className="space-y-3">
          {specs.map((spec) => (
            <div key={spec.id} className="border rounded-lg p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{spec.name}</span>
                    <span className="text-xs text-gray-500">v{spec.version}</span>
                    {spec.is_active && (
                      <span className="px-1.5 py-0.5 text-xs bg-green-100 text-green-800 rounded">Active</span>
                    )}
                  </div>
                  {spec.content_markdown && (
                    <p className="text-sm text-gray-500 mt-1 line-clamp-2">{spec.content_markdown.slice(0, 100)}...</p>
                  )}
                </div>
                <div className="flex gap-2 ml-4">
                  {!spec.is_active && (
                    <button onClick={() => handleSetActive(spec)} className="px-2 py-1 text-xs border rounded hover:bg-gray-50">
                      Set Active
                    </button>
                  )}
                  <button onClick={() => handleEdit(spec)} className="px-2 py-1 text-xs border rounded hover:bg-gray-50">
                    Edit
                  </button>
                  <button onClick={() => handleDelete(spec)} className="px-2 py-1 text-xs border border-red-200 text-red-600 rounded hover:bg-red-50">
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
