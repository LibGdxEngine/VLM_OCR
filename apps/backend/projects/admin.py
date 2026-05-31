from django.contrib import admin
from .models import Project, SourceFile, Document


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ['name', 'created_at', 'updated_at']
    search_fields = ['name', 'description']


@admin.register(SourceFile)
class SourceFileAdmin(admin.ModelAdmin):
    list_display = ['original_filename', 'project', 'file_type', 'upload_status', 'size_bytes', 'created_at']
    list_filter = ['file_type', 'upload_status']
    search_fields = ['original_filename', 'sha256']


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = ['title', 'project', 'created_at']
    search_fields = ['title']
