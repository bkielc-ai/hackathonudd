from django.db import models


class AppState(models.Model):
    id = models.IntegerField(primary_key=True)
    data = models.JSONField(default=dict)

    class Meta:
        db_table = "app_state"
