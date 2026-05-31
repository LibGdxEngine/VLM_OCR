from rest_framework import serializers
from .models import Alignment, MarkdownRevision, DatasetVersion, TrainingExample, ExportJob, AnnotationSpec, PredictionResult


class AlignmentSerializer(serializers.ModelSerializer):
    copy_from_docx = serializers.BooleanField(write_only=True, default=False, required=False)

    class Meta:
        model = Alignment
        fields = '__all__'
        read_only_fields = ['id', 'created_at', 'updated_at']

    def create(self, validated_data):
        # copy_from_docx is popped in perform_create; remove it here if present
        validated_data.pop('copy_from_docx', False)
        return super().create(validated_data)


class MarkdownRevisionSerializer(serializers.ModelSerializer):
    class Meta:
        model = MarkdownRevision
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class DatasetVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = DatasetVersion
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class TrainingExampleSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrainingExample
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class ExportJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExportJob
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class AnnotationSpecSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnnotationSpec
        fields = '__all__'
        read_only_fields = ['id', 'created_at', 'updated_at']


class PredictionResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = PredictionResult
        fields = '__all__'
        read_only_fields = ['id', 'created_at', 'cer', 'wer', 'exact_match', 'target_markdown']
