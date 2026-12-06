from django.db import migrations, models


def initialize_state(apps, schema_editor):
    state = apps.get_model("community_match", "AppState")
    state.objects.using(schema_editor.connection.alias).create(id=1)


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="AppState",
            fields=[
                ("id", models.IntegerField(primary_key=True, serialize=False)),
                ("data", models.JSONField(default=dict)),
            ],
            options={"db_table": "app_state"},
        ),
        migrations.RunPython(initialize_state, migrations.RunPython.noop),
    ]
