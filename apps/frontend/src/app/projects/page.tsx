'use client'

import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { getProjects } from '@/lib/api'

export default function ProjectsPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
  })

  return (
    <main className="max-w-4xl mx-auto p-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">Projects</h1>
          {data && (
            <span className="text-sm text-gray-400 font-normal">
              ({data.results.length} project{data.results.length !== 1 ? 's' : ''})
            </span>
          )}
        </div>
        <Link
          href="/projects/new"
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700"
        >
          New Project
        </Link>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white rounded-lg border animate-pulse" />
          ))}
        </div>
      )}

      {isError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-md text-red-700 text-sm">
          Failed to load projects. Is the backend running?
        </div>
      )}

      {data && data.results.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="text-5xl mb-4">📁</div>
          <h2 className="text-xl font-semibold text-gray-700 mb-2">No projects yet</h2>
          <p className="text-sm text-gray-500 mb-6">
            Create your first project to start annotating documents.
          </p>
          <Link
            href="/projects/new"
            className="px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700"
          >
            Create Project
          </Link>
        </div>
      )}

      {data && data.results.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {data.results.map((project) => (
            <Link
              key={project.id}
              href={`/projects/${project.id}/files`}
              className="flex overflow-hidden bg-white rounded-lg border hover:border-indigo-300 hover:shadow-sm transition-all"
            >
              {/* Colored left border accent */}
              <div className="w-1 flex-shrink-0 bg-indigo-500 rounded-l-lg" />
              <div className="p-5 flex-1">
                <h2 className="font-semibold text-gray-900">{project.name}</h2>
                {project.description && (
                  <p className="text-sm text-gray-500 mt-1 line-clamp-2">{project.description}</p>
                )}
                <p className="text-xs text-gray-400 mt-3 flex items-center gap-1">
                  <svg
                    className="w-3.5 h-3.5 text-gray-400"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.5}
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5"
                    />
                  </svg>
                  {new Date(project.created_at).toLocaleDateString()}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  )
}
