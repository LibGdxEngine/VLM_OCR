from django.contrib import admin
from .models import Alignment, MarkdownRevision, DatasetVersion, TrainingExample, ExportJob, AnnotationSpec, PredictionResult


@admin.register(Alignment)
class AlignmentAdmin(admin.ModelAdmin):
    list_display = ['pdf_page', 'status', 'project', 'created_at']
    list_filter = ['status', 'project']


@admin.register(MarkdownRevision)
class MarkdownRevisionAdmin(admin.ModelAdmin):
    list_display = ['alignment', 'revision_number', 'edited_by_name', 'created_at']


@admin.register(DatasetVersion)
class DatasetVersionAdmin(admin.ModelAdmin):
    list_display = ['name', 'project', 'status', 'export_format', 'created_at']
    list_filter = ['status', 'export_format']


@admin.register(TrainingExample)
class TrainingExampleAdmin(admin.ModelAdmin):
    list_display = ['dataset_version', 'split', 'created_at']
    list_filter = ['split']


@admin.register(ExportJob)
class ExportJobAdmin(admin.ModelAdmin):
    list_display = ['project', 'dataset_version', 'status', 'export_format', 'created_at']
    list_filter = ['status']


@admin.register(AnnotationSpec)
class AnnotationSpecAdmin(admin.ModelAdmin):
    list_display = ['name', 'version', 'project', 'is_active', 'created_at']
    list_filter = ['is_active', 'project']


@admin.register(PredictionResult)
class PredictionResultAdmin(admin.ModelAdmin):
    list_display = ['model_name', 'run_name', 'project', 'dataset_version', 'created_at']
    list_filter = ['model_name', 'project']
