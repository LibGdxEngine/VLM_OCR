'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import type { DatasetVersion, EvaluationSummary, PredictionResult } from '@/lib/types'
import { listDatasetVersions, evaluatePredictions, getEvaluationSummary, listPredictions } from '@/lib/api'

function pct(v: number) {
  return (v * 100).toFixed(1) + '%'
}

function StatCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className={`rounded-lg border p-4 ${color ?? 'bg-white'}`}>
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </div>
  )
}

export default function EvaluatePage() {
  const { projectId } = useParams<{ projectId: string }>()
  const [versions, setVersions] = useState<DatasetVersion[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState('')
  const [summary, setSummary] = useState<EvaluationSummary | null>(null)
  const [predictions, setPredictions] = useState<PredictionResult[]>([])
  const [running, setRunning] = useState(false)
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
    setSummary(null)
    setPredictions([])
    setError(null)

    getEvaluationSummary(selectedVersionId)
      .then(setSummary)
      .catch((e) => { if (!String(e).startsWith('404 ')) setError(String(e)) })

    listPredictions(selectedVersionId)
      .then(setPredictions)
      .catch((e) => setError(String(e)))
  }, [selectedVersionId])

  const handleEvaluate = async () => {
    if (!selectedVersionId) return
    setRunning(true)
    setError(null)
    try {
      const result = await evaluatePredictions(selectedVersionId)
      setSummary(result)
      const preds = await listPredictions(selectedVersionId)
      setPredictions(preds)
    } catch (e) {
      setError(String(e))
    } finally {
      setRunning(false)
    }
  }

  const sortedPredictions = useMemo(
    () => [...predictions].filter((p) => p.cer !== null).sort((a, b) => (b.cer ?? 0) - (a.cer ?? 0)),
    [predictions]
  )

  if (loading) return <p className="text-gray-500">Loading...</p>

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4">Evaluation Dashboard</h2>

      {error && <p className="text-red-600 mb-3 text-sm">{error}</p>}

      {versions.length === 0 && (
        <p className="text-gray-400 text-sm mb-4">No dataset versions found. Create one on the Dataset tab first.</p>
      )}

      <div className="flex items-end gap-3 mb-6">
        <div>
          <label className="block text-sm font-medium mb-1">Dataset Version</label>
          <select
            className="border rounded px-2 py-1.5 text-sm"
            value={selectedVersionId}
            onChange={(e) => setSelectedVersionId(e.target.value)}
            disabled={versions.length === 0}
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
        <button
          onClick={handleEvaluate}
          disabled={!selectedVersionId || running}
          className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
        >
          {running ? 'Running…' : 'Run Evaluation'}
        </button>
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <StatCard label="Avg CER" value={pct(summary.avg_cer)} color="bg-orange-50 border-orange-200" />
            <StatCard label="Avg WER" value={pct(summary.avg_wer)} color="bg-yellow-50 border-yellow-200" />
            <StatCard label="Exact Match" value={pct(summary.exact_match_rate)} color="bg-green-50 border-green-200" />
            <StatCard label="Total Evaluated" value={String(summary.total_evaluated)} />
          </div>

          <h3 className="font-medium text-sm mb-2 text-gray-700">Worst Examples (by CER)</h3>
          <div className="space-y-3 mb-6">
            {summary.worst_examples.map((ex) => (
              <div key={ex.id} className="border rounded-lg p-3 bg-red-50 border-red-200 text-xs">
                <div className="flex gap-4 mb-2 text-gray-600 font-medium">
                  <span>CER: {pct(ex.cer)}</span>
                  <span>WER: {pct(ex.wer)}</span>
                  <span>Exact: {ex.exact_match ? 'Yes' : 'No'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-gray-500 mb-0.5">Target</p>
                    <pre className="whitespace-pre-wrap font-mono bg-white border rounded p-2 max-h-24 overflow-y-auto">{ex.target_snippet}</pre>
                  </div>
                  <div>
                    <p className="text-gray-500 mb-0.5">Prediction</p>
                    <pre className="whitespace-pre-wrap font-mono bg-white border rounded p-2 max-h-24 overflow-y-auto">{ex.prediction_snippet}</pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {sortedPredictions.length > 0 && (
        <>
          <h3 className="font-medium text-sm mb-2 text-gray-700">All Predictions (sorted by CER, worst first)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b bg-gray-50 text-left">
                  <th className="py-2 px-3 font-medium w-8">#</th>
                  <th className="py-2 px-3 font-medium">CER</th>
                  <th className="py-2 px-3 font-medium">WER</th>
                  <th className="py-2 px-3 font-medium">Exact</th>
                  <th className="py-2 px-3 font-medium w-5/12">Target</th>
                  <th className="py-2 px-3 font-medium w-5/12">Prediction</th>
                </tr>
              </thead>
              <tbody>
                {sortedPredictions.map((pred, i) => (
                  <tr key={pred.id} className="border-b align-top hover:bg-gray-50">
                    <td className="py-2 px-3 text-gray-400">{i + 1}</td>
                    <td className="py-2 px-3 font-medium text-orange-700">
                      {pred.cer !== null ? pct(pred.cer) : '—'}
                    </td>
                    <td className="py-2 px-3 text-gray-600">
                      {pred.wer !== null ? pct(pred.wer) : '—'}
                    </td>
                    <td className="py-2 px-3">
                      {pred.exact_match === null ? '—' : pred.exact_match ? (
                        <span className="text-green-700">Yes</span>
                      ) : (
                        <span className="text-red-600">No</span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <pre className="whitespace-pre-wrap font-mono bg-blue-50 rounded p-1.5 max-h-28 overflow-y-auto">
                        {pred.target_markdown ? pred.target_markdown.slice(0, 300) : '—'}
                      </pre>
                    </td>
                    <td className="py-2 px-3">
                      <pre className="whitespace-pre-wrap font-mono bg-gray-50 rounded p-1.5 max-h-28 overflow-y-auto">
                        {pred.prediction_text.slice(0, 300)}
                      </pre>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {!summary && sortedPredictions.length === 0 && predictions.length > 0 && (
        <p className="text-gray-400 text-sm">
          {predictions.length} prediction(s) imported. Click <strong>Run Evaluation</strong> to compute CER/WER scores.
        </p>
      )}

      {predictions.length === 0 && !running && (
        <p className="text-gray-400 text-sm">No predictions imported for this version yet. Go to the Predictions tab to import them.</p>
      )}
    </div>
  )
}
