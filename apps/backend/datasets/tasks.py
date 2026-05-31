import json
import logging
import os
import shutil
import zipfile

from celery import shared_task
from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def export_dataset_version(self, export_job_id: str, export_format: str = None):
    """Export a DatasetVersion to a zip file."""
    from datasets.models import ExportJob, TrainingExample

    try:
        job = ExportJob.objects.select_related('dataset_version__project').get(id=export_job_id)
    except ExportJob.DoesNotExist:
        logger.error(f"ExportJob {export_job_id} not found")
        return

    # Allow export_format to be passed explicitly or read from the job
    if export_format is None:
        export_format = job.export_format

    job.status = 'running'
    job.save(update_fields=['status'])

    try:
        version = job.dataset_version
        examples = list(
            TrainingExample.objects.filter(dataset_version=version)
            .select_related('alignment__pdf_page__source_file', 'dataset_version__project')
            .order_by('split', 'created_at')
        )

        export_dir = os.path.join(settings.MEDIA_ROOT, 'export_tmp', str(job.id))
        os.makedirs(export_dir, exist_ok=True)

        # Build records; for non-HF formats also copy images to a flat images/ dir
        all_records = []
        split_records = {'train': [], 'validation': [], 'test': []}

        if export_format == 'hf_dataset':
            _write_hf_dataset(export_dir, examples, version)
        else:
            images_dir = os.path.join(export_dir, 'images')
            os.makedirs(images_dir, exist_ok=True)

            for example in examples:
                image_rel_path = _copy_example_image(example, images_dir)
                record = _format_record(example, export_format, image_rel_path, version)
                all_records.append(record)
                if example.split in split_records:
                    split_records[example.split].append(record)

            is_json = export_format == 'full_json'

            # Write main data file
            _write_data_file(export_dir, 'dataset', all_records, is_json)

            # Write split files
            for split, records in split_records.items():
                if records:
                    _write_data_file(export_dir, split, records, is_json)

            # manifest.json
            manifest = {
                'version': str(version.id),
                'name': version.name,
                'description': version.description,
                'annotation_spec_version': version.annotation_spec_version,
                'export_format': export_format,
                'project': version.project.name,
                'total_examples': len(all_records),
                'created_at': timezone.now().isoformat(),
            }
            with open(os.path.join(export_dir, 'manifest.json'), 'w', encoding='utf-8') as f:
                json.dump(manifest, f, ensure_ascii=False, indent=2)

            # statistics.json
            with open(os.path.join(export_dir, 'statistics.json'), 'w', encoding='utf-8') as f:
                json.dump(version.statistics, f, ensure_ascii=False, indent=2)

        # Zip
        zip_dir = os.path.join(settings.MEDIA_ROOT, 'exports')
        os.makedirs(zip_dir, exist_ok=True)
        zip_filename = f'export_{str(version.id)[:8]}_{export_format}.zip'
        zip_path = os.path.join(zip_dir, zip_filename)

        with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            for root, _dirs, files in os.walk(export_dir):
                for file in files:
                    file_path = os.path.join(root, file)
                    arcname = os.path.relpath(file_path, export_dir)
                    zf.write(file_path, arcname)

        rel_path = os.path.relpath(zip_path, settings.MEDIA_ROOT)
        job.output_file = rel_path
        job.status = 'completed'
        job.completed_at = timezone.now()
        job.save(update_fields=['output_file', 'status', 'completed_at'])

    except Exception as exc:
        logger.error(f"Export job {export_job_id} failed: {exc}", exc_info=True)
        shutil.rmtree(os.path.join(settings.MEDIA_ROOT, 'export_tmp', str(job.id)), ignore_errors=True)
        if self.request.retries >= self.max_retries:
            try:
                job.status = 'failed'
                job.error_message = str(exc)
                job.completed_at = timezone.now()
                job.save(update_fields=['status', 'error_message', 'completed_at'])
            except Exception:
                logger.error(f"Failed to mark export job {export_job_id} as failed", exc_info=True)
            return
        try:
            job.status = 'pending'
            job.save(update_fields=['status'])
        except Exception:
            logger.warning(f"Could not reset export job {export_job_id} to pending before retry")
        raise self.retry(exc=exc, countdown=30)
    else:
        shutil.rmtree(os.path.join(settings.MEDIA_ROOT, 'export_tmp', str(job.id)), ignore_errors=True)


def _write_hf_dataset(export_dir, examples, version):
    """Write HuggingFace-style dataset layout."""
    split_examples = {'train': [], 'validation': [], 'test': []}
    for example in examples:
        if example.split in split_examples:
            split_examples[example.split].append(example)

    splits_present = [s for s, exs in split_examples.items() if exs]
    if not splits_present:
        splits_present = ['train']

    for split in splits_present:
        split_dir = os.path.join(export_dir, split)
        images_subdir = os.path.join(split_dir, 'images')
        os.makedirs(images_subdir, exist_ok=True)

        metadata_rows = []
        for example in split_examples.get(split, []):
            page_number = (example.metadata or {}).get('page_number', 0)
            dest_filename = f'page_{page_number:03d}.png'
            dest_path = os.path.join(images_subdir, dest_filename)

            image_copied = False
            if example.image:
                src = os.path.join(settings.MEDIA_ROOT, str(example.image))
                if os.path.exists(src):
                    shutil.copy2(src, dest_path)
                    image_copied = True

            if image_copied:
                metadata_rows.append({
                    'file_name': f'images/{dest_filename}',
                    'text': example.target_markdown,
                })

        with open(os.path.join(split_dir, 'metadata.jsonl'), 'w', encoding='utf-8') as f:
            for row in metadata_rows:
                f.write(json.dumps(row, ensure_ascii=False) + '\n')

    # dataset_info.json
    split_counts = {
        'train': len(split_examples['train']),
        'validation': len(split_examples['validation']),
        'test': len(split_examples['test']),
    }
    dataset_info = {
        'dataset_name': version.name,
        'description': version.description,
        'split_counts': split_counts,
        'format': 'hf_dataset',
        'created_at': timezone.now().isoformat(),
    }
    with open(os.path.join(export_dir, 'dataset_info.json'), 'w', encoding='utf-8') as f:
        json.dump(dataset_info, f, ensure_ascii=False, indent=2)

    # README.md with HF dataset card YAML header
    total = sum(split_counts.values())
    readme_content = (
        '---\n'
        'task_categories:\n'
        '- image-to-text\n'
        'language:\n'
        '- en\n'
        f'pretty_name: {version.name}\n'
        '---\n\n'
        f'# {version.name}\n\n'
        f'{version.description or "A dataset for OCR training."}\n\n'
        '## Dataset Info\n\n'
        f'- **Format**: HuggingFace image-text dataset\n'
        f'- **Total examples**: {total}\n'
        f'- **Train**: {split_counts["train"]}\n'
        f'- **Validation**: {split_counts["validation"]}\n'
        f'- **Test**: {split_counts["test"]}\n'
    )
    with open(os.path.join(export_dir, 'README.md'), 'w', encoding='utf-8') as f:
        f.write(readme_content)


def _copy_example_image(example, images_dir):
    if not example.image:
        return None
    src = os.path.join(settings.MEDIA_ROOT, str(example.image))
    if not os.path.exists(src):
        return None
    filename = os.path.basename(str(example.image))
    dst = os.path.join(images_dir, filename)
    if not os.path.exists(dst):
        shutil.copy2(src, dst)
    return f'images/{filename}'


def _write_data_file(directory, name, records, is_json):
    if is_json:
        path = os.path.join(directory, f'{name}.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(records, f, ensure_ascii=False, indent=2)
    else:
        path = os.path.join(directory, f'{name}.jsonl')
        with open(path, 'w', encoding='utf-8') as f:
            for record in records:
                f.write(json.dumps(record, ensure_ascii=False) + '\n')


def _format_record(example, export_format, image_rel_path, version):
    prompt = example.prompt or 'Convert this page to clean Markdown.'
    if export_format == 'simple_jsonl':
        return {'image': image_rel_path, 'text': example.target_markdown}
    if export_format == 'prompt_answer_jsonl':
        return {'image': image_rel_path, 'prompt': prompt, 'answer': example.target_markdown}
    if export_format == 'conversation_jsonl':
        return {
            'messages': [
                {
                    'role': 'user',
                    'content': [
                        {'type': 'image', 'image': image_rel_path},
                        {'type': 'text', 'text': prompt},
                    ],
                },
                {'role': 'assistant', 'content': example.target_markdown},
            ]
        }
    # full_json
    meta = example.metadata or {}
    return {
        'id': str(example.id),
        'image': image_rel_path,
        'prompt': prompt,
        'answer': example.target_markdown,
        'split': example.split,
        'metadata': meta,
        'project': version.project.name,
        'source_file': meta.get('source_file'),
        'page_number': meta.get('page_number'),
        'preprocessing': meta.get('image_variant'),
    }
