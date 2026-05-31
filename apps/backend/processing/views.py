from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import api_view
from rest_framework.generics import RetrieveAPIView
from rest_framework.response import Response

from projects.models import SourceFile, Project
from .models import PDFPage, ProcessingJob, OCRResult, RenderedPageImage, CropOperation
from .serializers import PDFPageSerializer, ProcessingJobSerializer, OCRResultSerializer, CropOperationSerializer


class PDFPageViewSet(viewsets.ModelViewSet):
    serializer_class = PDFPageSerializer
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = PDFPage.objects.prefetch_related('rendered_images').all()
        project_id = self.request.query_params.get('project')
        source_file_id = self.request.query_params.get('source_file')
        if project_id:
            qs = qs.filter(project_id=project_id)
        if source_file_id:
            qs = qs.filter(source_file_id=source_file_id)
        return qs.order_by('page_number')


@api_view(['POST'])
def trigger_pdf_processing(request, pk):
    source_file = get_object_or_404(SourceFile, pk=pk)
    if source_file.file_type != 'pdf':
        return Response({'error': 'Only PDF files can be processed'}, status=status.HTTP_400_BAD_REQUEST)

    active = ProcessingJob.objects.filter(
        source_file=source_file,
        job_type='pdf_render',
        status__in=['queued', 'running'],
    ).exists()
    if active:
        return Response(
            {'error': 'Processing already in progress for this file'},
            status=status.HTTP_409_CONFLICT,
        )

    from processing.tasks import process_pdf_file
    job = ProcessingJob.objects.create(
        project=source_file.project,
        source_file=source_file,
        job_type='pdf_render',
        status='queued',
    )
    result = process_pdf_file.delay(str(source_file.id), str(job.id))
    job.celery_task_id = result.id
    job.save(update_fields=['celery_task_id'])
    source_file.upload_status = 'processing'
    source_file.save(update_fields=['upload_status'])
    return Response({'status': 'processing started', 'source_file_id': str(source_file.id), 'job_id': str(job.id)})


class ProcessingJobDetailView(RetrieveAPIView):
    queryset = ProcessingJob.objects.all()
    serializer_class = ProcessingJobSerializer


@api_view(['POST'])
def restore_original(request, pk):
    """Delete all cropped variants for a page, restoring it to the original render."""
    page = get_object_or_404(PDFPage, pk=pk)
    variants = RenderedPageImage.objects.filter(pdf_page=page, variant_type='cropped')
    count = variants.count()
    for variant in variants:
        if variant.image:
            variant.image.delete(save=False)
    variants.delete()
    return Response({'restored': count})


@api_view(['POST'])
def retry_job(request, pk):
    """Re-queue a failed pdf_render or docx_convert job."""
    job = get_object_or_404(ProcessingJob, pk=pk)

    if job.status != 'failed':
        return Response({'error': 'Only failed jobs can be retried.'}, status=status.HTTP_400_BAD_REQUEST)

    if job.job_type not in ('pdf_render', 'docx_convert'):
        return Response(
            {'error': f'Retry is not supported for job type "{job.job_type}". Use the dedicated page to re-run this operation.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    source_file = job.source_file
    if not source_file:
        return Response({'error': 'Job has no associated source file.'}, status=status.HTTP_400_BAD_REQUEST)

    active = ProcessingJob.objects.filter(
        source_file=source_file,
        job_type=job.job_type,
        status__in=['queued', 'running'],
    ).exists()
    if active:
        return Response({'error': 'A job for this file is already running.'}, status=status.HTTP_409_CONFLICT)

    from processing.tasks import process_pdf_file, process_docx_file
    from django.utils import timezone

    new_job = ProcessingJob.objects.create(
        project=source_file.project,
        source_file=source_file,
        job_type=job.job_type,
        status='queued',
    )

    task_fn = process_pdf_file if job.job_type == 'pdf_render' else process_docx_file
    try:
        result = task_fn.delay(str(source_file.id), str(new_job.id))
        new_job.celery_task_id = result.id
        new_job.save(update_fields=['celery_task_id'])
        source_file.upload_status = 'processing'
        source_file.save(update_fields=['upload_status'])
    except Exception as e:
        new_job.status = 'failed'
        new_job.error_message = str(e)
        new_job.completed_at = timezone.now()
        new_job.save(update_fields=['status', 'error_message', 'completed_at'])
        return Response({'error': f'Failed to dispatch task: {e}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    return Response(ProcessingJobSerializer(new_job).data, status=status.HTTP_201_CREATED)


_ALLOWED_LANGUAGES = {'ara', 'eng', 'ara+eng', 'fra', 'deu', 'tur', 'fas', 'urd'}
_VALID_VARIANTS = {'original_render', 'cropped', 'deskewed', 'binarized', 'denoised'}


class OCRResultViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = OCRResultSerializer

    def get_queryset(self):
        qs = OCRResult.objects.select_related('project', 'pdf_page', 'rendered_image').all()
        if project_id := self.request.query_params.get('project'):
            qs = qs.filter(project_id=project_id)
        if pdf_page_id := self.request.query_params.get('pdf_page'):
            qs = qs.filter(pdf_page_id=pdf_page_id)
        return qs.order_by('-created_at')


@api_view(['POST'])
def trigger_ocr(request, project_id):
    project = get_object_or_404(Project, pk=project_id)

    page_ids = request.data.get('page_ids', [])
    language = request.data.get('language', 'ara+eng')
    image_variant = request.data.get('image_variant', 'original_render')
    output_formats = request.data.get('output_formats', ['txt', 'tsv', 'hocr'])

    if language not in _ALLOWED_LANGUAGES:
        return Response({'error': f'Unsupported language: {language}'}, status=status.HTTP_400_BAD_REQUEST)

    if image_variant not in _VALID_VARIANTS:
        return Response({'error': f'Invalid image_variant: {image_variant}'}, status=status.HTTP_400_BAD_REQUEST)

    active = ProcessingJob.objects.filter(
        project=project, job_type='ocr', status__in=['queued', 'running']
    ).exists()
    if active:
        return Response({'error': 'OCR already in progress for this project'}, status=status.HTTP_409_CONFLICT)

    if not page_ids:
        page_ids = list(
            PDFPage.objects.filter(project=project, is_excluded=False)
            .values_list('id', flat=True)
        )
        page_ids = [str(pid) for pid in page_ids]

    if not page_ids:
        return Response({'error': 'No pages found for this project'}, status=status.HTTP_400_BAD_REQUEST)

    job = ProcessingJob.objects.create(
        project=project,
        source_file=None,
        job_type='ocr',
        status='queued',
        progress_total=len(page_ids),
    )

    from processing.tasks import run_ocr_for_project
    result = run_ocr_for_project.delay(str(job.id), page_ids, language, image_variant, output_formats)
    job.celery_task_id = result.id
    job.save(update_fields=['celery_task_id'])

    return Response(
        {'job_id': str(job.id), 'page_count': len(page_ids)},
        status=status.HTTP_202_ACCEPTED,
    )


@api_view(['POST'])
def trigger_crop(request, project_id):
    project = get_object_or_404(Project, pk=project_id)

    crop_box = request.data.get('crop_box', {})
    rendered_image_ids = request.data.get('rendered_image_ids', [])
    page_ids = request.data.get('page_ids', [])

    required_keys = {'x', 'y', 'width', 'height'}
    missing = required_keys - set(crop_box.keys())
    if missing:
        return Response(
            {'error': f'crop_box missing keys: {", ".join(sorted(missing))}'},
            status=status.HTTP_400_BAD_REQUEST,
        )
    for key in ('width', 'height'):
        if float(crop_box[key]) <= 0:
            return Response(
                {'error': f'crop_box.{key} must be positive'},
                status=status.HTTP_400_BAD_REQUEST,
            )
    for key in ('x', 'y'):
        if float(crop_box[key]) < 0:
            return Response(
                {'error': f'crop_box.{key} must be non-negative'},
                status=status.HTTP_400_BAD_REQUEST,
            )

    if not rendered_image_ids and not page_ids:
        return Response({'error': 'Provide rendered_image_ids or page_ids'}, status=status.HTTP_400_BAD_REQUEST)

    if page_ids and not rendered_image_ids:
        rendered_image_ids = list(
            RenderedPageImage.objects.filter(
                pdf_page__id__in=page_ids,
                variant_type='original_render',
            ).values_list('id', flat=True)
        )
        rendered_image_ids = [str(rid) for rid in rendered_image_ids]

    if not rendered_image_ids:
        return Response({'error': 'No rendered images found for the given pages'}, status=status.HTTP_400_BAD_REQUEST)

    applies_to = 'selected_pages' if page_ids else 'single_page'
    if len(rendered_image_ids) == RenderedPageImage.objects.filter(
        project=project, variant_type='original_render'
    ).count():
        applies_to = 'all_pages'

    crop_op = CropOperation.objects.create(
        project=project,
        crop_box=crop_box,
        applies_to=applies_to,
    )

    job = ProcessingJob.objects.create(
        project=project,
        job_type='crop',
        status='queued',
        progress_total=len(rendered_image_ids),
    )

    from processing.tasks import crop_pages
    result = crop_pages.delay(str(job.id), rendered_image_ids, crop_box, str(crop_op.id))
    job.celery_task_id = result.id
    job.save(update_fields=['celery_task_id'])

    return Response(
        {'job_id': str(job.id), 'image_count': len(rendered_image_ids)},
        status=status.HTTP_202_ACCEPTED,
    )
