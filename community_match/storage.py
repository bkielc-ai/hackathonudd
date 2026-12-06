import json
from contextlib import nullcontext

from django.db import connection, transaction

from .models import AppState


def empty_state():
    return {
        "users": [], "posts": [], "saved": {}, "collabs": [], "messages": [],
        "notifications": [], "scenarios": [], "sessions": {},
    }


def read_state(lock=False):
    if connection.vendor == "postgresql":
        query = "SELECT data::text FROM community_match.app_state WHERE id = 1"
        if lock:
            query += " FOR UPDATE"
        with connection.cursor() as cursor:
            cursor.execute(query)
            row = cursor.fetchone()
        if row is None:
            raise RuntimeError("Falta aplicar la migración de Community Match en PostgreSQL.")
        return empty_state() | json.loads(row[0])
    return empty_state() | AppState.objects.get(pk=1).data


def save_state(state):
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE community_match.app_state SET data = %s::jsonb WHERE id = 1",
                [json.dumps(state, ensure_ascii=True)],
            )
    else:
        AppState.objects.filter(pk=1).update(data=state)


def with_state(write, handle):
    with transaction.atomic() if write else nullcontext():
        state = read_state(lock=write)
        result, changed = handle(state)
        if changed:
            if not write:
                raise RuntimeError("La ruta de lectura intentó guardar datos.")
            save_state(state)
        return result
