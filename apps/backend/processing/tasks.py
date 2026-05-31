import hashlib
import logging
import os
import pathlib

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)


def _assert_safe_path(path: str) -> None:
    resolved = pathlib.Path(path).resolve()
    media_root = pathlib.Path(settings.MEDIA_ROOT).resolve()
    if not str(resolved).startswith(str(media_root) + os.sep) and resolved != media_root:
        raise ValueError(f'Path traversal attempt blocked: {path}')


def _friendly_error(exc: Exception) -> str:
    msg = str(exc)
    if 'No space left' in msg:
        return 'Server storage is full. Contact your administrator.'
    if isinstance(exc, SoftTimeLimitExceeded) or 'timed out' in msg.lower():
        return 'Processing timed out. Try splitting the file into smaller parts.'
    if 'password' in msg.lower() or 'encrypted' in msg.lower():
        return 'This PDF is password-protected and cannot be processed.'
    if isinstance(exc, ValueError) and 'traversal' in msg:
        return 'Invalid file path detected. Contact your administrator.'
    return f'Processing failed: {msg[:500]}'


def _mark_failed(job, source_file, exc):
    """Permanently mark a job and its source file as failed."""
    source_file.upload_status = 'failed'
    source_file.save(update_fields=['upload_status'])
    job.status = 'failed'
    job.error_message = _friendly_error(exc)
    job.completed_at = timezone.now()
    job.save(update_fields=['status', 'error_message', 'completed_at'])


@shared_task(bind=True, max_retries=3)
def process_pdf_file(self, source_file_id: str, job_id: str):
    """Render each page of a PDF to a PNG image and create DB records."""
    from projects.models import SourceFile
    from processing.models import PDFPage, RenderedPageImage, ProcessingJob

    try:
        source_file = SourceFile.objects.get(id=source_file_id)
        job = ProcessingJob.objects.get(id=job_id)
    except (SourceFile.DoesNotExist, ProcessingJob.DoesNotExist) as exc:
        logger.error(f"Record not found: {exc}")
        return

    job.celery_task_id = self.request.id
    job.status = 'running'
    job.started_at = timezone.now()
    job.save(update_fields=['celery_task_id', 'status', 'started_at'])

    try:
        import fitz  # PyMuPDF

        pdf_path = source_file.file.path
        _assert_safe_path(pdf_path)
        doc = fitz.open(pdf_path)
        page_count = doc.page_count
        logger.info(f"Processing PDF {pdf_path}: {page_count} pages")

        job.progress_total = page_count
        job.save(update_fields=['progress_total'])

        render_base = os.path.join(settings.MEDIA_ROOT, 'rendered')
        os.makedirs(render_base, exist_ok=True)

        for page_num in range(page_count):
            page = doc[page_num]
            rect = page.rect

            pdf_page, _ = PDFPage.objects.get_or_create(
                source_file=source_file,
                page_number=page_num + 1,
                defaults={
                    'project': source_file.project,
                    'width': rect.width,
                    'height': rect.height,
                    'rotation': page.rotation,
                },
            )

            if RenderedPageImage.objects.filter(pdf_page=pdf_page, variant_type='original_render').exists():
                logger.info(f"Page {page_num + 1} already rendered, skipping")
                job.progress_current = page_num + 1
                job.save(update_fields=['progress_current'])
                continue

            zoom = 300 / 72
            matrix = fitz.Matrix(zoom, zoom)
            pix = page.get_pixmap(matrix=matrix, colorspace=fitz.csRGB)

            output_filename = f"{source_file.id}_p{page_num + 1:04d}.png"
            rel_path = os.path.join('rendered', output_filename)
            abs_path = os.path.join(settings.MEDIA_ROOT, rel_path)

            pix.save(abs_path)

            h = hashlib.sha256()
            with open(abs_path, 'rb') as f:
                for chunk in iter(lambda: f.read(8192), b''):
                    h.update(chunk)
            img_sha256 = h.hexdigest()

            RenderedPageImage.objects.create(
                project=source_file.project,
                pdf_page=pdf_page,
                image=rel_path,
                variant_type='original_render',
                dpi=300,
                width=pix.width,
                height=pix.height,
                sha256=img_sha256,
                preprocessing_settings={'dpi': 300, 'colorspace': 'RGB'},
            )
            logger.info(f"Rendered page {page_num + 1} to {rel_path}")

            job.progress_current = page_num + 1
            if page_num % 10 == 9 or page_num == page_count - 1:
                job.save(update_fields=['progress_current'])

        doc.close()
        source_file.upload_status = 'completed'
        source_file.save(update_fields=['upload_status'])

        job.status = 'completed'
        job.completed_at = timezone.now()
        job.message = f'Rendered {page_count} pages'
        job.save(update_fields=['status', 'completed_at', 'message'])
        logger.info(f"PDF processing complete for {source_file_id}")

    except SoftTimeLimitExceeded as exc:
        logger.error(f"PDF processing timed out for {source_file_id}")
        _mark_failed(job, source_file, exc)
    except Exception as exc:
        logger.error(f"PDF processing failed for {source_file_id}: {exc}", exc_info=True)
        if self.request.retries >= self.max_retries:
            _mark_failed(job, source_file, exc)
            return
        job.status = 'queued'
        job.save(update_fields=['status'])
        raise self.retry(exc=exc, countdown=30)


@shared_task(bind=True, max_retries=3)
def run_ocr_for_project(self, job_id: str, page_ids: list, language: str = 'ara+eng',
                        image_variant: str = 'original_render', output_formats: list = None):
    """Run Tesseract OCR on rendered page images and save results."""
    from django.core.files.base import ContentFile
    from processing.models import PDFPage, RenderedPageImage, OCRResult, ProcessingJob

    if output_formats is None:
        output_formats = ['txt', 'tsv', 'hocr']

    job = ProcessingJob.objects.get(id=job_id)

    try:
        import pytesseract

        job.status = 'running'
        job.started_at = timezone.now()
        job.progress_total = len(page_ids)
        job.save(update_fields=['status', 'started_at', 'progress_total'])

        for i, page_id in enumerate(page_ids):
            try:
                pdf_page = PDFPage.objects.get(id=page_id)
            except PDFPage.DoesNotExist:
                logger.warning(f"PDFPage {page_id} not found, skipping")
                job.progress_current = i + 1
                job.save(update_fields=['progress_current'])
                continue

            rendered = (
                RenderedPageImage.objects
                .filter(pdf_page=pdf_page, variant_type=image_variant)
                .order_by('-created_at')
                .first()
            )
            if not rendered:
                logger.warning(f"No rendered image (variant={image_variant}) for page {page_id}, skipping")
                job.progress_current = i + 1
                job.save(update_fields=['progress_current'])
                continue

            ocr_result, _ = OCRResult.objects.get_or_create(
                project=pdf_page.project,
                pdf_page=pdf_page,
                engine='tesseract',
                language=language,
                defaults={'status': 'pending'},
            )
            ocr_result.status = 'running'
            ocr_result.rendered_image = rendered
            ocr_result.save(update_fields=['status', 'rendered_image'])

            img_path = rendered.image.path
            _assert_safe_path(img_path)

            text_output = pytesseract.image_to_string(img_path, lang=language)
            ocr_result.text_output = text_output

            tsv_data = pytesseract.image_to_data(
                img_path, lang=language, output_type=pytesseract.Output.STRING
            )
            tsv_lines = tsv_data.splitlines()
            conf_idx = 10
            if tsv_lines:
                headers = tsv_lines[0].split('\t')
                if 'conf' in headers:
                    conf_idx = headers.index('conf')
            confs = []
            for row in tsv_lines[1:]:
                cols = row.split('\t')
                if len(cols) > conf_idx and cols[conf_idx] != '-1':
                    try:
                        confs.append(float(cols[conf_idx]))
                    except ValueError:
                        pass
            ocr_result.mean_confidence = sum(confs) / len(confs) if confs else None

            if 'tsv' in output_formats:
                ocr_result.tsv_file.save(
                    f'page_{page_id}.tsv',
                    ContentFile(tsv_data.encode('utf-8')),
                    save=False,
                )

            if 'hocr' in output_formats:
                hocr_bytes = pytesseract.image_to_pdf_or_hocr(img_path, lang=language, extension='hocr')
                ocr_result.hocr_file.save(
                    f'page_{page_id}.hocr',
                    ContentFile(hocr_bytes),
                    save=False,
                )

            ocr_result.status = 'completed'
            ocr_result.save(update_fields=[
                'status', 'text_output', 'mean_confidence', 'tsv_file', 'hocr_file',
            ])

            job.progress_current = i + 1
            job.save(update_fields=['progress_current'])

        job.status = 'completed'
        job.completed_at = timezone.now()
        job.message = f'OCR completed for {len(page_ids)} pages'
        job.save(update_fields=['status', 'completed_at', 'message'])
        logger.info(f"OCR job {job_id} complete")

    except SoftTimeLimitExceeded as exc:
        logger.error(f"OCR job {job_id} timed out")
        job.status = 'failed'
        job.error_message = _friendly_error(exc)
        job.completed_at = timezone.now()
        job.save(update_fields=['status', 'error_message', 'completed_at'])
    except Exception as exc:
        logger.error(f"OCR job {job_id} failed: {exc}", exc_info=True)
        if self.request.retries >= self.max_retries:
            job.status = 'failed'
            job.error_message = _friendly_error(exc)
            job.completed_at = timezone.now()
            job.save(update_fields=['status', 'error_message', 'completed_at'])
            return
        job.status = 'queued'
        job.save(update_fields=['status'])
        raise self.retry(exc=exc, countdown=30)


@shared_task(bind=True, max_retries=3)
def crop_pages(self, job_id: str, rendered_image_ids: list, crop_box: dict, crop_operation_id: str):
    """Crop RenderedPageImages and save new images with variant_type='cropped'."""
    from processing.models import RenderedPageImage, ProcessingJob, CropOperation
    from PIL import Image as PilImage

    job = ProcessingJob.objects.get(id=job_id)

    try:
        job.status = 'running'
        job.started_at = timezone.now()
        job.progress_total = len(rendered_image_ids)
        job.save(update_fields=['status', 'started_at', 'progress_total'])

        x = int(crop_box['x'])
        y = int(crop_box['y'])
        w = int(crop_box['width'])
        h = int(crop_box['height'])
        box = (x, y, x + w, y + h)

        render_base = os.path.join(settings.MEDIA_ROOT, 'rendered')
        os.makedirs(render_base, exist_ok=True)

        for i, img_id in enumerate(rendered_image_ids):
            try:
                rendered = RenderedPageImage.objects.get(id=img_id)
            except RenderedPageImage.DoesNotExist:
                logger.warning(f"RenderedPageImage {img_id} not found, skipping")
                job.progress_current = i + 1
                job.save(update_fields=['progress_current'])
                continue

            _assert_safe_path(rendered.image.path)
            with PilImage.open(rendered.image.path) as img:
                cropped = img.crop(box)
                output_filename = f"crop_{img_id}_{x}_{y}_{w}_{h}.png"
                rel_path = os.path.join('rendered', output_filename)
                abs_path = os.path.join(settings.MEDIA_ROOT, rel_path)
                cropped.save(abs_path)

            hsh = hashlib.sha256()
            with open(abs_path, 'rb') as f:
                for chunk in iter(lambda: f.read(8192), b''):
                    hsh.update(chunk)

            RenderedPageImage.objects.create(
                project=rendered.project,
                pdf_page=rendered.pdf_page,
                image=rel_path,
                variant_type='cropped',
                dpi=rendered.dpi,
                width=cropped.width,
                height=cropped.height,
                sha256=hsh.hexdigest(),
                preprocessing_settings={'crop_box': crop_box, 'source_image': str(img_id)},
            )
            logger.info(f"Cropped image {img_id} -> {rel_path}")

            job.progress_current = i + 1
            job.save(update_fields=['progress_current'])

        job.status = 'completed'
        job.completed_at = timezone.now()
        job.message = f'Cropped {len(rendered_image_ids)} images'
        job.save(update_fields=['status', 'completed_at', 'message'])
        logger.info(f"Crop job {job_id} complete")

    except SoftTimeLimitExceeded as exc:
        logger.error(f"Crop job {job_id} timed out")
        job.status = 'failed'
        job.error_message = _friendly_error(exc)
        job.completed_at = timezone.now()
        job.save(update_fields=['status', 'error_message', 'completed_at'])
    except Exception as exc:
        logger.error(f"Crop job {job_id} failed: {exc}", exc_info=True)
        if self.request.retries >= self.max_retries:
            job.status = 'failed'
            job.error_message = _friendly_error(exc)
            job.completed_at = timezone.now()
            job.save(update_fields=['status', 'error_message', 'completed_at'])
            return
        job.status = 'queued'
        job.save(update_fields=['status'])
        raise self.retry(exc=exc, countdown=30)


@shared_task(bind=True, max_retries=3)
def process_docx_file(self, source_file_id: str, job_id: str):
    """Parse a DOCX file into DocxSection records."""
    from projects.models import SourceFile
    from documents.models import DocxSection
    from processing.models import ProcessingJob

    try:
        source_file = SourceFile.objects.get(id=source_file_id)
        job = ProcessingJob.objects.get(id=job_id)
    except (SourceFile.DoesNotExist, ProcessingJob.DoesNotExist) as exc:
        logger.error(f"Record not found: {exc}")
        return

    job.celery_task_id = self.request.id
    job.status = 'running'
    job.started_at = timezone.now()
    job.save(update_fields=['celery_task_id', 'status', 'started_at'])

    try:
        import docx as python_docx

        _assert_safe_path(source_file.file.path)
        doc = python_docx.Document(source_file.file.path)
        paragraphs = [p for p in doc.paragraphs if p.text.strip()]

        job.progress_total = len(paragraphs)
        job.save(update_fields=['progress_total'])

        for order, para in enumerate(paragraphs):
            heading = para.text if para.style.name.startswith('Heading') else ''
            DocxSection.objects.create(
                project=source_file.project,
                source_file=source_file,
                order_index=order,
                heading=heading,
                markdown_text=para.text,
            )
            job.progress_current = order + 1
            job.save(update_fields=['progress_current'])

        source_file.upload_status = 'completed'
        source_file.save(update_fields=['upload_status'])

        job.status = 'completed'
        job.completed_at = timezone.now()
        job.message = f'Extracted {len(paragraphs)} sections'
        job.save(update_fields=['status', 'completed_at', 'message'])
        logger.info(f"DOCX processing complete for {source_file_id}")

    except SoftTimeLimitExceeded as exc:
        logger.error(f"DOCX processing timed out for {source_file_id}")
        _mark_failed(job, source_file, exc)
    except Exception as exc:
        logger.error(f"DOCX processing failed for {source_file_id}: {exc}", exc_info=True)
        if self.request.retries >= self.max_retries:
            _mark_failed(job, source_file, exc)
            return
        job.status = 'queued'
        job.save(update_fields=['status'])
        raise self.retry(exc=exc, countdown=30)
