'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'next/navigation'
import {
  listDatasetVersions,
  createDatasetVersion,
  triggerExport,
  listExports,
  getExportDownloadUrl,
} from '@/lib/api'
import type { DatasetVersion, ExportJob, ExportFormat, DatasetVersionStatistics } from '@/lib/types'
import ConfirmDialog from '@/components/ConfirmDialog'

const EXPORT_FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'simple_jsonl', label: 'Simple JSONL' },
  { value: 'prompt_answer_jsonl', label: 'Prompt/Answer JSONL' },
  { value: 'conversation_jsonl', label: 'Conversation JSONL' },
  { value: 'full_json', label: 'Full JSON' },
]

const ALIGNMENT_STATUSES = ['approved', 'reviewed', 'needs_review', 'auto_aligned', 'raw']

function StatsBadge({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${color}`}>
      {label}: {count}
    </span>
  )
}

function ExportJobRow({ job, downloadUrl }: { job: ExportJob; downloadUrl: string }) {
  const statusColors: Record<string, string> = {
    pending: 'text-yellow-600',
    running: 'text-blue-600',
    completed: 'text-green-600',
    failed: 'text-red-600',
  }

  const statusIcons: Record<string, string> = {
    pending: '⏳',
    running: '🔄',
    completed: '✓',
    failed: '✗',
  }

  return (
    <div className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded border border-gray-200">
      <div className="flex items-center gap-3">
        <span className="text-xs font-mono text-gray-500">{job.export_format}</span>
        <span className={`text-xs font-medium ${statusColors[job.status] ?? 'text-gray-600'}`}>
          {statusIcons[job.status] ?? ''} {job.status}
        </span>
        <span className="text-xs text-gray-400">
          {new Date(job.created_at).toLocaleString()}
        </span>
      </div>
      {job.status === 'completed' && (
        <a
          href={downloadUrl}
          className="text-xs px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700"
        >
          Download
        </a>
      )}
      {job.status === 'failed' && job.error_message && (
        <span className="text-xs text-red-500 truncate max-w-xs" title={job.error_message}>
          {job.error_message}
        </span>
      )}
    </div>
  )
}

function VersionCard({
  version,
}: {
  version: DatasetVersion
  projectId: string
}) {
  const [exports, setExports] = useState<ExportJob[]>([])
  const [exportsOpen, setExportsOpen] = useState(false)
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('simple_jsonl')
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)

  const loadExports = useCallback(async () => {
    try {
      const data = await listExports(version.id)
      setExports(data)
    } catch {
      // ignore
    }
  }, [version.id])

  useEffect(() => {
    if (exportsOpen) loadExports()
  }, [exportsOpen, loadExports])

  const doExport = async () => {
    setExporting(true)
    setError('')
    try {
      await triggerExport(version.id, selectedFormat)
      await loadExports()
      setExportsOpen(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  const handleExport = () => setConfirmOpen(true)

  const stats = version.statistics as DatasetVersionStatistics | undefined

  return (
    <div className="border border-gray-200 rounded-lg p-4 space-y-3">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-medium text-gray-900">{version.name}</h3>
          {version.description && (
            <p className="text-sm text-gray-500 mt-0.5">{version.description}</p>
          )}
          <p className="text-xs text-gray-400 mt-0.5">
            {new Date(version.created_at).toLocaleString()}
          </p>
        </div>
        <span
          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            version.status === 'ready'
              ? 'bg-green-100 text-green-700'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {version.status}
        </span>
      </div>

      {stats && typeof stats.number_of_examples === 'number' && (
        <div className="flex flex-wrap gap-1.5">
          <StatsBadge label="Total" count={stats.number_of_examples} color="bg-gray-100 text-gray-700" />
          <StatsBadge label="Train" count={stats.train_count} color="bg-blue-100 text-blue-700" />
          <StatsBadge label="Val" count={stats.validation_count} color="bg-purple-100 text-purple-700" />
          <StatsBadge label="Test" count={stats.test_count} color="bg-orange-100 text-orange-700" />
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <select
          value={selectedFormat}
          onChange={(e) => setSelectedFormat(e.target.value as ExportFormat)}
          className="text-sm border border-gray-300 rounded px-2 py-1"
        >
          {EXPORT_FORMATS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <button
          onClick={handleExport}
          disabled={exporting}
          className="text-sm px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
        >
          {exporting ? 'Exporting…' : 'Export'}
        </button>
        <button
          onClick={() => {
            setExportsOpen((v) => !v)
            if (!exportsOpen) loadExports()
          }}
          className="text-sm px-3 py-1 border border-gray-300 rounded hover:bg-gray-50"
        >
          {exportsOpen ? 'Hide Exports' : 'Show Exports'}
        </button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {exportsOpen && (
        <div className="space-y-1.5 pt-1">
          {exports.length === 0 ? (
            <p className="text-sm text-gray-400">No exports yet.</p>
          ) : (
            exports.map((job) => (
              <ExportJobRow
                key={job.id}
                job={job}
                downloadUrl={getExportDownloadUrl(job.id)}
              />
            ))
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Export Dataset Version"
        message={`Export "${version.name}" as ${selectedFormat}? This will queue a new export job.`}
        confirmLabel="Export"
        onConfirm={() => { setConfirmOpen(false); doExport() }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}

function CreateVersionForm({
  projectId,
  onCreated,
  onCancel,
}: {
  projectId: string
  onCreated: () => void
  onCancel: () => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [annotationSpec, setAnnotationSpec] = useState('1.0')
  const [includeStatuses, setIncludeStatuses] = useState(['approved'])
  const [imageVariant, setImageVariant] = useState('cropped')
  const [splitStrategy, setSplitStrategy] = useState<'simple_ratio' | 'by_document'>('simple_ratio')
  const [trainRatio, setTrainRatio] = useState(0.8)
  const [validationRatio, setValidationRatio] = useState(0.1)
  const [testRatio, setTestRatio] = useState(0.1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const toggleStatus = (s: string) => {
    setIncludeStatuses((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Name is required')
      return
    }
    const sum = trainRatio + validationRatio + testRatio
    if (Math.abs(sum - 1.0) > 0.001) {
      setError(`Ratios must sum to 1.0 (currently ${sum.toFixed(3)})`)
      return
    }
    setLoading(true)
    setError('')
    try {
      await createDatasetVersion(projectId, {
        name,
        description,
        annotation_spec_version: annotationSpec,
        include_statuses: includeStatuses,
        image_variant_preference: imageVariant,
        split_strategy: splitStrategy,
        train_ratio: trainRatio,
        validation_ratio: validationRatio,
        test_ratio: testRatio,
      })
      onCreated()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create version')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="border border-indigo-200 rounded-lg p-4 bg-indigo-50 space-y-4">
      <h3 className="font-medium text-gray-900">Create Dataset Version</h3>

      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
            placeholder="v1.0"
          />
        </div>

        <div className="col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Annotation Spec</label>
          <input
            value={annotationSpec}
            onChange={(e) => setAnnotationSpec(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Image Variant Preference</label>
          <select
            value={imageVariant}
            onChange={(e) => setImageVariant(e.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
          >
            <option value="cropped">Cropped first</option>
            <option value="original_render">Original render</option>
            <option value="deskewed">Deskewed</option>
            <option value="binarized">Binarized</option>
          </select>
        </div>

        <div className="col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-2">Include Statuses</label>
          <div className="flex flex-wrap gap-2">
            {ALIGNMENT_STATUSES.map((s) => (
              <label key={s} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStatuses.includes(s)}
                  onChange={() => toggleStatus(s)}
                  className="rounded"
                />
                <span className="text-sm text-gray-700 capitalize">{s.replace('_', ' ')}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Split Strategy</label>
          <select
            value={splitStrategy}
            onChange={(e) => setSplitStrategy(e.target.value as 'simple_ratio' | 'by_document')}
            className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
          >
            <option value="simple_ratio">Simple ratio</option>
            <option value="by_document">By document</option>
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Train</label>
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={trainRatio}
              onChange={(e) => setTrainRatio(parseFloat(e.target.value))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Validation</label>
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={validationRatio}
              onChange={(e) => setValidationRatio(parseFloat(e.target.value))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Test</label>
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={testRatio}
              onChange={(e) => setTestRatio(parseFloat(e.target.value))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm"
            />
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? 'Creating…' : 'Create Version'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 border border-gray-300 text-sm rounded hover:bg-gray-50"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function DatasetPage() {
  const params = useParams()
  const projectId = params.projectId as string

  const [versions, setVersions] = useState<DatasetVersion[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [error, setError] = useState('')

  const loadVersions = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await listDatasetVersions(projectId)
      setVersions(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load versions')
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    loadVersions()
  }, [loadVersions])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Dataset Versions</h2>
        <button
          onClick={() => setShowCreateForm(true)}
          className="px-4 py-2 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700"
        >
          + Create Version
        </button>
      </div>

      {showCreateForm && (
        <CreateVersionForm
          projectId={projectId}
          onCreated={() => {
            setShowCreateForm(false)
            loadVersions()
          }}
          onCancel={() => setShowCreateForm(false)}
        />
      )}

      {error && (
        <div className="p-3 bg-red-50 text-red-700 rounded border border-red-200 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : versions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4">
          <div className="bg-white border border-gray-200 rounded-xl p-10 max-w-md w-full text-center shadow-sm space-y-4">
            <div className="text-5xl">🗂️</div>
            <h3 className="text-lg font-semibold text-gray-900">No dataset versions yet</h3>
            <p className="text-sm text-gray-500">
              Create a version to package your approved alignments into training examples.
            </p>
            <button
              onClick={() => setShowCreateForm(true)}
              className="mt-2 px-5 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Create Version
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {versions.map((v) => (
            <VersionCard key={v.id} version={v} projectId={projectId} />
          ))}
        </div>
      )}
    </div>
  )
}
