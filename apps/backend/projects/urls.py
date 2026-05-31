from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ProjectViewSet, ProjectAlignmentView, ValidateDatasetView, project_dashboard

router = DefaultRouter()
router.register('projects', ProjectViewSet, basename='project')

urlpatterns = [
    path('', include(router.urls)),
    path('projects/<uuid:pk>/alignments/', ProjectAlignmentView.as_view(), name='project-alignments'),
    path('projects/<uuid:pk>/validate-dataset/', ValidateDatasetView.as_view(), name='validate-dataset'),
    path('projects/<uuid:pk>/dashboard/', project_dashboard, name='project-dashboard'),
]
