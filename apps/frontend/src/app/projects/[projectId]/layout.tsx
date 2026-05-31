import Link from 'next/link'
import ProjectNav from '@/components/ProjectNav'

export default function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: { projectId: string }
}) {
  return (
    <div className="min-h-screen">
      <header className="bg-white border-b px-8 py-3 flex items-center gap-4">
        <Link href="/projects" className="text-sm text-gray-500 hover:text-gray-800">
          ← Projects
        </Link>
      </header>
      <main className="max-w-5xl mx-auto p-8">
        <ProjectNav projectId={params.projectId} />
        {children}
      </main>
    </div>
  )
}
