from django.contrib import admin
from .models import DocxSection


@admin.register(DocxSection)
class DocxSectionAdmin(admin.ModelAdmin):
    list_display = ['order_index', 'heading', 'project', 'source_file', 'is_excluded']
    list_filter = ['is_excluded', 'project']
    search_fields = ['heading', 'markdown_text']
