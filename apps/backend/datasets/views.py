import json
import os
import random

from django.conf import settings
from django.db import transaction
from django.db.models import Max
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from .models import Alignment, DatasetVersion, TrainingExample, ExportJob, MarkdownRevision, AnnotationSpec, PredictionResult
from .serializers import AlignmentSerializer, DatasetVersionSerializer, TrainingExampleSerializer, ExportJobSerializer, MarkdownRevisionSerializer, AnnotationSpecSerializer, PredictionResultSerializer
from .metrics import compute_cer, compute_wer
from projects.models import Project


class AlignmentViewSet(viewsets.ModelViewSet):
    serializer_class = AlignmentSerializer

    def get_queryset(self):
        qs = Alignment.objects.select_related('pdf_page', 'rendered_image', 'docx_section').all()
        params = self.request.query_params

        project_id = params.get('project')
        if project_id:
            qs = qs.filter(project_id=project_id)

        status_filter = params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)

        search = params.get('search')
        if search:
            qs = qs.filter(markdown_text__icontains=search)

        page_number = params.get('page_number')
        if page_number:
            qs = qs.filter(pdf_page__page_number=page_number)

        source_file = params.get('source_file')
        if source_file:
            qs = qs.filter(pdf_page__source_file_id=source_file)

        is_excluded = params.get('is_excluded')
        if is_excluded is not None:
            qs = qs.filter(pdf_page__is_excluded=(is_excluded.lower() == 'true'))

        has_ocr = params.get('has_ocr')
        if has_ocr is not None:
            from processing.models import OCRResult
            if has_ocr.lower() == 'true':
                qs = qs.filter(pdf_page__ocr_results__status='completed').distinct()
            else:
                qs = qs.exclude(pdf_page__ocr_results__status='completed').distinct()

        has_crop = params.get('has_crop')
        if has_crop is not None:
            if has_crop.lower() == 'true':
                qs = qs.filter(pdf_page__rendered_images__variant_type='cropped').distinct()
            else:
                qs = qs.exclude(pdf_page__rendered_images__variant_type='cropped').distinct()

        return qs.order_by('-created_at')

    def perform_create(self, serializer):
        copy = serializer.validated_data.pop('copy_from_docx', False)
        instance = serializer.save()
        if copy and instance.docx_section and not instance.markdown_text:
            instance.markdown_text = instance.docx_section.markdown_text
            instance.save(update_fields=['markdown_text'])

    def perform_update(self, serializer):
        instance = serializer.instance
        old_text = instance.markdown_text
        new_text = serializer.validated_data.get('markdown_text', old_text)
        updated_instance = serializer.save()
        if new_text != old_text:
            max_rev = MarkdownRevision.objects.filter(alignment=updated_instance).aggregate(
                Max('revision_number')
            )['revision_number__max'] or 0
            MarkdownRevision.objects.create(
                project=updated_instance.project,
                alignment=updated_instance,
                markdown_text=new_text,
                revision_number=max_rev + 1,
            )

    @action(detail=True, methods=['get'], url_path='revisions')
    def revisions(self, request, pk=None):
        alignment = self.get_object()
        revs = MarkdownRevision.objects.filter(alignment=alignment).order_by('revision_number')
        return Response(MarkdownRevisionSerializer(revs, many=True).data)

    @action(detail=True, methods=['post'], url_path='restore-revision/(?P<revision_id>[^/.]+)')
    def restore_revision(self, request, pk=None, revision_id=None):
        alignment = self.get_object()
        revision = get_object_or_404(MarkdownRevision, id=revision_id, alignment=alignment)
        alignment.markdown_text = revision.markdown_text
        alignment.save(update_fields=['markdown_text', 'updated_at'])
        max_rev = MarkdownRevision.objects.filter(alignment=alignment).aggregate(
            Max('revision_number')
        )['revision_number__max'] or 0
        MarkdownRevision.objects.create(
            project=alignment.project,
            alignment=alignment,
            markdown_text=revision.markdown_text,
            revision_number=max_rev + 1,
            edited_by_name='restore',
        )
        return Response(AlignmentSerializer(alignment).data)

    @action(detail=False, methods=['post'], url_path='bulk-create')
    def bulk_create(self, request):
        project_id = request.data.get('project')
        page_ids = request.data.get('page_ids', [])
        docx_section_ids = request.data.get('docx_section_ids', [])

        if not project_id:
            return Response({'error': 'project is required'}, status=status.HTTP_400_BAD_REQUEST)
        if not page_ids:
            return Response({'error': 'page_ids is required'}, status=status.HTTP_400_BAD_REQUEST)

        created = []
        for i, page_id in enumerate(page_ids):
            data = {
                'project': project_id,
                'pdf_page': page_id,
                'markdown_text': '',
                'status': 'raw',
            }
            if docx_section_ids and i < len(docx_section_ids):
                data['docx_section'] = docx_section_ids[i]

            serializer = self.get_serializer(data=data)
            serializer.is_valid(raise_exception=True)
            self.perform_create(serializer)
            created.append(serializer.data)

        return Response(created, status=status.HTTP_201_CREATED)


class DatasetVersionViewSet(viewsets.ModelViewSet):
    queryset = DatasetVersion.objects.all()
    serializer_class = DatasetVersionSerializer

    @action(detail=True, methods=['post'], url_path='export')
    def export(self, request, pk=None):
        version = self.get_object()
        fmt = request.data.get('format', '')
        valid_formats = ['simple_jsonl', 'prompt_answer_jsonl', 'conversation_jsonl', 'full_json', 'hf_dataset']
        if fmt not in valid_formats:
            return Response(
                {'error': f'Invalid format. Choose from: {valid_formats}'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not version.examples.exists():
            return Response(
                {'error': 'Dataset version has no examples'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job = ExportJob.objects.create(
            project=version.project,
            dataset_version=version,
            export_format=fmt,
            status='pending',
        )

        from datasets.tasks import export_dataset_version
        export_dataset_version.delay(str(job.id), fmt)

        return Response(ExportJobSerializer(job).data, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['get'], url_path='exports')
    def exports(self, request, pk=None):
        version = self.get_object()
        jobs = ExportJob.objects.filter(dataset_version=version).order_by('-created_at')
        return Response(ExportJobSerializer(jobs, many=True).data)


class TrainingExampleViewSet(viewsets.ModelViewSet):
    serializer_class = TrainingExampleSerializer

    def get_queryset(self):
        qs = TrainingExample.objects.select_related('alignment__pdf_page', 'alignment__docx_section')
        qs = qs.filter(alignment__pdf_page__is_excluded=False)
        qs = qs.exclude(alignment__docx_section__isnull=False, alignment__docx_section__is_excluded=True)
        return qs


class ExportJobViewSet(viewsets.ModelViewSet):
    queryset = ExportJob.objects.all()
    serializer_class = ExportJobSerializer

    @action(detail=True, methods=['get'], url_path='download')
    def download(self, request, pk=None):
        job = self.get_object()
        if job.status != 'completed' or not job.output_file:
            return Response({'error': 'Export not ready'}, status=status.HTTP_404_NOT_FOUND)

        file_path = job.output_file.path
        response = FileResponse(open(file_path, 'rb'), content_type='application/zip')
        response['Content-Disposition'] = f'attachment; filename="{os.path.basename(file_path)}"'
        return response


@api_view(['GET', 'POST'])
def project_dataset_versions(request, project_id):
    project = get_object_or_404(Project, pk=project_id)

    if request.method == 'GET':
        versions = DatasetVersion.objects.filter(project=project).order_by('-created_at')
        return Response(DatasetVersionSerializer(versions, many=True).data)

    name = request.data.get('name')
    description = request.data.get('description', '')
    annotation_spec_version = request.data.get('annotation_spec_version', '1.0')
    include_statuses = request.data.get('include_statuses', ['approved'])
    image_variant_preference = request.data.get('image_variant_preference', 'cropped')
    split_strategy = request.data.get('split_strategy', 'simple_ratio')
    train_ratio = float(request.data.get('train_ratio', 0.8))
    validation_ratio = float(request.data.get('validation_ratio', 0.1))
    test_ratio = float(request.data.get('test_ratio', 0.1))

    if not name:
        return Response({'error': 'name is required'}, status=status.HTTP_400_BAD_REQUEST)

    if abs(train_ratio + validation_ratio + test_ratio - 1.0) > 0.001:
        return Response({'error': 'train_ratio + validation_ratio + test_ratio must equal 1.0'}, status=status.HTTP_400_BAD_REQUEST)

    alignments = list(
        Alignment.objects.filter(
            project=project,
            status__in=include_statuses,
            pdf_page__is_excluded=False,
        ).select_related('pdf_page', 'pdf_page__source_file').prefetch_related('pdf_page__rendered_images')
    )

    if not alignments:
        return Response({'error': 'No alignments found with the specified statuses'}, status=status.HTTP_400_BAD_REQUEST)

    annotation_spec_id = request.data.get('annotation_spec_id')
    annotation_spec = None
    if annotation_spec_id:
        annotation_spec = get_object_or_404(AnnotationSpec, pk=annotation_spec_id, project=project)

    version = DatasetVersion.objects.create(
        project=project,
        name=name,
        description=description,
        annotation_spec=annotation_spec,
        annotation_spec_version=annotation_spec_version,
        status='ready',
    )

    if split_strategy == 'by_document':
        splits = _assign_splits_by_document(alignments, train_ratio, validation_ratio)
    else:
        splits = _assign_splits_simple(alignments, train_ratio, validation_ratio)

    source_files = set()
    image_variants_used = set()
    examples = []

    for alignment, split in zip(alignments, splits):
        rendered_image = _select_image_variant(alignment, image_variant_preference)
        if rendered_image:
            image_variants_used.add(rendered_image.variant_type)
        source_files.add(alignment.pdf_page.source_file.original_filename)

        example = TrainingExample(
            dataset_version=version,
            alignment=alignment,
            target_markdown=alignment.markdown_text,
            split=split,
            prompt='Convert this page to clean Markdown.',
            metadata={
                'source_file': alignment.pdf_page.source_file.original_filename,
                'page_number': alignment.pdf_page.page_number,
                'image_variant': rendered_image.variant_type if rendered_image else None,
                'rendered_image_id': str(rendered_image.id) if rendered_image else None,
            },
        )
        if rendered_image and rendered_image.image:
            example.image = rendered_image.image
        examples.append(example)

    TrainingExample.objects.bulk_create(examples)

    train_count = sum(1 for s in splits if s == 'train')
    validation_count = sum(1 for s in splits if s == 'validation')
    test_count = sum(1 for s in splits if s == 'test')
    excluded_pages_count = Alignment.objects.filter(project=project, pdf_page__is_excluded=True).count()

    version.statistics = {
        'number_of_examples': len(examples),
        'train_count': train_count,
        'validation_count': validation_count,
        'test_count': test_count,
        'source_files': sorted(source_files),
        'excluded_pages': excluded_pages_count,
        'image_variant_used': sorted(image_variants_used),
    }
    version.save(update_fields=['statistics'])

    return Response(DatasetVersionSerializer(version).data, status=status.HTTP_201_CREATED)


def _select_image_variant(alignment, preference):
    rendered_images = list(alignment.pdf_page.rendered_images.all())
    if not rendered_images:
        return alignment.rendered_image
    for img in rendered_images:
        if img.variant_type == preference:
            return img
    for img in rendered_images:
        if img.variant_type == 'original_render':
            return img
    return rendered_images[0]


def _assign_splits_simple(alignments, train_ratio, validation_ratio):
    n = len(alignments)
    train_end = int(n * train_ratio)
    val_end = train_end + int(n * validation_ratio)

    indices = list(range(n))
    random.shuffle(indices)

    splits = [''] * n
    for i, idx in enumerate(indices):
        if i < train_end:
            splits[idx] = 'train'
        elif i < val_end:
            splits[idx] = 'validation'
        else:
            splits[idx] = 'test'
    return splits


def _assign_splits_by_document(alignments, train_ratio, validation_ratio):
    doc_groups = {}
    for alignment in alignments:
        doc_id = str(alignment.pdf_page.source_file_id)
        if doc_id not in doc_groups:
            doc_groups[doc_id] = []
        doc_groups[doc_id].append(alignment)

    doc_ids = list(doc_groups.keys())
    random.shuffle(doc_ids)
    n_docs = len(doc_ids)
    train_end = int(n_docs * train_ratio)
    val_end = train_end + int(n_docs * validation_ratio)

    split_map = {}
    for i, doc_id in enumerate(doc_ids):
        split = 'train' if i < train_end else ('validation' if i < val_end else 'test')
        for alignment in doc_groups[doc_id]:
            split_map[alignment.id] = split

    return [split_map[a.id] for a in alignments]


@api_view(['POST'])
def trigger_export(request, version_id):
    version = get_object_or_404(DatasetVersion, pk=version_id)

    export_format = request.data.get('format', 'simple_jsonl')
    valid_formats = {'simple_jsonl', 'prompt_answer_jsonl', 'conversation_jsonl', 'full_json', 'hf_dataset'}

    if export_format not in valid_formats:
        return Response(
            {'error': f'Invalid format. Must be one of: {", ".join(sorted(valid_formats))}'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not version.examples.exists():
        return Response({'error': 'DatasetVersion has no examples'}, status=status.HTTP_400_BAD_REQUEST)

    job = ExportJob.objects.create(
        project=version.project,
        dataset_version=version,
        export_format=export_format,
        status='pending',
    )

    from datasets.tasks import export_dataset_version
    export_dataset_version.delay(str(job.id), export_format)

    return Response(ExportJobSerializer(job).data, status=status.HTTP_202_ACCEPTED)


@api_view(['GET'])
def list_version_exports(request, version_id):
    version = get_object_or_404(DatasetVersion, pk=version_id)
    jobs = ExportJob.objects.filter(dataset_version=version).order_by('-created_at')
    return Response(ExportJobSerializer(jobs, many=True).data)


@api_view(['GET'])
def download_export(request, job_id):
    job = get_object_or_404(ExportJob, pk=job_id)
    if job.status != 'completed' or not job.output_file:
        return Response({'error': 'Export not ready'}, status=status.HTTP_400_BAD_REQUEST)

    media_root = os.path.realpath(settings.MEDIA_ROOT)
    file_path = os.path.realpath(os.path.join(media_root, str(job.output_file)))
    if not file_path.startswith(media_root + os.sep):
        return Response({'error': 'Invalid file path'}, status=status.HTTP_400_BAD_REQUEST)
    if not os.path.exists(file_path):
        return Response({'error': 'Export file not found'}, status=status.HTTP_404_NOT_FOUND)

    response = FileResponse(open(file_path, 'rb'), content_type='application/zip')
    response['Content-Disposition'] = f'attachment; filename="{os.path.basename(file_path)}"'
    return response


@api_view(['GET'])
def project_dashboard(request, project_id):
    project = get_object_or_404(Project, pk=project_id)
    from processing.models import PDFPage, RenderedPageImage, OCRResult
    from documents.models import DocxSection

    total_pdf_pages = PDFPage.objects.filter(project=project).count()
    rendered_pages = RenderedPageImage.objects.filter(project=project, variant_type='original_render').values('pdf_page').distinct().count()
    docx_sections = DocxSection.objects.filter(project=project).count()

    alignments_qs = Alignment.objects.filter(project=project)
    total_alignments = alignments_qs.count()
    approved_count = alignments_qs.filter(status='approved').count()
    rejected_count = alignments_qs.filter(status='rejected').count()
    needs_review_count = alignments_qs.filter(status='needs_review').count()
    raw_count = alignments_qs.filter(status='raw').count()

    excluded_pages = PDFPage.objects.filter(project=project, is_excluded=True).count()
    ocr_completed_pages = OCRResult.objects.filter(project=project, status='completed').values('pdf_page').distinct().count()
    pages_with_crops = RenderedPageImage.objects.filter(project=project, variant_type='cropped').values('pdf_page').distinct().count()
    dataset_versions = DatasetVersion.objects.filter(project=project).count()
    total_exports = ExportJob.objects.filter(project=project).count()

    return Response({
        'total_pdf_pages': total_pdf_pages,
        'rendered_pages': rendered_pages,
        'docx_sections': docx_sections,
        'total_alignments': total_alignments,
        'approved_count': approved_count,
        'rejected_count': rejected_count,
        'needs_review_count': needs_review_count,
        'raw_count': raw_count,
        'excluded_pages': excluded_pages,
        'ocr_completed_pages': ocr_completed_pages,
        'pages_with_crops': pages_with_crops,
        'dataset_versions': dataset_versions,
        'total_exports': total_exports,
    })


@api_view(['GET', 'POST'])
def project_annotation_specs(request, project_id):
    project = get_object_or_404(Project, pk=project_id)

    if request.method == 'GET':
        specs = AnnotationSpec.objects.filter(project=project)
        return Response(AnnotationSpecSerializer(specs, many=True).data)

    data = request.data.copy()
    data['project'] = str(project.id)
    serializer = AnnotationSpecSerializer(data=data)
    serializer.is_valid(raise_exception=True)
    serializer.save(project=project)
    return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(['GET', 'PATCH', 'DELETE'])
def annotation_spec_detail(request, spec_id):
    spec = get_object_or_404(AnnotationSpec, pk=spec_id)

    if request.method == 'GET':
        return Response(AnnotationSpecSerializer(spec).data)

    if request.method == 'PATCH':
        serializer = AnnotationSpecSerializer(spec, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    spec.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['POST'])
def set_active_spec(request, spec_id):
    spec = get_object_or_404(AnnotationSpec, pk=spec_id)
    with transaction.atomic():
        AnnotationSpec.objects.filter(project=spec.project).update(is_active=False)
        spec.is_active = True
        spec.save(update_fields=['is_active'])
    return Response(AnnotationSpecSerializer(spec).data)


@api_view(['GET'])
def active_spec(request, project_id):
    project = get_object_or_404(Project, pk=project_id)
    spec = get_object_or_404(AnnotationSpec, project=project, is_active=True)
    return Response(AnnotationSpecSerializer(spec).data)


@api_view(['POST'])
def import_predictions(request, version_id):
    version = get_object_or_404(DatasetVersion, pk=version_id)

    uploaded_file = request.FILES.get('file')
    if not uploaded_file:
        return Response({'error': 'file is required'}, status=status.HTTP_400_BAD_REQUEST)

    model_name = request.data.get('model_name', '')
    run_name = request.data.get('run_name', '')

    examples = list(version.examples.all())
    if not examples:
        return Response({'error': 'DatasetVersion has no training examples'}, status=status.HTTP_400_BAD_REQUEST)

    image_path_map = {}
    for ex in examples:
        if ex.image:
            image_path_map[str(ex.image)] = ex
            image_path_map[os.path.basename(str(ex.image))] = ex

    imported = 0
    skipped = 0
    errors = []
    valid_line_index = 0

    content = uploaded_file.read().decode('utf-8')
    for line in content.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
            image_ref = row.get('image', '')
            prediction_text = row.get('prediction', '')

            example = image_path_map.get(image_ref) or image_path_map.get(os.path.basename(image_ref))
            if not example and valid_line_index < len(examples):
                example = examples[valid_line_index]

            if not example:
                skipped += 1
                continue

            PredictionResult.objects.create(
                project=version.project,
                dataset_version=version,
                training_example=example,
                prediction_text=prediction_text,
                model_name=model_name,
                run_name=run_name,
                target_markdown=example.target_markdown,
            )
            imported += 1
        except Exception as e:
            errors.append(f'Line {valid_line_index + 1}: {str(e)}')
            skipped += 1
        finally:
            valid_line_index += 1

    return Response({'imported': imported, 'skipped': skipped, 'errors': errors})


@api_view(['GET'])
def list_version_predictions(request, version_id):
    version = get_object_or_404(DatasetVersion, pk=version_id)
    preds = list(PredictionResult.objects.filter(dataset_version=version).select_related('training_example').order_by('-created_at'))
    # Enrich target_markdown from training_example if empty
    for pred in preds:
        if not pred.target_markdown and pred.training_example:
            pred.target_markdown = pred.training_example.target_markdown or ''
    return Response(PredictionResultSerializer(preds, many=True).data)


@api_view(['POST'])
def evaluate_predictions(request, version_id):
    version = get_object_or_404(DatasetVersion, pk=version_id)

    predictions = list(
        PredictionResult.objects.filter(dataset_version=version)
        .select_related('training_example')
    )

    if not predictions:
        return Response({'error': 'No predictions to evaluate'}, status=status.HTTP_400_BAD_REQUEST)

    results = []

    for pred in predictions:
        if pred.training_example:
            target = pred.training_example.target_markdown or ''
        else:
            target = pred.target_markdown or ''

        cer_val = compute_cer(target, pred.prediction_text)
        wer_val = compute_wer(target, pred.prediction_text)
        exact = pred.prediction_text.strip() == target.strip()

        pred.cer = cer_val
        pred.wer = wer_val
        pred.exact_match = exact
        pred.target_markdown = target

        results.append({
            'id': str(pred.id),
            'cer': cer_val,
            'wer': wer_val,
            'exact_match': exact,
            'prediction_snippet': pred.prediction_text[:100],
            'target_snippet': target[:100],
        })

    _BATCH = 500
    for i in range(0, len(predictions), _BATCH):
        PredictionResult.objects.bulk_update(
            predictions[i:i + _BATCH], ['cer', 'wer', 'exact_match', 'target_markdown']
        )

    evaluated = len(predictions)
    avg_cer = sum(r['cer'] for r in results) / evaluated if evaluated else 0.0
    avg_wer = sum(r['wer'] for r in results) / evaluated if evaluated else 0.0
    exact_match_rate = sum(1 for r in results if r['exact_match']) / evaluated if evaluated else 0.0

    worst = sorted(results, key=lambda x: x['cer'], reverse=True)[:10]

    summary = {
        'avg_cer': round(avg_cer, 4),
        'avg_wer': round(avg_wer, 4),
        'exact_match_rate': round(exact_match_rate, 4),
        'total_evaluated': evaluated,
        'worst_examples': worst,
    }

    with transaction.atomic():
        locked = DatasetVersion.objects.select_for_update().get(pk=version_id)
        stats = locked.statistics if isinstance(locked.statistics, dict) else {}
        stats['evaluation_summary'] = summary
        locked.statistics = stats
        locked.save(update_fields=['statistics'])

    return Response(summary)


@api_view(['GET'])
def evaluation_summary(request, version_id):
    version = get_object_or_404(DatasetVersion, pk=version_id)
    summary = (version.statistics or {}).get('evaluation_summary')
    if summary is None:
        return Response({'error': 'No evaluation has been run yet'}, status=status.HTTP_404_NOT_FOUND)
    return Response(summary)


class PredictionResultViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = PredictionResultSerializer

    def get_queryset(self):
        qs = PredictionResult.objects.select_related('training_example__alignment__pdf_page').all()
        version_id = self.request.query_params.get('dataset_version')
        if version_id:
            qs = qs.filter(dataset_version_id=version_id)
        return qs.order_by('-created_at')
