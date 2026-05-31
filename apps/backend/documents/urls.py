from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import DocxSectionViewSet, trigger_docx_processing

router = DefaultRouter()
router.register(r'docx-sections', DocxSectionViewSet, basename='docx-section')

urlpatterns = [
    path('source-files/<uuid:pk>/process-docx/', trigger_docx_processing, name='process-docx'),
    path(
        'projects/<uuid:project_pk>/docx-sections/',
        DocxSectionViewSet.as_view({'get': 'list'}),
        name='project-docx-sections',
    ),
] + router.urls
