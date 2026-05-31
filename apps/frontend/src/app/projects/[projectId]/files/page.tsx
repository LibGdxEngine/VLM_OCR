'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { getFiles, uploadFile, triggerPdfProcessing, triggerDocxProcessing } from '@/lib/api'
import type { UploadStatus } from '@/lib/types'

const STATUS_COLORS: Record<UploadStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  processing: 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function FilesPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const { data: files, isLoading, isError } = useQuery({
    queryKey: ['files', projectId],
    queryFn: () => getFiles(projectId),
  })

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) => uploadFile(projectId, formData),
    onSuccess: () => {
      setUploadError(null)
      qc.invalidateQueries({ queryKey: ['files', projectId] })
      if (fileInputRef.current) fileInputRef.current.value = ''
    },
    onError: (err) => {
      setUploadError(err instanceof Error ? err.message : 'Upload failed')
    },
  })

  const processMutation = useMutation({
    mutationFn: ({ id, type }: { id: string; type: 'pdf' | 'docx' }) =>
      type === 'pdf' ? triggerPdfProcessing(id) : triggerDocxProcessing(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['files', projectId] })
    },
  })

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const formData = new FormData()
    formData.append('file', file)
    uploadMutation.mutate(formData)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Uploaded Files</h2>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={handleFileChange}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadMutation.isPending}
            className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700 disabled:opacity-50"
          >
            {uploadMutation.isPending ? 'Uploading…' : 'Upload PDF / DOCX'}
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          {uploadError}
        </div>
      )}

      {isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-12 bg-white rounded border animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded text-red-700 text-sm">
          Failed to load files.
        </div>
      )}

      {files && files.length === 0 && (
        <p className="text-gray-500 text-sm">No files yet. Upload a PDF or DOCX to get started.</p>
      )}

      {files && files.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse bg-white rounded-lg overflow-hidden border">
            <thead>
              <tr className="bg-gray-50 border-b text-left">
                <th className="px-4 py-3 font-medium text-gray-600">Filename</th>
                <th className="px-4 py-3 font-medium text-gray-600">Type</th>
                <th className="px-4 py-3 font-medium text-gray-600">Size</th>
                <th className="px-4 py-3 font-medium text-gray-600">Status</th>
                <th className="px-4 py-3 font-medium text-gray-600">Action</th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.id} className="border-b last:border-0 hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs max-w-xs truncate">
                    {file.original_filename}
                  </td>
                  <td className="px-4 py-3 uppercase text-xs font-medium text-gray-500">
                    {file.file_type}
                  </td>
                  <td className="px-4 py-3 text-gray-500">{formatBytes(file.size_bytes)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[file.upload_status]}`}
                    >
                      {file.upload_status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {(file.file_type === 'pdf' || file.file_type === 'docx') &&
                      file.upload_status !== 'processing' && (
                        <button
                          onClick={() =>
                            processMutation.mutate({ id: file.id, type: file.file_type as 'pdf' | 'docx' })
                          }
                          disabled={processMutation.isPending}
                          className="text-xs text-indigo-600 hover:underline disabled:opacity-50"
                        >
                          Process
                        </button>
                      )}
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
