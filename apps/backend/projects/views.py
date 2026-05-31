import hashlib
import logging
import os
import pathlib
import re

from django.conf import settings
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Project, SourceFile
from .serializers import ProjectSerializer, SourceFileSerializer

logger = logging.getLogger(__name__)


def _compute_sha256(file_obj):
    h = hashlib.sha256()
    for chunk in file_obj.chunks():
        h.update(chunk)
    return h.hexdigest()


def _sha256_of_path(path: str) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()


def _safe_filename(name: str) -> str:
    base = pathlib.Path(name).name
    return re.sub(r'[^\w.\-]', '_', base)[:255]


def _detect_file_type(filename, content_type=''):
    ext = os.path.splitext(filename)[1].lower()
    if ext == '.pdf' or 'pdf' in content_type:
        return 'pdf'
    if ext in ('.docx', '.doc') or 'word' in content_type:
        return 'docx'
    if ext in ('.png', '.jpg', '.jpeg', '.tiff', '.bmp') or 'image' in content_type:
        return 'image'
    return 'other'


class ProjectViewSet(viewsets.ModelViewSet):
    queryset = Project.objects.all()
    serializer_class = ProjectSerializer
    http_method_names = ['get', 'post', 'head', 'options']

    @action(detail=True, methods=['get', 'post'], parser_classes=[MultiPartParser, FormParser])
    def files(self, request, pk=None):
        project = get_object_or_404(Project, pk=pk)

        if request.method == 'GET':
            files = SourceFile.objects.filter(project=project)
            serializer = SourceFileSerializer(files, many=True)
            return Response(serializer.data)

        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)

        if uploaded_file.size > settings.MAX_UPLOAD_SIZE_BYTES:
            mb_limit = settings.MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)
            return Response(
                {'error': f'File exceeds maximum allowed size of {mb_limit} MB.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ext = pathlib.Path(uploaded_file.name).suffix.lower()
        if ext not in settings.ALLOWED_UPLOAD_EXTENSIONS:
            return Response(
                {'error': f'File type "{ext}" is not allowed. Accepted: {", ".join(sorted(settings.ALLOWED_UPLOAD_EXTENSIONS))}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        safe_name = _safe_filename(uploaded_file.name)

        sha256 = _compute_sha256(uploaded_file)
        uploaded_file.seek(0)

        duplicate = SourceFile.objects.filter(project=project, sha256=sha256).first()
        if duplicate:
            serializer = SourceFileSerializer(duplicate)
            return Response(
                {'detail': 'Duplicate file detected', 'file': serializer.data},
                status=status.HTTP_200_OK
            )

        file_type = _detect_file_type(
            uploaded_file.name,
            uploaded_file.content_type or ''
        )

        source_file = SourceFile.objects.create(
            project=project,
            file=uploaded_file,
            original_filename=safe_name,
            file_type=file_type,
            sha256=sha256,
            size_bytes=uploaded_file.size,
            upload_status='pending',
        )

        saved_hash = _sha256_of_path(source_file.file.path)
        if saved_hash != sha256:
            source_file.file.delete(save=False)
            source_file.delete()
            return Response(
                {'error': 'Upload integrity check failed. Please retry.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        if file_type in ('pdf', 'docx'):
            from processing.models import ProcessingJob
            from processing.tasks import process_pdf_file, process_docx_file
            from django.utils import timezone

            job_type = 'pdf_render' if file_type == 'pdf' else 'docx_convert'
            task_fn = process_pdf_file if file_type == 'pdf' else process_docx_file

            job = ProcessingJob.objects.create(
                project=project,
                source_file=source_file,
                job_type=job_type,
                status='queued',
            )
            try:
                result = task_fn.delay(str(source_file.id), str(job.id))
                job.celery_task_id = result.id
                job.save(update_fields=['celery_task_id'])
                source_file.upload_status = 'processing'
                source_file.save(update_fields=['upload_status'])
            except Exception as e:
                logger.error(f"Failed to dispatch {job_type} task for {source_file.id}: {e}")
                job.status = 'failed'
                job.error_message = str(e)
                job.completed_at = timezone.now()
                job.save(update_fields=['status', 'error_message', 'completed_at'])
                source_file.upload_status = 'failed'
                source_file.save(update_fields=['upload_status'])

        serializer = SourceFileSerializer(source_file)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'])
    def jobs(self, request, pk=None):
        project = get_object_or_404(Project, pk=pk)
        from processing.models import ProcessingJob
        from processing.serializers import ProcessingJobSerializer
        jobs = ProcessingJob.objects.filter(project=project)
        serializer = ProcessingJobSerializer(jobs, many=True)
        return Response(serializer.data)


class ProjectAlignmentView(APIView):
    """List or create alignments scoped to a specific project."""

    def get(self, request, pk=None):
        project = get_object_or_404(Project, pk=pk)
        from datasets.models import Alignment
        from datasets.serializers import AlignmentSerializer
        qs = Alignment.objects.select_related(
            'pdf_page', 'rendered_image', 'docx_section'
        ).filter(project=project).order_by('-created_at')
        serializer = AlignmentSerializer(qs, many=True)
        return Response(serializer.data)

    def post(self, request, pk=None):
        project = get_object_or_404(Project, pk=pk)
        from datasets.models import Alignment
        from datasets.serializers import AlignmentSerializer
        data = request.data.copy()
        data['project'] = str(project.id)
        serializer = AlignmentSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        copy = serializer.validated_data.pop('copy_from_docx', False)
        instance = serializer.save()
        if copy and instance.docx_section and not instance.markdown_text:
            instance.markdown_text = instance.docx_section.markdown_text
            instance.save(update_fields=['markdown_text'])
        return Response(AlignmentSerializer(instance).data, status=status.HTTP_201_CREATED)


class ValidateDatasetView(APIView):
    """Run validation checks on approved alignments for a project."""

    def post(self, request, pk=None):
        project = get_object_or_404(Project, pk=pk)
        from datasets.validation import validate_project_dataset
        report = validate_project_dataset(project)
        return Response({
            'total_alignments': report.total_alignments,
            'valid_examples': report.valid_examples,
            'warnings': [w.to_dict() for w in report.warnings],
            'errors': [e.to_dict() for e in report.errors],
        })


@api_view(['GET'])
def project_dashboard(request, pk):
    project = get_object_or_404(Project, pk=pk)

    from processing.models import PDFPage, RenderedPageImage, OCRResult
    from documents.models import DocxSection
    from datasets.models import Alignment, DatasetVersion, ExportJob

    total_pdf_pages = PDFPage.objects.filter(project=project).count()
    rendered_pages = RenderedPageImage.objects.filter(project=project).values('pdf_page').distinct().count()
    docx_sections = DocxSection.objects.filter(project=project).count()
    excluded_pages = PDFPage.objects.filter(project=project, is_excluded=True).count()
    ocr_completed_pages = OCRResult.objects.filter(project=project, status='completed').values('pdf_page').distinct().count()
    pages_with_crops = RenderedPageImage.objects.filter(project=project, variant_type='cropped').values('pdf_page').distinct().count()

    alignments = Alignment.objects.filter(project=project)
    total_alignments = alignments.count()
    approved_alignments = alignments.filter(status='approved').count()
    rejected_alignments = alignments.filter(status='rejected').count()
    needs_review_alignments = alignments.filter(status='needs_review').count()
    raw_alignments = alignments.filter(status='raw').count()

    dataset_versions = DatasetVersion.objects.filter(project=project).count()
    total_exports = ExportJob.objects.filter(project=project).count()

    return Response({
        'total_pdf_pages': total_pdf_pages,
        'rendered_pages': rendered_pages,
        'docx_sections': docx_sections,
        'excluded_pages': excluded_pages,
        'ocr_completed_pages': ocr_completed_pages,
        'pages_with_crops': pages_with_crops,
        'total_alignments': total_alignments,
        'approved_alignments': approved_alignments,
        'rejected_alignments': rejected_alignments,
        'needs_review_alignments': needs_review_alignments,
        'approved_count': approved_alignments,
        'rejected_count': rejected_alignments,
        'needs_review_count': needs_review_alignments,
        'raw_count': raw_alignments,
        'dataset_versions': dataset_versions,
        'total_exports': total_exports,
        'approval_breakdown': {
            'approved_count': approved_alignments,
            'rejected_count': rejected_alignments,
            'needs_review_count': needs_review_alignments,
            'raw_count': raw_alignments,
        },
    })
