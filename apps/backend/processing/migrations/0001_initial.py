import django.db.models.deletion
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('projects', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='PDFPage',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('page_number', models.IntegerField()),
                ('width', models.FloatField(default=0)),
                ('height', models.FloatField(default=0)),
                ('rotation', models.IntegerField(default=0)),
                ('is_excluded', models.BooleanField(default=False)),
                ('exclusion_reason', models.TextField(blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='pdf_pages', to='projects.project')),
                ('source_file', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='pdf_pages', to='projects.sourcefile')),
            ],
            options={
                'ordering': ['page_number'],
                'unique_together': {('source_file', 'page_number')},
            },
        ),
        migrations.CreateModel(
            name='RenderedPageImage',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('image', models.ImageField(upload_to='rendered/%Y/%m/%d/')),
                ('variant_type', models.CharField(choices=[('original_render', 'Original Render'), ('cropped', 'Cropped'), ('deskewed', 'Deskewed'), ('binarized', 'Binarized'), ('denoised', 'Denoised')], default='original_render', max_length=20)),
                ('dpi', models.IntegerField(default=300)),
                ('width', models.IntegerField(default=0)),
                ('height', models.IntegerField(default=0)),
                ('preprocessing_settings', models.JSONField(blank=True, default=dict)),
                ('sha256', models.CharField(db_index=True, max_length=64)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('pdf_page', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='rendered_images', to='processing.pdfpage')),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='rendered_images', to='projects.project')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='OCRResult',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('engine', models.CharField(choices=[('tesseract', 'Tesseract')], default='tesseract', max_length=20)),
                ('language', models.CharField(default='eng', max_length=50)),
                ('text_output', models.TextField(blank=True)),
                ('hocr_file', models.FileField(blank=True, null=True, upload_to='ocr/hocr/')),
                ('tsv_file', models.FileField(blank=True, null=True, upload_to='ocr/tsv/')),
                ('mean_confidence', models.FloatField(blank=True, null=True)),
                ('status', models.CharField(choices=[('pending', 'Pending'), ('running', 'Running'), ('completed', 'Completed'), ('failed', 'Failed')], default='pending', max_length=20)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('pdf_page', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='ocr_results', to='processing.pdfpage')),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='ocr_results', to='projects.project')),
                ('rendered_image', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='ocr_results', to='processing.renderedpageimage')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
        migrations.CreateModel(
            name='ProcessingJob',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('job_type', models.CharField(choices=[('pdf_render', 'PDF Render'), ('docx_convert', 'DOCX Convert'), ('ocr', 'OCR'), ('crop', 'Crop'), ('export', 'Export')], max_length=20)),
                ('status', models.CharField(choices=[('queued', 'Queued'), ('running', 'Running'), ('completed', 'Completed'), ('failed', 'Failed')], default='queued', max_length=20)),
                ('progress_current', models.IntegerField(default=0)),
                ('progress_total', models.IntegerField(default=0)),
                ('message', models.TextField(blank=True)),
                ('error_message', models.TextField(blank=True)),
                ('celery_task_id', models.CharField(blank=True, db_index=True, max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('started_at', models.DateTimeField(blank=True, null=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='processing_jobs', to='projects.project')),
                ('source_file', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='processing_jobs', to='projects.sourcefile')),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
