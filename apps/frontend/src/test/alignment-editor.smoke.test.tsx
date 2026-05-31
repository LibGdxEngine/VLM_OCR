import React from 'react'
import { render } from '@testing-library/react'
import MarkdownEditor from '@/app/projects/[projectId]/align/components/MarkdownEditor'

describe('MarkdownEditor smoke test', () => {
  test('mounts without crashing', () => {
    const { container } = render(
      <MarkdownEditor value="" onChange={() => {}} />
    )
    expect(container).toBeTruthy()
  })

  test('renders editor container div', () => {
    const { container } = render(
      <MarkdownEditor value="# Hello" onChange={() => {}} />
    )
    const wrapper = container.firstChild as HTMLElement
    expect(wrapper).toBeInTheDocument()
  })

  test('renders loading textarea when dynamic import pending', () => {
    const { container } = render(
      <MarkdownEditor value="test content" onChange={() => {}} />
    )
    const textarea = container.querySelector('textarea')
    expect(textarea).toBeInTheDocument()
  })

  test('accepts readOnly prop without error', () => {
    expect(() => {
      render(<MarkdownEditor value="read only text" onChange={() => {}} readOnly />)
    }).not.toThrow()
  })
})
