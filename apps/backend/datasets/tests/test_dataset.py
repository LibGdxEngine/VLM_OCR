import pytest
from datasets.models import DatasetVersion, ExportJob
from datasets.tasks import export_dataset_version


@pytest.mark.django_db
def test_create_dataset_version(api_client, project):
    res = api_client.post(
        '/api/dataset-versions/',
        {
            'project': str(project.id),
            'name': 'v1',
            'description': 'First version',
            'export_format': 'jsonl',
        },
        format='json',
    )
    assert res.status_code == 201
    assert res.data['name'] == 'v1'
    assert res.data['status'] == 'draft'
    assert DatasetVersion.objects.filter(project=project, name='v1').exists()


@pytest.mark.django_db
def test_export_jsonl_task(project):
    version = DatasetVersion.objects.create(
        project=project,
        name='export-test',
        status='draft',
    )
    job = ExportJob.objects.create(
        project=project,
        dataset_version=version,
        export_format='simple_jsonl',
        status='pending',
    )

    export_dataset_version.apply(args=[str(job.id), 'simple_jsonl'])

    job.refresh_from_db()
    assert job.status == 'completed'
    assert job.output_file


@pytest.mark.django_db
def test_export_creates_zip_file(project):
    import os
    from django.conf import settings

    version = DatasetVersion.objects.create(
        project=project,
        name='zip-test',
        status='draft',
    )
    job = ExportJob.objects.create(
        project=project,
        dataset_version=version,
        export_format='simple_jsonl',
        status='pending',
    )

    export_dataset_version.apply(args=[str(job.id), 'simple_jsonl'])

    job.refresh_from_db()
    zip_path = os.path.join(settings.MEDIA_ROOT, str(job.output_file))
    assert os.path.exists(zip_path)


@pytest.mark.django_db
def test_export_prompt_answer_format(project):
    version = DatasetVersion.objects.create(
        project=project,
        name='pa-test',
        status='draft',
    )
    job = ExportJob.objects.create(
        project=project,
        dataset_version=version,
        export_format='prompt_answer_jsonl',
        status='pending',
    )

    export_dataset_version.apply(args=[str(job.id), 'prompt_answer_jsonl'])

    job.refresh_from_db()
    assert job.status == 'completed'
