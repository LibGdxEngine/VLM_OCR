import type { Project, SourceFile, PDFPage, DocxSection, PaginatedResponse, Alignment, MarkdownRevision, CreateAlignmentData, ProcessingJob, OCRResult, TriggerOcrResponse, CropBox, TriggerCropResponse, DatasetVersion, CreateDatasetVersionData, ExportJob, ExportFormat, ValidationReport, AnnotationSpec, PredictionResult, ProjectDashboard, EvaluationSummary } from './types'
import { getToken, setToken, setStoredUser, clearToken, type AuthUser } from './auth'

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken()
  const authHeader: Record<string, string> = token ? { Authorization: `Token ${token}` } : {}
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...authHeader, ...init?.headers },
    ...init,
  })
  if (res.status === 401) {
    clearToken()
    throw new Error('401 Unauthorized')
  }
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText)
    throw new Error(`${res.status} ${text}`)
  }
  if (res.status === 204) return undefined as unknown as T
  return res.json() as Promise<T>
}

// Auth
interface AuthResponse {
  token: string
  user: AuthUser
}

export async function login(username: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${BASE_URL}/api/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error ?? `${res.status} ${res.statusText}`)
  }
  const data = (await res.json()) as AuthResponse
  setToken(data.token)
  setStoredUser(data.user)
  return data
}

export async function register(username: string, email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${BASE_URL}/api/auth/register/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error ?? `${res.status} ${res.statusText}`)
  }
  const data = (await res.json()) as AuthResponse
  setToken(data.token)
  setStoredUser(data.user)
  return data
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<void>('/api/auth/logout/', { method: 'POST' })
  } finally {
    clearToken()
  }
}

export const getCurrentUser = () => apiFetch<AuthUser>('/api/auth/me/')

// Projects
export const getProjects = () =>
  apiFetch<PaginatedResponse<Project>>('/api/projects/')

export const getProject = (id: string) =>
  apiFetch<Project>(`/api/projects/${id}/`)

export const createProject = (data: { name: string; description: string }) =>
  apiFetch<Project>('/api/projects/', {
    method: 'POST',
    body: JSON.stringify(data),
  })

// Files
export const getFiles = (projectId: string) =>
  apiFetch<SourceFile[]>(`/api/projects/${projectId}/files/`)

export const uploadFile = (projectId: string, formData: FormData) => {
  const token = getToken()
  const headers: Record<string, string> = token ? { Authorization: `Token ${token}` } : {}
  return fetch(`${BASE_URL}/api/projects/${projectId}/files/`, {
    method: 'POST',
    headers,
    body: formData,
  }).then(async (res) => {
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText)
      throw new Error(`${res.status} ${text}`)
    }
    return res.json() as Promise<SourceFile>
  })
}

export const triggerPdfProcessing = (sourceFileId: string) =>
  apiFetch<{ status: string; source_file_id: string }>(
    `/api/source-files/${sourceFileId}/process-pdf/`,
    { method: 'POST' }
  )

export const triggerDocxProcessing = (sourceFileId: string) =>
  apiFetch<{ status: string; source_file_id: string }>(
    `/api/source-files/${sourceFileId}/process-docx/`,
    { method: 'POST' }
  )

// PDF pages
export const updatePdfPage = (id: string, data: { is_excluded?: boolean; exclusion_reason?: string }) =>
  apiFetch<PDFPage>(`/api/pdf-pages/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })

export const getPdfPages = (projectId: string, sourceFileId?: string, limit?: number, offset?: number) => {
  const params = new URLSearchParams({ project: projectId })
  if (sourceFileId) params.set('source_file', sourceFileId)
  if (limit != null) params.set('limit', String(limit))
  if (offset != null) params.set('offset', String(offset))
  return apiFetch<PaginatedResponse<PDFPage>>(`/api/pdf-pages/?${params}`)
}

export const restoreOriginal = (pageId: string) =>
  apiFetch<{ restored: number }>(`/api/pdf-pages/${pageId}/restore-original/`, { method: 'POST' })

// DOCX sections
export const updateDocxSection = (id: string, data: { is_excluded?: boolean; exclusion_reason?: string }) =>
  apiFetch<DocxSection>(`/api/docx-sections/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })

export const getDocxSections = (projectId: string, sourceFileId?: string) => {
  const params = new URLSearchParams({ project: projectId })
  if (sourceFileId) params.set('source_file', sourceFileId)
  return apiFetch<PaginatedResponse<DocxSection>>(
    `/api/projects/${projectId}/docx-sections/?${params}`
  )
}

// Alignments
export const fetchAlignments = (projectId: string, params?: Record<string, string>) => {
  const query = new URLSearchParams({ project: projectId, ...params })
  return apiFetch<PaginatedResponse<Alignment>>(`/api/alignments/?${query}`)
    .then((data) => data.results)
}

export const createAlignment = (data: CreateAlignmentData) =>
  apiFetch<Alignment>(`/api/projects/${data.project}/alignments/`, {
    method: 'POST',
    body: JSON.stringify(data),
  })

export const updateAlignment = (id: string, patch: Partial<Alignment>) =>
  apiFetch<Alignment>(`/api/alignments/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })

export const fetchRevisions = (alignmentId: string) =>
  apiFetch<MarkdownRevision[]>(`/api/alignments/${alignmentId}/revisions/`)

export const restoreRevision = (alignmentId: string, revisionId: string) =>
  apiFetch<Alignment>(`/api/alignments/${alignmentId}/restore-revision/${revisionId}/`, {
    method: 'POST',
  })

// Processing jobs
export const getProjectJobs = (projectId: string) =>
  apiFetch<ProcessingJob[]>(`/api/projects/${projectId}/jobs/`)

export const getJob = (jobId: string) =>
  apiFetch<ProcessingJob>(`/api/jobs/${jobId}/`)

export const retryJob = (jobId: string) =>
  apiFetch<ProcessingJob>(`/api/jobs/${jobId}/retry/`, { method: 'POST' })

// OCR
export const triggerOcr = (
  projectId: string,
  data: { page_ids?: string[]; language?: string; image_variant?: string; output_formats?: string[] }
) =>
  apiFetch<TriggerOcrResponse>(`/api/projects/${projectId}/ocr/`, {
    method: 'POST',
    body: JSON.stringify(data),
  })

export const getOcrResults = (projectId: string, pdfPageId?: string, limit?: number, offset?: number) => {
  const params = new URLSearchParams({ project: projectId })
  if (pdfPageId) params.set('pdf_page', pdfPageId)
  if (limit != null) params.set('limit', String(limit))
  if (offset != null) params.set('offset', String(offset))
  return apiFetch<PaginatedResponse<OCRResult>>(`/api/ocr-results/?${params}`)
}

// Crop
export const triggerCrop = (
  projectId: string,
  data: { rendered_image_ids?: string[]; page_ids?: string[]; crop_box: CropBox; create_new_variant?: boolean }
) =>
  apiFetch<TriggerCropResponse>(`/api/projects/${projectId}/crop/`, {
    method: 'POST',
    body: JSON.stringify(data),
  })

// Dataset versions
export const listDatasetVersions = (projectId: string) =>
  apiFetch<DatasetVersion[]>(`/api/projects/${projectId}/dataset-versions/`)

export const createDatasetVersion = (projectId: string, data: CreateDatasetVersionData) =>
  apiFetch<DatasetVersion>(`/api/projects/${projectId}/dataset-versions/`, {
    method: 'POST',
    body: JSON.stringify(data),
  })

// Exports
export const triggerExport = (versionId: string, format: ExportFormat) =>
  apiFetch<ExportJob>(`/api/dataset-versions/${versionId}/export/`, {
    method: 'POST',
    body: JSON.stringify({ format }),
  })

export const listExports = (versionId: string) =>
  apiFetch<ExportJob[]>(`/api/dataset-versions/${versionId}/exports/`)

export const getExportDownloadUrl = (jobId: string) =>
  `${BASE_URL}/api/export-jobs/${jobId}/download/`

// Validation
export const validateDataset = (projectId: string) =>
  apiFetch<ValidationReport>(`/api/projects/${projectId}/validate-dataset/`, {
    method: 'POST',
  })

// Annotation specs
export const listAnnotationSpecs = (projectId: string) =>
  apiFetch<AnnotationSpec[]>(`/api/projects/${projectId}/annotation-specs/`)

export const createAnnotationSpec = (projectId: string, data: { name: string; version: string; content_markdown: string }) =>
  apiFetch<AnnotationSpec>(`/api/projects/${projectId}/annotation-specs/`, {
    method: 'POST',
    body: JSON.stringify({ ...data, project: projectId }),
  })

export const updateAnnotationSpec = (id: string, data: Partial<AnnotationSpec>) =>
  apiFetch<AnnotationSpec>(`/api/annotation-specs/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })

export const deleteAnnotationSpec = (id: string) =>
  apiFetch<void>(`/api/annotation-specs/${id}/`, { method: 'DELETE' })

export const setActiveSpec = (id: string) =>
  apiFetch<AnnotationSpec>(`/api/annotation-specs/${id}/set-active/`, { method: 'POST' })


export const getActiveSpec = (projectId: string) =>
  apiFetch<AnnotationSpec>(`/api/projects/${projectId}/annotation-specs/active/`)


// Dashboard
export const getProjectDashboard = (projectId: string) =>
  apiFetch<ProjectDashboard>(`/api/projects/${projectId}/dashboard/`)

// Predictions
export const importPredictions = (
  versionId: string,
  file: File,
  modelName?: string,
  runName?: string
) => {
  const formData = new FormData()
  formData.append('file', file)
  if (modelName) formData.append('model_name', modelName)
  if (runName) formData.append('run_name', runName)
  const token = getToken()
  const headers: Record<string, string> = token ? { Authorization: `Token ${token}` } : {}
  return fetch(`${BASE_URL}/api/dataset-versions/${versionId}/import-predictions/`, {
    method: 'POST',
    headers,
    body: formData,
  }).then(async (res) => {
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText)
      throw new Error(`${res.status} ${text}`)
    }
    return res.json() as Promise<{ imported: number; skipped: number; errors: string[] }>
  })
}

export const listPredictions = (versionId: string) =>
  apiFetch<PredictionResult[]>(`/api/dataset-versions/${versionId}/predictions/`)

export const evaluatePredictions = (versionId: string) =>
  apiFetch<EvaluationSummary>(`/api/dataset-versions/${versionId}/evaluate/`, { method: 'POST' })

export const getEvaluationSummary = (versionId: string) =>
  apiFetch<EvaluationSummary>(`/api/dataset-versions/${versionId}/evaluation-summary/`)
