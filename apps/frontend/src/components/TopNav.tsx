'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { getToken, getStoredUser, type AuthUser } from '@/lib/auth'
import { logout } from '@/lib/api'

export default function TopNav() {
  const router = useRouter()
  const pathname = usePathname()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    if (getToken()) {
      setUser(getStoredUser())
    }
  }, [pathname])

  const handleSignOut = async () => {
    await logout().catch(() => {})
    setUser(null)
    router.push('/login')
    router.refresh()
  }

  const isAuthPage = pathname === '/login' || pathname === '/register'
  if (isAuthPage) return null

  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          <div className="flex items-center gap-6">
            <Link href="/" className="text-sm font-semibold text-gray-900 hover:text-indigo-600 transition-colors">
              VLM OCR Lab
            </Link>
            {mounted && user && (
              <Link href="/projects" className="text-sm text-gray-500 hover:text-gray-800 transition-colors">
                Projects
              </Link>
            )}
          </div>

          <div className="flex items-center gap-3">
            {!mounted ? null : user ? (
              <>
                <span className="text-sm text-gray-500">{user.username}</span>
                <button
                  onClick={handleSignOut}
                  className="text-sm text-gray-500 hover:text-gray-800 transition-colors"
                >
                  Sign out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-sm text-gray-600 hover:text-gray-900 transition-colors"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="px-3 py-1.5 text-sm font-medium bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors"
                >
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
