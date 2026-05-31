import type { PDFPage, Alignment } from '@/lib/types'

interface PageThumbnailProps {
  page: PDFPage
  isSelected: boolean
  alignment?: Alignment
  onClick: () => void
}

function statusBadgeProps(status: string | undefined): { label: string; className: string } {
  switch (status) {
    case 'approved':
      return { label: '✓ approved', className: 'bg-green-100 text-green-700' }
    case 'rejected':
      return { label: '✗ rejected', className: 'bg-red-100 text-red-700' }
    case 'needs_review':
      return { label: '! review', className: 'bg-yellow-100 text-yellow-700' }
    case 'reviewed':
      return { label: '● reviewed', className: 'bg-blue-100 text-blue-700' }
    case 'auto_aligned':
      return { label: '~ auto', className: 'bg-purple-100 text-purple-700' }
    case 'raw':
      return { label: 'raw', className: 'bg-gray-100 text-gray-500' }
    default:
      return { label: '—', className: 'bg-gray-100 text-gray-400' }
  }
}

function statusLeftBorderClass(status: string | undefined): string {
  switch (status) {
    case 'approved':
      return 'border-l-green-400'
    case 'rejected':
      return 'border-l-red-400'
    case 'needs_review':
      return 'border-l-yellow-400'
    case 'reviewed':
      return 'border-l-blue-400'
    default:
      return 'border-l-transparent'
  }
}

function StatusBadge({ status }: { status: string | undefined }) {
  const { label, className } = statusBadgeProps(status)
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium leading-none ${className}`}
      title={status ?? 'No alignment'}
    >
      {label}
    </span>
  )
}

export default function PageThumbnail({ page, isSelected, alignment, onClick }: PageThumbnailProps) {
  const thumbnail = page.rendered_images.find((img) => img.variant_type === 'original_render') ?? page.rendered_images[0]

  const leftBorder = isSelected
    ? 'border-l-blue-500'
    : statusLeftBorderClass(alignment?.status)

  return (
    <button
      onClick={onClick}
      className={`w-full flex flex-col items-center gap-1 p-2 rounded-lg border-l-2 transition-colors text-left ${leftBorder} ${
        isSelected
          ? 'border border-blue-500 bg-blue-50'
          : 'border border-transparent hover:bg-gray-100'
      }`}
    >
      <div className="w-full flex items-center justify-between mb-0.5">
        <span className="text-xs font-medium text-gray-700">Page {page.page_number}</span>
      </div>
      <div className="w-full mb-1">
        <StatusBadge status={alignment?.status} />
      </div>
      {thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnail.image}
          alt={`Page ${page.page_number}`}
          className="w-full object-contain rounded border border-gray-200 bg-white"
          style={{ maxHeight: '120px' }}
        />
      ) : (
        <div className="w-full h-20 bg-gray-100 rounded border border-gray-200 flex items-center justify-center">
          <span className="text-xs text-gray-400">No image</span>
        </div>
      )}
    </button>
  )
}
