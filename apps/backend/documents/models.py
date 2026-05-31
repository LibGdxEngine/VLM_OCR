import uuid
from django.db import models
from projects.models import Project, SourceFile


class DocxSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='docx_sections')
    source_file = models.ForeignKey(SourceFile, on_delete=models.CASCADE, related_name='docx_sections')
    order_index = models.IntegerField()
    heading = models.CharField(max_length=512, blank=True)
    markdown_text = models.TextField()
    is_excluded = models.BooleanField(default=False)
    exclusion_reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order_index']

    def __str__(self):
        return f"Section {self.order_index}: {self.heading or 'Untitled'}"
