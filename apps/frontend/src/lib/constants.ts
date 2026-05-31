export const EXCLUSION_REASONS = [
  { value: 'blank', label: 'Blank page' },
  { value: 'cover', label: 'Cover' },
  { value: 'index', label: 'Index / Table of contents' },
  { value: 'duplicate', label: 'Duplicate' },
  { value: 'ads', label: 'Advertisements' },
  { value: 'not_in_docx', label: 'Not in DOCX' },
  { value: 'poor_scan', label: 'Poor scan quality' },
  { value: 'other', label: 'Other' },
] as const

export type ExclusionReasonValue = (typeof EXCLUSION_REASONS)[number]['value']
