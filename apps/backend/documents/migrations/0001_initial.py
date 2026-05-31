import django.db.models.deletion
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('projects', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='DocxSection',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('order_index', models.IntegerField()),
                ('heading', models.CharField(blank=True, max_length=512)),
                ('markdown_text', models.TextField()),
                ('is_excluded', models.BooleanField(default=False)),
                ('exclusion_reason', models.TextField(blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='docx_sections', to='projects.project')),
                ('source_file', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='docx_sections', to='projects.sourcefile')),
            ],
            options={
                'ordering': ['order_index'],
            },
        ),
    ]
