import React from 'react'
import { render, screen } from '@testing-library/react'
import ProjectNav from '@/components/ProjectNav'

describe('ProjectNav smoke test', () => {
  test('renders without crashing', () => {
    const { container } = render(<ProjectNav projectId="test-id" />)
    expect(container).toBeTruthy()
  })

  test('renders Files tab', () => {
    render(<ProjectNav projectId="test-id" />)
    expect(screen.getByText('Files')).toBeInTheDocument()
  })

  test('renders Align tab', () => {
    render(<ProjectNav projectId="test-id" />)
    expect(screen.getByText('Align')).toBeInTheDocument()
  })

  test('renders Dataset tab', () => {
    render(<ProjectNav projectId="test-id" />)
    expect(screen.getByText('Dataset')).toBeInTheDocument()
  })

  test('renders all 13 nav tabs', () => {
    render(<ProjectNav projectId="test-id" />)
    const labels = [
      'Dashboard', 'Files', 'Pages', 'Sections', 'Jobs', 'OCR',
      'Crop', 'Align', 'Validate', 'Dataset', 'Guidelines', 'Predictions', 'Evaluate',
    ]
    labels.forEach((label) => {
      expect(screen.getByText(label)).toBeInTheDocument()
    })
  })

  test('links point to correct project paths', () => {
    const { container } = render(<ProjectNav projectId="abc-123" />)
    const links = container.querySelectorAll('a')
    const hrefs = Array.from(links).map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/projects/abc-123/files')
    expect(hrefs).toContain('/projects/abc-123/align')
  })
})
