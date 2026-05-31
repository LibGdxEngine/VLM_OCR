export type UploadStatus = 'pending' | 'processing' | 'completed' | 'failed'
export type FileType = 'pdf' | 'docx' | 'image' | 'other'
export type VariantType = 'original_render' | 'cropped' | 'deskewed' | 'binarized' | 'denoised'

export interface Project {
  id: string
  name: string
  description: string
  created_at: string
  updated_at: string
}

export interface SourceFile {
  id: string
  project: string
  file: string
  original_filename: string
  file_type: FileType
  sha256: string
  size_bytes: number
  upload_status: UploadStatus
  created_at: string
}

export interface RenderedPageImage {
  id: string
  project: string
  pdf_page: string
  image: string
  variant_type: VariantType
  dpi: number
  width: number
  height: number
  preprocessing_settings: Record<string, unknown>
  sha256: string
  created_at: string
}

export interface PDFPage {
  id: string
  project: string
  source_file: string
  page_number: number
  width: number
  height: number
  rotation: number
  is_excluded: boolean
  exclusion_reason: string
  created_at: string
  rendered_images: RenderedPageImage[]
}

export interface DocxSection {
  id: string
  project: string
  source_file: string
  order_index: number
  heading: string
  markdown_text: string
  is_excluded: boolean
  exclusion_reason: string
  created_at: string
  updated_at: string
}

export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export type AlignmentStatus = 'raw' | 'auto_aligned' | 'needs_review' | 'reviewed' | 'approved' | 'rejected'

export interface Alignment {
  id: string
  pdf_page: string
  docx_section: string | null
  markdown_text: string
  status: AlignmentStatus
  notes: string
  rendered_image: string | null
}

export interface MarkdownRevision {
  id: string
  alignment: string
  markdown_text: string
  revision_number: number
  created_at: string
  edited_by_name: string
}

export interface CreateAlignmentData {
  project: string
  pdf_page: string
  docx_section?: string
  markdown_text?: string
  status?: AlignmentStatus
  notes?: string
}

export type OcrStatus = 'pending' | 'running' | 'completed' | 'failed'

export interface OCRResult {
  id: string
  project: string
  pdf_page: string
  rendered_image: string | null
  engine: 'tesseract'
  language: string
  text_output: string
  hocr_file: string | null
  tsv_file: string | null
  mean_confidence: number | null
  status: OcrStatus
  created_at: string
}

export interface TriggerOcrResponse {
  job_id: string
  page_count: number
}

export interface CropBox {
  x: number
  y: number
  width: number
  height: number
}

export type AppliesTo = 'single_page' | 'selected_pages' | 'all_pages'

export interface CropOperation {
  id: string
  project: string
  source_image: string | null
  crop_box: CropBox
  applies_to: AppliesTo
  settings: Record<string, unknown>
  created_at: string
}

export interface TriggerCropResponse {
  job_id: string
  image_count: number
}

export interface ValidationIssue {
  alignment_id: string
  type: string
  message: string
}

export interface ValidationReport {
  total_alignments: number
  valid_examples: number
  warnings: ValidationIssue[]
  errors: ValidationIssue[]
}

export type JobType = 'pdf_render' | 'docx_convert' | 'ocr' | 'crop' | 'export'
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed'

export interface ProcessingJob {
  id: string
  project: string
  source_file: string | null
  job_type: JobType
  status: JobStatus
  progress_current: number
  progress_total: number
  message: string
  error_message: string
  celery_task_id: string
  created_at: string
  started_at: string | null
  completed_at: string | null
}

export type DatasetVersionStatus = 'draft' | 'ready' | 'exporting' | 'exported'
export type ExportJobStatus = 'pending' | 'running' | 'completed' | 'failed'
export type ExportFormat = 'simple_jsonl' | 'prompt_answer_jsonl' | 'conversation_jsonl' | 'full_json' | 'hf_dataset'

export interface DatasetVersionStatistics {
  number_of_examples: number
  train_count: number
  validation_count: number
  test_count: number
  source_files: string[]
  excluded_pages: number
  image_variant_used: string[]
}

export interface DatasetVersion {
  id: string
  project: string
  name: string
  description: string
  annotation_spec_version: string
  export_format: string
  status: DatasetVersionStatus
  statistics: DatasetVersionStatistics | Record<string, unknown>
  created_at: string
}

export interface ExportJob {
  id: string
  project: string
  dataset_version: string | null
  status: ExportJobStatus
  export_format: ExportFormat | string
  output_file: string | null
  error_message: string
  created_at: string
  completed_at: string | null
}

export interface CreateDatasetVersionData {
  name: string
  description?: string
  annotation_spec_version?: string
  include_statuses?: string[]
  image_variant_preference?: string
  split_strategy?: 'simple_ratio' | 'by_document'
  train_ratio?: number
  validation_ratio?: number
  test_ratio?: number
}

export interface AnnotationSpec {
  id: string
  project: string
  name: string
  version: string
  content_markdown: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface PredictionResult {
  id: string
  project: string
  dataset_version: string | null
  training_example: string | null
  target_markdown: string | null
  prediction_text: string
  model_name: string
  run_name: string
  metadata: Record<string, unknown>
  cer: number | null
  wer: number | null
  exact_match: boolean | null
  created_at: string
}

export interface EvaluationWorstExample {
  id: string
  cer: number
  wer: number
  exact_match: boolean
  prediction_snippet: string
  target_snippet: string
}

export interface EvaluationSummary {
  avg_cer: number
  avg_wer: number
  exact_match_rate: number
  total_evaluated: number
  worst_examples: EvaluationWorstExample[]
}

export interface ProjectDashboard {
  total_pdf_pages: number
  rendered_pages: number
  docx_sections: number
  total_alignments: number
  approved_count: number
  rejected_count: number
  needs_review_count: number
  raw_count: number
  excluded_pages: number
  ocr_completed_pages: number
  pages_with_crops: number
  dataset_versions: number
  total_exports: number
}
