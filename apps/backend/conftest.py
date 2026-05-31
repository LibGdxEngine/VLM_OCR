import hashlib
import io

import pytest
from rest_framework.test import APIClient


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def project(db):
    from projects.models import Project
    return Project.objects.create(name='Test Project', description='For testing')


@pytest.fixture
def source_file_pdf(db, project, sample_pdf_bytes):
    from django.core.files.uploadedfile import SimpleUploadedFile
    from projects.models import SourceFile
    uploaded = SimpleUploadedFile('sample.pdf', sample_pdf_bytes, content_type='application/pdf')
    return SourceFile.objects.create(
        project=project,
        file=uploaded,
        original_filename='sample.pdf',
        file_type='pdf',
        sha256=_sha256(sample_pdf_bytes),
        size_bytes=len(sample_pdf_bytes),
        upload_status='pending',
    )


@pytest.fixture
def source_file_docx(db, project, sample_docx_bytes):
    from django.core.files.uploadedfile import SimpleUploadedFile
    from projects.models import SourceFile
    uploaded = SimpleUploadedFile(
        'sample.docx',
        sample_docx_bytes,
        content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )
    return SourceFile.objects.create(
        project=project,
        file=uploaded,
        original_filename='sample.docx',
        file_type='docx',
        sha256=_sha256(sample_docx_bytes),
        size_bytes=len(sample_docx_bytes),
        upload_status='pending',
    )


@pytest.fixture
def pdf_page(db, project, source_file_pdf):
    from processing.models import PDFPage
    return PDFPage.objects.create(
        project=project,
        source_file=source_file_pdf,
        page_number=1,
        width=612.0,
        height=792.0,
    )


@pytest.fixture
def processing_job_pdf(db, project, source_file_pdf):
    from processing.models import ProcessingJob
    return ProcessingJob.objects.create(
        project=project,
        source_file=source_file_pdf,
        job_type='pdf_render',
        status='queued',
    )


@pytest.fixture
def processing_job_docx(db, project, source_file_docx):
    from processing.models import ProcessingJob
    return ProcessingJob.objects.create(
        project=project,
        source_file=source_file_docx,
        job_type='docx_convert',
        status='queued',
    )


@pytest.fixture
def sample_pdf_bytes():
    import fitz
    doc = fitz.open()
    p1 = doc.new_page(width=612, height=792)
    p1.insert_text((72, 700), 'Page one content for testing')
    p2 = doc.new_page(width=612, height=792)
    p2.insert_text((72, 700), 'Page two content for testing')
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture
def sample_docx_bytes():
    from docx import Document
    doc = Document()
    doc.add_heading('Introduction', level=1)
    doc.add_paragraph('This is the first paragraph of the introduction.')
    doc.add_heading('Chapter Two', level=1)
    doc.add_paragraph('This is the second paragraph, under chapter two.')
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


@pytest.fixture
def sample_pdf_upload(sample_pdf_bytes):
    from django.core.files.uploadedfile import SimpleUploadedFile
    return SimpleUploadedFile('upload.pdf', sample_pdf_bytes, content_type='application/pdf')


@pytest.fixture
def sample_docx_upload(sample_docx_bytes):
    from django.core.files.uploadedfile import SimpleUploadedFile
    return SimpleUploadedFile(
        'upload.docx',
        sample_docx_bytes,
        content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )
