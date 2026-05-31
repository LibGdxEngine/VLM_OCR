'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import type { DatasetVersion, PredictionResult } from '@/lib/types'
import { listDatasetVersions, importPredictions, listPredictions } from '@/lib/api'

export default function PredictionsPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const [versions, setVersions] = useState<DatasetVersion[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState('')
  const [predictions, setPredictions] = useState<PredictionResult[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [modelName, setModelName] = useState('')
  const [runName, setRunName] = useState('')
  const [uploading, setUploading] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!projectId) return
    listDatasetVersions(projectId)
      .then((v) => {
        setVersions(v)
        if (v.length > 0) setSelectedVersionId(v[0].id)
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false))
  }, [projectId])

  useEffect(() => {
    if (!selectedVersionId) return
    listPredictions(selectedVersionId)
      .then(setPredictions)
      .catch((e) => setError(String(e)))
  }, [selectedVersionId])

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file || !selectedVersionId) return
    setUploading(true)
    setImportResult(null)
    setError(null)
    try {
      const result = await importPredictions(selectedVersionId, file, modelName, runName)
      setImportResult(result)
      const preds = await listPredictions(selectedVersionId)
      setPredictions(preds)
    } catch (e) { setError(String(e)) }
    finally { setUploading(false) }
  }

  if (loading) return <p className="text-gray-500">Loading...</p>

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4">Model Predictions</h2>

      {error && <p className="text-red-600 mb-3">{error}</p>}

      <div className="mb-6 border rounded-lg p-4 bg-gray-50">
        <h3 className="font-medium mb-3">Import Predictions</h3>
        <form onSubmit={handleUpload} className="space-y-3">
          <div>
            <label className="block text-sm font-medium mb-1">Dataset Version</label>
            <select
              className="border rounded px-2 py-1.5 text-sm"
              value={selectedVersionId}
              onChange={(e) => setSelectedVersionId(e.target.value)}
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Model Name (optional)</label>
              <input className="w-full border rounded px-2 py-1.5 text-sm" value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder="e.g. my-finetuned-model" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Run Name (optional)</label>
              <input className="w-full border rounded px-2 py-1.5 text-sm" value={runName} onChange={(e) => setRunName(e.target.value)} placeholder="e.g. run-2024-01" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">JSONL File</label>
            <input type="file" accept=".jsonl,.json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
            <p className="text-xs text-gray-400 mt-0.5">Each line: {`{"image": "...", "prediction": "..."}`}</p>
          </div>
          <button type="submit" disabled={!file || uploading} className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50">
            {uploading ? 'Importing...' : 'Import'}
          </button>
        </form>

        {importResult && (
          <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded text-sm">
            Imported: {importResult.imported}, Skipped: {importResult.skipped}
            {importResult.errors.length > 0 && (
              <ul className="mt-1 text-red-600">{importResult.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}</ul>
            )}
          </div>
        )}
      </div>

      {predictions.length === 0 ? (
        <p className="text-gray-400 text-sm">No predictions imported yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-4 font-medium">Model</th>
                <th className="py-2 pr-4 font-medium">Run</th>
                <th className="py-2 pr-4 font-medium">Training Example</th>
                <th className="py-2 font-medium w-1/2">Prediction</th>
              </tr>
            </thead>
            <tbody>
              {predictions.map((pred) => (
                <tr key={pred.id} className="border-b align-top">
                  <td className="py-2 pr-4 text-gray-500">{pred.model_name || '—'}</td>
                  <td className="py-2 pr-4 text-gray-500">{pred.run_name || '—'}</td>
                  <td className="py-2 pr-4 text-xs text-gray-400">{pred.training_example ?? '—'}</td>
                  <td className="py-2">
                    <pre className="whitespace-pre-wrap text-xs font-mono bg-blue-50 p-2 rounded max-h-32 overflow-y-auto">
                      {pred.prediction_text}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
