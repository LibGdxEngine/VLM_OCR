import uuid
from django.db import models
from projects.models import Project
from processing.models import PDFPage, RenderedPageImage
from documents.models import DocxSection


class AnnotationSpec(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='annotation_specs')
    name = models.CharField(max_length=255)
    version = models.CharField(max_length=50, default='1.0')
    content_markdown = models.TextField(blank=True)
    is_active = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} v{self.version} ({self.project.name})"


class Alignment(models.Model):
    STATUS_CHOICES = [
        ('raw', 'Raw'),
        ('auto_aligned', 'Auto Aligned'),
        ('needs_review', 'Needs Review'),
        ('reviewed', 'Reviewed'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='alignments')
    pdf_page = models.ForeignKey(PDFPage, on_delete=models.CASCADE, related_name='alignments')
    rendered_image = models.ForeignKey(RenderedPageImage, on_delete=models.SET_NULL, null=True, blank=True, related_name='alignments')
    docx_section = models.ForeignKey(DocxSection, on_delete=models.SET_NULL, null=True, blank=True, related_name='alignments')
    markdown_text = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='raw')
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Alignment({self.status}) - Page {self.pdf_page.page_number}"


class MarkdownRevision(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='markdown_revisions')
    alignment = models.ForeignKey(Alignment, on_delete=models.CASCADE, related_name='revisions')
    markdown_text = models.TextField()
    revision_number = models.IntegerField(default=1)
    edited_by_name = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['revision_number']

    def __str__(self):
        return f"Revision {self.revision_number} for {self.alignment}"


class DatasetVersion(models.Model):
    EXPORT_FORMAT_CHOICES = [
        ('jsonl', 'JSONL'),
        ('json', 'JSON'),
    ]
    STATUS_CHOICES = [
        ('draft', 'Draft'),
        ('ready', 'Ready'),
        ('exporting', 'Exporting'),
        ('exported', 'Exported'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='dataset_versions')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    annotation_spec = models.ForeignKey('AnnotationSpec', on_delete=models.SET_NULL, null=True, blank=True, related_name='dataset_versions')
    annotation_spec_version = models.CharField(max_length=50, default='1.0')
    export_format = models.CharField(max_length=10, choices=EXPORT_FORMAT_CHOICES, default='jsonl')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft')
    statistics = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} ({self.project.name})"


class TrainingExample(models.Model):
    SPLIT_CHOICES = [
        ('train', 'Train'),
        ('validation', 'Validation'),
        ('test', 'Test'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    dataset_version = models.ForeignKey(DatasetVersion, on_delete=models.CASCADE, related_name='examples')
    alignment = models.ForeignKey(Alignment, on_delete=models.CASCADE, related_name='training_examples')
    image = models.ImageField(upload_to='training_examples/%Y/%m/%d/', null=True, blank=True)
    prompt = models.TextField(blank=True)
    target_markdown = models.TextField()
    split = models.CharField(max_length=10, choices=SPLIT_CHOICES, default='train')
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Example({self.split}) in {self.dataset_version.name}"


class ExportJob(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('running', 'Running'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='export_jobs')
    dataset_version = models.ForeignKey(DatasetVersion, on_delete=models.SET_NULL, null=True, blank=True, related_name='export_jobs')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    export_format = models.CharField(max_length=30, default='simple_jsonl')
    output_file = models.FileField(upload_to='exports/', null=True, blank=True)
    error_message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"ExportJob({self.status}) - {self.dataset_version}"


class PredictionResult(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='prediction_results')
    dataset_version = models.ForeignKey(DatasetVersion, on_delete=models.SET_NULL, null=True, blank=True, related_name='predictions')
    training_example = models.ForeignKey(TrainingExample, on_delete=models.SET_NULL, null=True, blank=True, related_name='predictions')
    prediction_text = models.TextField()
    model_name = models.CharField(max_length=255, blank=True)
    run_name = models.CharField(max_length=255, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    cer = models.FloatField(null=True, blank=True)
    wer = models.FloatField(null=True, blank=True)
    exact_match = models.BooleanField(null=True, blank=True)
    target_markdown = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"PredictionResult({self.model_name}) for {self.dataset_version}"
