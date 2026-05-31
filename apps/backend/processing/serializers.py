from rest_framework import serializers
from .models import PDFPage, RenderedPageImage, OCRResult, ProcessingJob, CropOperation


class RenderedPageImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = RenderedPageImage
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class PDFPageSerializer(serializers.ModelSerializer):
    rendered_images = RenderedPageImageSerializer(many=True, read_only=True)

    class Meta:
        model = PDFPage
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class OCRResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = OCRResult
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class ProcessingJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProcessingJob
        fields = [
            'id', 'project', 'source_file', 'job_type', 'status',
            'progress_current', 'progress_total', 'message', 'error_message',
            'celery_task_id', 'created_at', 'started_at', 'completed_at',
        ]
        read_only_fields = ['id', 'created_at', 'started_at', 'completed_at']


class CropOperationSerializer(serializers.ModelSerializer):
    class Meta:
        model = CropOperation
        fields = ['id', 'project', 'source_image', 'crop_box', 'applies_to', 'settings', 'created_at']
        read_only_fields = ['id', 'created_at']
