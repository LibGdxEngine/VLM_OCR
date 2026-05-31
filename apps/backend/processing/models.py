import uuid
from django.db import models
from projects.models import Project, SourceFile


class PDFPage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='pdf_pages')
    source_file = models.ForeignKey(SourceFile, on_delete=models.CASCADE, related_name='pdf_pages')
    page_number = models.IntegerField()
    width = models.FloatField(default=0)
    height = models.FloatField(default=0)
    rotation = models.IntegerField(default=0)
    is_excluded = models.BooleanField(default=False)
    exclusion_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['page_number']
        unique_together = ['source_file', 'page_number']

    def __str__(self):
        return f"Page {self.page_number} of {self.source_file.original_filename}"


class RenderedPageImage(models.Model):
    VARIANT_CHOICES = [
        ('original_render', 'Original Render'),
        ('cropped', 'Cropped'),
        ('deskewed', 'Deskewed'),
        ('binarized', 'Binarized'),
        ('denoised', 'Denoised'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='rendered_images')
    pdf_page = models.ForeignKey(PDFPage, on_delete=models.CASCADE, related_name='rendered_images')
    image = models.ImageField(upload_to='rendered/%Y/%m/%d/')
    variant_type = models.CharField(max_length=20, choices=VARIANT_CHOICES, default='original_render')
    dpi = models.IntegerField(default=300)
    width = models.IntegerField(default=0)
    height = models.IntegerField(default=0)
    preprocessing_settings = models.JSONField(default=dict, blank=True)
    sha256 = models.CharField(max_length=64, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.variant_type} for {self.pdf_page}"


class OCRResult(models.Model):
    ENGINE_CHOICES = [
        ('tesseract', 'Tesseract'),
    ]
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('running', 'Running'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='ocr_results')
    pdf_page = models.ForeignKey(PDFPage, on_delete=models.CASCADE, related_name='ocr_results')
    rendered_image = models.ForeignKey(RenderedPageImage, on_delete=models.SET_NULL, null=True, blank=True, related_name='ocr_results')
    engine = models.CharField(max_length=20, choices=ENGINE_CHOICES, default='tesseract')
    language = models.CharField(max_length=50, default='eng')
    text_output = models.TextField(blank=True)
    hocr_file = models.FileField(upload_to='ocr/hocr/', null=True, blank=True)
    tsv_file = models.FileField(upload_to='ocr/tsv/', null=True, blank=True)
    mean_confidence = models.FloatField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"OCR({self.engine}) for {self.pdf_page}"


class CropOperation(models.Model):
    APPLIES_TO_CHOICES = [
        ('single_page', 'Single Page'),
        ('selected_pages', 'Selected Pages'),
        ('all_pages', 'All Pages'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='crop_operations')
    source_image = models.ForeignKey(
        'RenderedPageImage', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='crop_operations',
    )
    crop_box = models.JSONField(default=dict)
    applies_to = models.CharField(max_length=20, choices=APPLIES_TO_CHOICES, default='single_page')
    settings = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"CropOperation({self.applies_to}) for project {self.project_id}"


class ProcessingJob(models.Model):
    JOB_TYPE_CHOICES = [
        ('pdf_render', 'PDF Render'),
        ('docx_convert', 'DOCX Convert'),
        ('ocr', 'OCR'),
        ('crop', 'Crop'),
        ('export', 'Export'),
    ]
    STATUS_CHOICES = [
        ('queued', 'Queued'),
        ('running', 'Running'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='processing_jobs')
    source_file = models.ForeignKey(SourceFile, on_delete=models.SET_NULL, null=True, blank=True, related_name='processing_jobs')
    job_type = models.CharField(max_length=20, choices=JOB_TYPE_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='queued')
    progress_current = models.IntegerField(default=0)
    progress_total = models.IntegerField(default=0)
    message = models.TextField(blank=True)
    error_message = models.TextField(blank=True)
    celery_task_id = models.CharField(max_length=255, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"ProcessingJob({self.job_type}, {self.status})"
