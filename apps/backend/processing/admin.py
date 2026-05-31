from django.contrib import admin
from .models import PDFPage, RenderedPageImage, OCRResult, CropOperation


@admin.register(PDFPage)
class PDFPageAdmin(admin.ModelAdmin):
    list_display = ['page_number', 'source_file', 'project', 'width', 'height', 'is_excluded']
    list_filter = ['is_excluded', 'project']


@admin.register(RenderedPageImage)
class RenderedPageImageAdmin(admin.ModelAdmin):
    list_display = ['pdf_page', 'variant_type', 'dpi', 'width', 'height', 'created_at']
    list_filter = ['variant_type', 'dpi']


@admin.register(OCRResult)
class OCRResultAdmin(admin.ModelAdmin):
    list_display = ['pdf_page', 'engine', 'language', 'status', 'mean_confidence', 'created_at']
    list_filter = ['engine', 'status']


@admin.register(CropOperation)
class CropOperationAdmin(admin.ModelAdmin):
    list_display = ['project', 'applies_to', 'crop_box', 'created_at']
    list_filter = ['applies_to', 'project']
