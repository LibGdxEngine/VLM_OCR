from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import PDFPageViewSet, trigger_pdf_processing, ProcessingJobDetailView, OCRResultViewSet, trigger_ocr, trigger_crop, retry_job, restore_original

router = DefaultRouter()
router.register(r'pdf-pages', PDFPageViewSet, basename='pdf-pages')
router.register(r'ocr-results', OCRResultViewSet, basename='ocr-results')

urlpatterns = [
    path('', include(router.urls)),
    path('source-files/<uuid:pk>/process-pdf/', trigger_pdf_processing, name='process-pdf'),
    path('jobs/<uuid:pk>/', ProcessingJobDetailView.as_view(), name='job-detail'),
    path('jobs/<uuid:pk>/retry/', retry_job, name='job-retry'),
    path('projects/<uuid:project_id>/ocr/', trigger_ocr, name='trigger-ocr'),
    path('projects/<uuid:project_id>/crop/', trigger_crop, name='trigger-crop'),
    path('pdf-pages/<uuid:pk>/restore-original/', restore_original, name='restore-original'),
]
