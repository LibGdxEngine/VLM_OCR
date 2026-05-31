'use client'

import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getProjectJobs, retryJob } from '@/lib/api'
import type { JobStatus, JobType, ProcessingJob } from '@/lib/types'

const STATUS_COLORS: Record<JobStatus, string> = {
  queued: 'bg-gray-100 text-gray-700',
  running: 'bg-blue-100 text-blue-700',
  completed: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-700',
}

const JOB_TYPE_LABELS: Record<JobType, string> = {
  pdf_render: 'PDF Render',
  docx_convert: 'DOCX Convert',
  ocr: 'OCR',
  crop: 'Crop',
  export: 'Export',
}

// Where each job type's output lives — clicking a job row opens its results page.
const JOB_TYPE_RESULT_ROUTE: Record<JobType, string> = {
  pdf_render: 'pages',
  docx_convert: 'sections',
  ocr: 'ocr',
  crop: 'crop',
  export: 'dataset',
}

function formatRelativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 0) return 'just now'
  const s = Math.floor(diff / 1000)
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

function ProgressBar({ current, total }: { current: number; total: number }) {
  if (total === 0) return null
  const pct = Math.round((current / total) * 100)
  return (
    <div className="mt-1">
      <div className="flex items-center gap-2 text-xs text-gray-500">
        <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-500 rounded-full transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="shrink-0">{current}/{total}</span>
      </div>
    </div>
  )
}

const RETRYABLE_JOB_TYPES: JobType[] = ['pdf_render', 'docx_convert']

function JobRow({
  job,
  onRetry,
  isRetrying,
  onOpen,
}: {
  job: ProcessingJob
  onRetry: (id: string) => void
  isRetrying: boolean
  onOpen: () => void
}) {
  const resultLabel = JOB_TYPE_LABELS[job.job_type]
  return (
    <tr
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={`View ${resultLabel} results`}
      title={`View ${resultLabel} results`}
      className="group border-b last:border-0 hover:bg-gray-50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
    >
      <td className="px-4 py-3">
        <span className="text-xs font-medium bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
          {resultLabel}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[job.status]}`}>
          {job.status}
        </span>
      </td>
      <td className="px-4 py-3 text-sm text-gray-600 max-w-xs">
        {job.status === 'running' && (
          <ProgressBar current={job.progress_current} total={job.progress_total} />
        )}
        {job.status === 'completed' && job.message && (
          <span className="text-xs text-gray-500">{job.message}</span>
        )}
        {job.status === 'failed' && job.error_message && (
          <details className="text-xs" onClick={(e) => e.stopPropagation()}>
            <summary className="cursor-pointer text-red-600 hover:underline">Show error</summary>
            <pre className="mt-1 p-2 bg-red-50 rounded text-red-700 whitespace-pre-wrap break-all">
              {job.error_message}
            </pre>
          </details>
        )}
      </td>
      <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
        {formatRelativeTime(job.created_at)}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-3">
          {job.status === 'failed' && RETRYABLE_JOB_TYPES.includes(job.job_type) && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onRetry(job.id)
              }}
              disabled={isRetrying}
              className="text-xs px-2.5 py-1 bg-white border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 transition-colors"
            >
              {isRetrying ? 'Retrying…' : 'Retry'}
            </button>
          )}
          <svg
            className="w-4 h-4 shrink-0 text-gray-300 group-hover:text-indigo-500 transition-colors"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </td>
    </tr>
  )
}

function isActive(job: ProcessingJob) {
  return job.status === 'queued' || job.status === 'running'
}

export default function JobsPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params
  const router = useRouter()
  const queryClient = useQueryClient()

  const { data: jobs, isLoading, isError } = useQuery({
    queryKey: ['jobs', projectId],
    queryFn: () => getProjectJobs(projectId),
    refetchInterval: (query) => {
      const data = query.state.data
      if (!data) return 4000
      return data.some(isActive) ? 4000 : false
    },
  })

  const { mutate: handleRetry, isPending: isRetrying, variables: retryingJobId } = useMutation({
    mutationFn: (jobId: string) => retryJob(jobId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', projectId] })
    },
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Processing Jobs</h2>
        {jobs && jobs.some(isActive) && (
          <span className="text-xs text-blue-600 animate-pulse">Polling…</span>
        )}
      </div>

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-12 bg-white rounded border animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          Failed to load jobs.
        </div>
      )}

      {jobs && jobs.length === 0 && (
        <p className="text-gray-500 text-sm">
          No jobs yet. Upload a PDF or DOCX file to start processing.
        </p>
      )}

      {jobs && jobs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse bg-white rounded-lg overflow-hidden border">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className="px-4 py-3 font-medium text-gray-600">Type</th>
                <th className="px-4 py-3 font-medium text-gray-600">Status</th>
                <th className="px-4 py-3 font-medium text-gray-600">Progress / Details</th>
                <th className="px-4 py-3 font-medium text-gray-600">Created</th>
                <th className="px-4 py-3 font-medium text-gray-600 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  onRetry={handleRetry}
                  isRetrying={isRetrying && retryingJobId === job.id}
                  onOpen={() =>
                    router.push(`/projects/${projectId}/${JOB_TYPE_RESULT_ROUTE[job.job_type]}`)
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
