'use client'

import dynamic from 'next/dynamic'
import { markdown } from '@codemirror/lang-markdown'
import type { ComponentType } from 'react'

// Dynamically import to avoid SSR issues. Types declared locally to avoid
// hard build dependency before npm install.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CodeMirror = dynamic(() => import('@uiw/react-codemirror' as any).then((m: any) => m.default ?? m), {
  ssr: false,
  loading: () => (
    <textarea
      className="w-full h-full p-2 font-mono text-sm resize-none focus:outline-none"
      readOnly
      value="Loading editor…"
    />
  ),
}) as ComponentType<{
  value: string
  height?: string
  onChange?: (value: string) => void
  readOnly?: boolean
  extensions?: unknown[]
  basicSetup?: Record<string, boolean>
  onCreateEditor?: (view: any, state: any) => void
}>

interface MarkdownEditorProps {
  value: string
  onChange: (v: string) => void
  readOnly?: boolean
  onEditorReady?: (view: any) => void
  direction?: 'ltr' | 'rtl'
}

export default function MarkdownEditor({ value, onChange, readOnly, onEditorReady, direction = 'ltr' }: MarkdownEditorProps) {
  return (
    <div
      className="flex-1 overflow-auto border rounded-md text-sm font-mono min-h-0"
      dir={direction}
    >
      <CodeMirror
        value={value}
        height="100%"
        onChange={readOnly ? undefined : onChange}
        readOnly={readOnly}
        extensions={[markdown()]}
        basicSetup={{
          lineNumbers: true,
          foldGutter: false,
          dropCursor: false,
          allowMultipleSelections: false,
          indentOnInput: false,
        }}
        onCreateEditor={onEditorReady ? (view: any) => onEditorReady(view) : undefined}
      />
    </div>
  )
}
