from rest_framework import serializers
from .models import Project, SourceFile, Document


class ProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Project
        fields = ['id', 'name', 'description', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class SourceFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = SourceFile
        fields = [
            'id', 'project', 'file', 'original_filename', 'file_type',
            'sha256', 'size_bytes', 'upload_status', 'created_at'
        ]
        read_only_fields = ['id', 'sha256', 'size_bytes', 'file_type', 'upload_status', 'created_at']


class DocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = ['id', 'project', 'title', 'description', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']
