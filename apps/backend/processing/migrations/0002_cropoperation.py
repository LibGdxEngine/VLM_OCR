import django.db.models.deletion
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('processing', '0001_initial'),
        ('projects', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='CropOperation',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('crop_box', models.JSONField(default=dict)),
                ('applies_to', models.CharField(
                    choices=[
                        ('single_page', 'Single Page'),
                        ('selected_pages', 'Selected Pages'),
                        ('all_pages', 'All Pages'),
                    ],
                    default='single_page',
                    max_length=20,
                )),
                ('settings', models.JSONField(blank=True, default=dict)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('project', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='crop_operations',
                    to='projects.project',
                )),
                ('source_image', models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='crop_operations',
                    to='processing.renderedpageimage',
                )),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
