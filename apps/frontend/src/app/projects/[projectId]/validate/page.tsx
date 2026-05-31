'use client'

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { validateDataset } from '@/lib/api'
import type { ValidationIssue, ValidationReport } from '@/lib/types'

function SummaryCard({
  label,
  value,
  color,
}: {
  label: string
  value: number
  color: 'gray' | 'green' | 'yellow' | 'red'
}) {
  const styles: Record<string, string> = {
    gray: 'bg-gray-50 border-gray-200 text-gray-700',
    green: 'bg-green-50 border-green-200 text-green-700',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700',
    red: 'bg-red-50 border-red-200 text-red-700',
  }
  return (
    <div className={`rounded-lg border p-4 text-center ${styles[color]}`}>
      <p className="text-3xl font-bold">{value}</p>
      <p className="text-sm mt-1">{label}</p>
    </div>
  )
}

function IssueTable({
  title,
  issues,
  rowHover,
}: {
  title: string
  issues: ValidationIssue[]
  rowHover: string
}) {
  if (issues.length === 0) return null
  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-gray-700 mb-2">{title}</h3>
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-sm border-collapse bg-white">
          <thead>
            <tr className="bg-gray-50 border-b text-left">
              <th className="px-4 py-2.5 font-medium text-gray-600 w-32">Alignment ID</th>
              <th className="px-4 py-2.5 font-medium text-gray-600 w-48">Type</th>
              <th className="px-4 py-2.5 font-medium text-gray-600">Message</th>
            </tr>
          </thead>
          <tbody>
            {issues.map((issue, i) => (
              <tr key={`${issue.alignment_id}-${issue.type}-${i}`} className={`border-b last:border-0 ${rowHover}`}>
                <td className="px-4 py-2 font-mono text-xs text-gray-500">
                  {issue.alignment_id.slice(0, 8)}&hellip;
                </td>
                <td className="px-4 py-2 text-xs font-medium text-gray-700">{issue.type}</td>
                <td className="px-4 py-2 text-xs text-gray-600">{issue.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function ValidatePage({ params }: { params: { projectId: string } }) {
  const { projectId } = params
  const [report, setReport] = useState<ValidationReport | null>(null)

  const { mutate: runValidation, isPending, isError, error } = useMutation({
    mutationFn: () => validateDataset(projectId),
    onSuccess: (data) => setReport(data),
  })

  return (
    <div>
      <div className="flex items-start justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Dataset Validation</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Checks all approved alignments for image presence, text quality, and OCR confidence.
          </p>
        </div>
        <button
          onClick={() => runValidation()}
          disabled={isPending}
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isPending ? 'Validating…' : 'Validate Dataset'}
        </button>
      </div>

      {isError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-red-700 text-sm">
          {error instanceof Error ? error.message : 'Validation failed. Please try again.'}
        </div>
      )}

      {report === null && !isPending && (
        <p className="text-sm text-gray-400 mt-12 text-center">
          Click &ldquo;Validate Dataset&rdquo; to run checks on approved alignments.
        </p>
      )}

      {isPending && (
        <p className="text-sm text-gray-400 mt-12 text-center">Running validation checks…</p>
      )}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 mb-2">
            <SummaryCard label="Total Alignments" value={report.total_alignments} color="gray" />
            <SummaryCard label="Valid" value={report.valid_examples} color="green" />
            <SummaryCard label="Warnings" value={report.warnings.length} color="yellow" />
            <SummaryCard label="Errors" value={report.errors.length} color="red" />
          </div>

          {report.errors.length === 0 && report.warnings.length === 0 && (
            <div className="mt-6 p-4 bg-green-50 border border-green-200 rounded-md text-green-700 text-sm text-center">
              All {report.valid_examples} approved alignments passed validation.
            </div>
          )}

          <IssueTable title="Errors" issues={report.errors} rowHover="hover:bg-red-50" />
          <IssueTable title="Warnings" issues={report.warnings} rowHover="hover:bg-yellow-50" />
        </>
      )}
    </div>
  )
}
