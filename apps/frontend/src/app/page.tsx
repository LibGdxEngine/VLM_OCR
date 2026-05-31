'use client'

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { getProjects } from '@/lib/api'
import { isAuthenticated, getStoredUser } from '@/lib/auth'

const WORKFLOW_STEPS = [
  {
    step: '1',
    title: 'Upload Files',
    description: 'Upload PDF and DOCX source documents to your project.',
  },
  {
    step: '2',
    title: 'Process & OCR',
    description: 'Render PDF pages to high-res images, extract DOCX text sections, and run Tesseract OCR.',
  },
  {
    step: '3',
    title: 'Align & Edit',
    description: 'Pair page images with their Markdown text, edit manually with full revision history.',
  },
  {
    step: '4',
    title: 'Validate & Export',
    description: 'Approve examples, version your dataset, and export JSONL/JSON for VLM fine-tuning.',
  },
]

function ProjectsList() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
  })

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 bg-white rounded-lg border animate-pulse" />
        ))}
      </div>
    )
  }

  if (isError) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
        Backend unavailable — is the server running at localhost:8000?
      </div>
    )
  }

  if (!data || data.results.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-14 text-center bg-white rounded-xl border border-dashed border-gray-300">
        <div className="text-4xl mb-3">📁</div>
        <h3 className="text-base font-semibold text-gray-700 mb-1">No projects yet</h3>
        <p className="text-sm text-gray-500 mb-5">Create your first project to start annotating documents.</p>
        <Link
          href="/projects/new"
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700 transition-colors"
        >
          Create project
        </Link>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {data.results.map((project) => (
        <Link
          key={project.id}
          href={`/projects/${project.id}/files`}
          className="flex overflow-hidden bg-white rounded-lg border hover:border-indigo-300 hover:shadow-sm transition-all"
        >
          <div className="w-1 flex-shrink-0 bg-indigo-500 rounded-l-lg" />
          <div className="p-4 flex-1">
            <h3 className="font-semibold text-gray-900 text-sm">{project.name}</h3>
            {project.description && (
              <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{project.description}</p>
            )}
            <p className="text-xs text-gray-400 mt-2">
              {new Date(project.created_at).toLocaleDateString()}
            </p>
          </div>
        </Link>
      ))}
    </div>
  )
}

export default function Home() {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [user, setUser] = useState<ReturnType<typeof getStoredUser>>(null)

  useEffect(() => {
    setAuthed(isAuthenticated())
    setUser(getStoredUser())
  }, [])

  if (authed === null) {
    return <div className="min-h-screen" />
  }

  if (authed) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-10 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {user ? `Welcome back, ${user.username}` : 'Your Projects'}
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">Pick up where you left off, or start something new.</p>
          </div>
          <Link
            href="/projects/new"
            className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700 transition-colors"
          >
            New project
          </Link>
        </div>
        <ProjectsList />
      </main>
    )
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-16 sm:px-6">
      <div className="text-center mb-16">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">VLM OCR Lab</h1>
        <p className="text-xl text-gray-500 max-w-xl mx-auto mb-8">
          Prepare high-quality OCR training data for Vision Language Models — upload, align, validate, and export.
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link
            href="/register"
            className="px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Get started
          </Link>
          <Link
            href="/login"
            className="px-5 py-2.5 bg-white text-gray-700 text-sm font-medium rounded-lg border border-gray-300 hover:bg-gray-50 transition-colors"
          >
            Sign in
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {WORKFLOW_STEPS.map(({ step, title, description }) => (
          <div key={step} className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-600 text-sm font-bold flex items-center justify-center mb-3">
              {step}
            </div>
            <h3 className="text-sm font-semibold text-gray-900 mb-1">{title}</h3>
            <p className="text-xs text-gray-500 leading-relaxed">{description}</p>
          </div>
        ))}
      </div>
    </main>
  )
}
