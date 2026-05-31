from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    AlignmentViewSet, DatasetVersionViewSet, TrainingExampleViewSet, ExportJobViewSet,
    PredictionResultViewSet,
    project_dataset_versions, trigger_export, list_version_exports, download_export,
    project_dashboard,
    project_annotation_specs, annotation_spec_detail, set_active_spec, active_spec,
    import_predictions, list_version_predictions,
    evaluate_predictions, evaluation_summary,
)

router = DefaultRouter()
router.register('alignments', AlignmentViewSet, basename='alignment')
router.register('dataset-versions', DatasetVersionViewSet, basename='datasetversion')
router.register('training-examples', TrainingExampleViewSet, basename='trainingexample')
router.register('export-jobs', ExportJobViewSet, basename='exportjob')
router.register('prediction-results', PredictionResultViewSet, basename='predictionresult')

urlpatterns = [
    path('', include(router.urls)),
    path('projects/<uuid:project_id>/dataset-versions/', project_dataset_versions, name='project-dataset-versions'),
    path('dataset-versions/<uuid:version_id>/export/', trigger_export, name='dataset-version-export'),
    path('dataset-versions/<uuid:version_id>/exports/', list_version_exports, name='dataset-version-exports-list'),
    path('export-jobs/<uuid:job_id>/download/', download_export, name='export-job-download'),
    path('projects/<uuid:project_id>/dashboard/', project_dashboard, name='project-dashboard'),
    path('projects/<uuid:project_id>/annotation-specs/', project_annotation_specs, name='project-annotation-specs'),
    path('projects/<uuid:project_id>/annotation-specs/active/', active_spec, name='active-annotation-spec'),
    path('annotation-specs/<uuid:spec_id>/', annotation_spec_detail, name='annotation-spec-detail'),
    path('annotation-specs/<uuid:spec_id>/set-active/', set_active_spec, name='set-active-spec'),
    path('dataset-versions/<uuid:version_id>/import-predictions/', import_predictions, name='import-predictions'),
    path('dataset-versions/<uuid:version_id>/predictions/', list_version_predictions, name='list-predictions'),
    path('dataset-versions/<uuid:version_id>/evaluate/', evaluate_predictions, name='evaluate-predictions'),
    path('dataset-versions/<uuid:version_id>/evaluation-summary/', evaluation_summary, name='evaluation-summary'),
]
