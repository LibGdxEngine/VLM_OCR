'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import type { ProjectDashboard } from '@/lib/types'
import { getProjectDashboard } from '@/lib/api'

function StatCard({ label, value, color = 'gray' }: { label: string; value: number; color?: string }) {
  const colorClasses: Record<string, string> = {
    gray: 'bg-white border-gray-200',
    green: 'bg-green-50 border-green-200',
    red: 'bg-red-50 border-red-200',
    yellow: 'bg-yellow-50 border-yellow-200',
    blue: 'bg-blue-50 border-blue-200',
  }
  return (
    <div className={`rounded-lg border p-4 ${colorClasses[color] ?? colorClasses.gray}`}>
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-2xl font-bold mt-1">{value.toLocaleString()}</p>
    </div>
  )
}

function SectionHeading({ title }: { title: string }) {
  return (
    <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mt-6 mb-3">
      {title}
    </h3>
  )
}

export default function DashboardPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const [stats, setStats] = useState<ProjectDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!projectId) return
    getProjectDashboard(projectId)
      .then(setStats)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false))
  }, [projectId])

  if (loading) return <p className="text-gray-500">Loading dashboard...</p>
  if (error) return <p className="text-red-600">{error}</p>
  if (!stats) return null

  const approvalRate =
    stats.total_alignments > 0
      ? Math.round((stats.approved_count / stats.total_alignments) * 100)
      : 0

  return (
    <div>
      <h2 className="text-lg font-semibold mb-4">Dataset Readiness Dashboard</h2>

      {/* Hero metric */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5 mb-6">
        <p className="text-sm text-indigo-500 font-medium mb-1">Pages Reviewed</p>
        <p className="text-3xl font-bold text-indigo-700">
          {stats.approved_count + stats.rejected_count}{' '}
          <span className="text-base font-normal text-indigo-400">
            of {stats.total_alignments} alignments reviewed
          </span>
        </p>

        {/* Approval rate progress bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-indigo-500 font-medium">Approval Rate</span>
            <span className="text-xs font-bold text-indigo-700">{approvalRate}%</span>
          </div>
          <div className="w-full bg-indigo-100 rounded-full h-2.5">
            <div
              className="bg-indigo-500 h-2.5 rounded-full transition-all duration-500"
              style={{ width: `${approvalRate}%` }}
            />
          </div>
          <p className="text-xs text-indigo-400 mt-1">
            {stats.approved_count.toLocaleString()} approved of {stats.total_alignments.toLocaleString()} total alignments
          </p>
        </div>
      </div>

      {/* Pages section */}
      <SectionHeading title="Pages" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        <StatCard label="Total PDF Pages" value={stats.total_pdf_pages} />
        <StatCard label="Rendered Pages" value={stats.rendered_pages} color="blue" />
        <StatCard label="Excluded Pages" value={stats.excluded_pages} color="red" />
        <StatCard label="Pages with Crops" value={stats.pages_with_crops} color="blue" />
      </div>

      {/* Alignments section */}
      <SectionHeading title="Alignments" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        <StatCard label="Total Alignments" value={stats.total_alignments} />
        <StatCard label="✓ Approved" value={stats.approved_count} color="green" />
        <StatCard label="✗ Rejected" value={stats.rejected_count} color="red" />
        <StatCard label="Needs Review" value={stats.needs_review_count} color="yellow" />
        <StatCard label="Raw" value={stats.raw_count} />
      </div>

      {/* Processing section */}
      <SectionHeading title="Processing" />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        <StatCard label="OCR Completed Pages" value={stats.ocr_completed_pages} color="blue" />
        <StatCard label="DOCX Sections" value={stats.docx_sections} />
        <StatCard label="Dataset Versions" value={stats.dataset_versions} />
        <StatCard label="Total Exports" value={stats.total_exports} />
      </div>
    </div>
  )
}
