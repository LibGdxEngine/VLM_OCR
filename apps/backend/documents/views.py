from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import api_view
from rest_framework.response import Response

from projects.models import SourceFile
from .models import DocxSection
from .serializers import DocxSectionSerializer


@api_view(['POST'])
def trigger_docx_processing(request, pk):
    source_file = get_object_or_404(SourceFile, pk=pk)
    if source_file.file_type != 'docx':
        return Response({'error': 'Only DOCX files can be processed'}, status=status.HTTP_400_BAD_REQUEST)
    from documents.tasks import process_docx_file
    process_docx_file.delay(str(source_file.id))
    source_file.upload_status = 'processing'
    source_file.save(update_fields=['upload_status'])
    return Response({'status': 'processing started', 'source_file_id': str(source_file.id)})


class DocxSectionViewSet(viewsets.ModelViewSet):
    serializer_class = DocxSectionSerializer
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        project_pk = self.kwargs.get('project_pk')
        qs = DocxSection.objects.all()
        if project_pk:
            qs = qs.filter(project_id=project_pk)
        return qs
