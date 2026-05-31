from rest_framework import serializers
from .models import DocxSection


class DocxSectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = DocxSection
        fields = [
            'id', 'project', 'source_file', 'order_index', 'heading',
            'markdown_text', 'is_excluded', 'exclusion_reason',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'project', 'source_file', 'order_index', 'created_at', 'updated_at']
