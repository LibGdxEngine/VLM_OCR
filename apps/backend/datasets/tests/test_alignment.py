import pytest
from datasets.models import Alignment, MarkdownRevision


@pytest.mark.django_db
def test_create_alignment_via_api(api_client, project, pdf_page):
    res = api_client.post(
        f'/api/projects/{project.id}/alignments/',
        {
            'pdf_page': str(pdf_page.id),
            'markdown_text': 'Initial markdown content',
        },
        format='json',
    )
    assert res.status_code == 201
    assert res.data['status'] == 'raw'
    assert Alignment.objects.filter(project=project).count() == 1


@pytest.mark.django_db
def test_create_alignment_defaults_to_raw_status(api_client, project, pdf_page):
    res = api_client.post(
        f'/api/projects/{project.id}/alignments/',
        {'pdf_page': str(pdf_page.id)},
        format='json',
    )
    assert res.status_code == 201
    alignment = Alignment.objects.get(id=res.data['id'])
    assert alignment.status == 'raw'


@pytest.mark.django_db
def test_list_alignments(api_client, project, pdf_page):
    Alignment.objects.create(project=project, pdf_page=pdf_page, markdown_text='hello')
    res = api_client.get(f'/api/alignments/?project={project.id}')
    assert res.status_code == 200
    assert len(res.data['results']) == 1


@pytest.mark.django_db
def test_create_markdown_revision_on_update(api_client, project, pdf_page):
    alignment = Alignment.objects.create(
        project=project,
        pdf_page=pdf_page,
        markdown_text='original text',
    )

    res = api_client.patch(
        f'/api/alignments/{alignment.id}/',
        {'markdown_text': 'updated text'},
        format='json',
    )
    assert res.status_code == 200

    revisions = MarkdownRevision.objects.filter(alignment=alignment)
    assert revisions.count() == 1
    rev = revisions.first()
    assert rev.revision_number == 1
    assert rev.markdown_text == 'updated text'


@pytest.mark.django_db
def test_revision_number_increments(api_client, project, pdf_page):
    alignment = Alignment.objects.create(
        project=project,
        pdf_page=pdf_page,
        markdown_text='v0',
    )

    api_client.patch(f'/api/alignments/{alignment.id}/', {'markdown_text': 'v1'}, format='json')
    api_client.patch(f'/api/alignments/{alignment.id}/', {'markdown_text': 'v2'}, format='json')

    revisions = MarkdownRevision.objects.filter(alignment=alignment).order_by('revision_number')
    assert revisions.count() == 2
    assert revisions[0].revision_number == 1
    assert revisions[1].revision_number == 2


@pytest.mark.django_db
def test_validate_dataset_endpoint(api_client, project):
    res = api_client.post(f'/api/projects/{project.id}/validate-dataset/')
    assert res.status_code == 200
    assert 'total_alignments' in res.data
    assert 'valid_examples' in res.data
    assert 'warnings' in res.data
    assert 'errors' in res.data
    assert res.data['total_alignments'] == 0
