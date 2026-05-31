import pytest
from documents.models import DocxSection
from documents.tasks import process_docx_file


@pytest.mark.django_db
def test_process_docx_task_creates_sections(project, source_file_docx):
    process_docx_file.apply(args=[str(source_file_docx.id)])

    sections = DocxSection.objects.filter(source_file=source_file_docx)
    assert sections.count() >= 2


@pytest.mark.django_db
def test_process_docx_task_captures_headings(project, source_file_docx):
    process_docx_file.apply(args=[str(source_file_docx.id)])

    heading_sections = DocxSection.objects.filter(
        source_file=source_file_docx,
        heading__icontains='Introduction',
    )
    assert heading_sections.exists()


@pytest.mark.django_db
def test_process_docx_sets_source_file_completed(project, source_file_docx):
    process_docx_file.apply(args=[str(source_file_docx.id)])

    source_file_docx.refresh_from_db()
    assert source_file_docx.upload_status == 'completed'


@pytest.mark.django_db
def test_process_docx_idempotent(project, source_file_docx):
    process_docx_file.apply(args=[str(source_file_docx.id)])
    first_count = DocxSection.objects.filter(source_file=source_file_docx).count()

    # Running again should replace sections (delete + recreate)
    process_docx_file.apply(args=[str(source_file_docx.id)])
    second_count = DocxSection.objects.filter(source_file=source_file_docx).count()

    assert first_count == second_count
