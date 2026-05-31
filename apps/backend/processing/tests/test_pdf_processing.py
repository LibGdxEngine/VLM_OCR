import pytest
from processing.models import PDFPage, RenderedPageImage, ProcessingJob
from processing.tasks import process_pdf_file


@pytest.mark.django_db
def test_process_pdf_task(project, source_file_pdf, processing_job_pdf):
    process_pdf_file.apply(args=[str(source_file_pdf.id), str(processing_job_pdf.id)])

    processing_job_pdf.refresh_from_db()
    assert processing_job_pdf.status == 'completed'

    pages = PDFPage.objects.filter(source_file=source_file_pdf)
    assert pages.count() == 2

    images = RenderedPageImage.objects.filter(project=project, variant_type='original_render')
    assert images.count() == 2


@pytest.mark.django_db
def test_process_pdf_sets_source_file_completed(project, source_file_pdf, processing_job_pdf):
    process_pdf_file.apply(args=[str(source_file_pdf.id), str(processing_job_pdf.id)])

    source_file_pdf.refresh_from_db()
    assert source_file_pdf.upload_status == 'completed'


@pytest.mark.django_db
def test_process_pdf_idempotent(project, source_file_pdf, processing_job_pdf):
    process_pdf_file.apply(args=[str(source_file_pdf.id), str(processing_job_pdf.id)])

    second_job = ProcessingJob.objects.create(
        project=project,
        source_file=source_file_pdf,
        job_type='pdf_render',
        status='queued',
    )
    process_pdf_file.apply(args=[str(source_file_pdf.id), str(second_job.id)])

    # Should not duplicate PDFPage records
    assert PDFPage.objects.filter(source_file=source_file_pdf).count() == 2
