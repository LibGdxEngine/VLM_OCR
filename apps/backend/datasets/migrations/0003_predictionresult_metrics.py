import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('datasets', '0002_annotationspec_predictionresult'),
    ]

    operations = [
        migrations.AddField(
            model_name='predictionresult',
            name='cer',
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='predictionresult',
            name='wer',
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='predictionresult',
            name='exact_match',
            field=models.BooleanField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='predictionresult',
            name='target_markdown',
            field=models.TextField(blank=True, default=''),
            preserve_default=False,
        ),
    ]
