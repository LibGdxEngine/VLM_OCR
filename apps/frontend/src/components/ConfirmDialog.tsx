'use client'

import { useEffect, useRef } from 'react'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    if (open) el.showModal()
    else el.close()
  }, [open])

  if (!open) return null

  return (
    <dialog
      ref={dialogRef}
      onCancel={onCancel}
      className="rounded-lg shadow-xl border border-gray-200 p-0 backdrop:bg-black/30 w-full max-w-sm"
    >
      <div className="p-5 space-y-3">
        <h3 className="text-base font-semibold text-gray-900">{title}</h3>
        <p className="text-sm text-gray-600">{message}</p>
      </div>
      <div className="flex justify-end gap-2 px-5 py-3 bg-gray-50 rounded-b-lg border-t border-gray-100">
        <button
          onClick={onCancel}
          className="px-4 py-1.5 text-sm border border-gray-300 rounded hover:bg-gray-100 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700 transition-colors"
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
