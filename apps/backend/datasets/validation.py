import os
from dataclasses import dataclass, field
from typing import List

MIN_MARKDOWN_LENGTH = 10
MAX_MARKDOWN_LENGTH = 50_000
LOW_CONFIDENCE_THRESHOLD = 80.0


@dataclass
class ValidationIssue:
    alignment_id: str
    type: str
    message: str

    def to_dict(self):
        return {'alignment_id': self.alignment_id, 'type': self.type, 'message': self.message}


@dataclass
class ValidationReport:
    total_alignments: int
    valid_examples: int
    warnings: List[ValidationIssue] = field(default_factory=list)
    errors: List[ValidationIssue] = field(default_factory=list)


def validate_project_dataset(project) -> ValidationReport:
    from .models import Alignment
    from processing.models import OCRResult

    alignments = list(
        Alignment.objects
        .select_related('pdf_page', 'rendered_image')
        .prefetch_related('pdf_page__rendered_images')
        .filter(project=project, status='approved')
    )

    # Pre-fetch OCR results keyed by pdf_page_id to avoid N+1 queries
    ocr_by_page = {}
    for r in (
        OCRResult.objects
        .filter(project=project, status='completed')
        .order_by('-created_at')
    ):
        ocr_by_page.setdefault(str(r.pdf_page_id), r)

    errors: List[ValidationIssue] = []
    warnings: List[ValidationIssue] = []
    valid_count = 0

    for alignment in alignments:
        aid = str(alignment.id)
        alignment_errors: List[ValidationIssue] = []
        alignment_warnings: List[ValidationIssue] = []

        # 1. Page must not be excluded
        if alignment.pdf_page.is_excluded:
            alignment_errors.append(ValidationIssue(
                alignment_id=aid,
                type='excluded_page',
                message=f'Page {alignment.pdf_page.page_number} is marked as excluded',
            ))

        # 2-4. Markdown text checks
        text = alignment.markdown_text
        if not text:
            alignment_errors.append(ValidationIssue(
                alignment_id=aid,
                type='empty_markdown',
                message='markdown_text is empty',
            ))
        else:
            stripped = text.strip()
            if not stripped:
                alignment_errors.append(ValidationIssue(
                    alignment_id=aid,
                    type='whitespace_only_markdown',
                    message='markdown_text contains only whitespace',
                ))
            elif len(stripped) < MIN_MARKDOWN_LENGTH:
                alignment_errors.append(ValidationIssue(
                    alignment_id=aid,
                    type='markdown_too_short',
                    message=f'markdown_text is too short ({len(stripped)} chars, min {MIN_MARKDOWN_LENGTH})',
                ))

            # 5. Maximum length (warning only)
            if len(text.strip()) > MAX_MARKDOWN_LENGTH:
                alignment_warnings.append(ValidationIssue(
                    alignment_id=aid,
                    type='markdown_too_long',
                    message=f'markdown_text is very long ({len(text.strip())} chars, max {MAX_MARKDOWN_LENGTH})',
                ))

        # 6-8. Image variant and disk existence checks
        # Materialize prefetched queryset into list to avoid extra DB hits from .first()
        variants = list(alignment.pdf_page.rendered_images.all())
        image_ref = alignment.rendered_image or (variants[0] if variants else None)

        if image_ref is None:
            alignment_errors.append(ValidationIssue(
                alignment_id=aid,
                type='no_image_variant',
                message='No rendered image exists for this page',
            ))
        else:
            image_path = image_ref.image.path if image_ref.image and image_ref.image.name else None
            if not image_path or not os.path.exists(image_path):
                alignment_errors.append(ValidationIssue(
                    alignment_id=aid,
                    type='missing_image',
                    message='Image file not found on disk',
                ))

        # 9. OCR confidence warning
        ocr_result = ocr_by_page.get(str(alignment.pdf_page_id))
        if ocr_result and ocr_result.mean_confidence is not None:
            if ocr_result.mean_confidence < LOW_CONFIDENCE_THRESHOLD:
                alignment_warnings.append(ValidationIssue(
                    alignment_id=aid,
                    type='low_confidence',
                    message=(
                        f'OCR confidence is {ocr_result.mean_confidence:.1f}% '
                        f'(below {LOW_CONFIDENCE_THRESHOLD:.0f}%)'
                    ),
                ))

        errors.extend(alignment_errors)
        warnings.extend(alignment_warnings)

        if not alignment_errors:
            valid_count += 1

    return ValidationReport(
        total_alignments=len(alignments),
        valid_examples=valid_count,
        warnings=warnings,
        errors=errors,
    )
