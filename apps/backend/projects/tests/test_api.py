import pytest
from unittest.mock import MagicMock
from projects.models import Project, SourceFile


def _task_mock(mocker, path):
    m = mocker.patch(path)
    m.return_value = MagicMock(id='fake-celery-task-id')
    return m


@pytest.mark.django_db
def test_create_project(api_client):
    res = api_client.post('/api/projects/', {'name': 'My Project', 'description': 'desc'}, format='json')
    assert res.status_code == 201
    assert res.data['name'] == 'My Project'
    assert Project.objects.filter(name='My Project').exists()


@pytest.mark.django_db
def test_list_projects(api_client, project):
    res = api_client.get('/api/projects/')
    assert res.status_code == 200
    ids = [str(p['id']) for p in res.data['results']]
    assert str(project.id) in ids


@pytest.mark.django_db
def test_upload_pdf_file(api_client, project, sample_pdf_upload, mocker):
    _task_mock(mocker, 'processing.tasks.process_pdf_file.delay')
    res = api_client.post(
        f'/api/projects/{project.id}/files/',
        {'file': sample_pdf_upload},
        format='multipart',
    )
    assert res.status_code == 201
    assert res.data['file_type'] == 'pdf'
    assert SourceFile.objects.filter(project=project, file_type='pdf').exists()


@pytest.mark.django_db
def test_upload_docx_file(api_client, project, sample_docx_upload, mocker):
    _task_mock(mocker, 'processing.tasks.process_docx_file.delay')
    res = api_client.post(
        f'/api/projects/{project.id}/files/',
        {'file': sample_docx_upload},
        format='multipart',
    )
    assert res.status_code == 201
    assert res.data['file_type'] == 'docx'
    assert SourceFile.objects.filter(project=project, file_type='docx').exists()


@pytest.mark.django_db
def test_list_project_files(api_client, project, source_file_pdf):
    res = api_client.get(f'/api/projects/{project.id}/files/')
    assert res.status_code == 200
    assert len(res.data) == 1
    assert res.data[0]['original_filename'] == 'sample.pdf'


@pytest.mark.django_db
def test_duplicate_upload_returns_200(api_client, project, source_file_pdf, sample_pdf_bytes, mocker):
    _task_mock(mocker, 'processing.tasks.process_pdf_file.delay')
    from django.core.files.uploadedfile import SimpleUploadedFile
    dup = SimpleUploadedFile('dup.pdf', sample_pdf_bytes, content_type='application/pdf')
    res = api_client.post(
        f'/api/projects/{project.id}/files/',
        {'file': dup},
        format='multipart',
    )
    assert res.status_code == 200
    assert 'Duplicate' in res.data.get('detail', '')
