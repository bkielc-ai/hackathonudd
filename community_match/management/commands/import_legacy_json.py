import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from ...storage import empty_state, with_state


class Command(BaseCommand):
    help = "Importa una copia JSON de Community Match a una base de datos vacía."

    def add_arguments(self, parser):
        parser.add_argument("file", type=Path)

    def handle(self, *args, **options):
        defaults = empty_state()
        try:
            source = json.loads(options["file"].read_text(encoding="utf-8-sig"))
        except (OSError, ValueError) as error:
            raise CommandError("No se pudo leer la copia JSON.") from error
        if not isinstance(source, dict) or any(
            name in source and not isinstance(source[name], type(value)) for name, value in defaults.items()
        ):
            raise CommandError("El archivo no tiene el formato de Community Match.")
        if not {"users", "posts", "scenarios"}.issubset(source):
            raise CommandError("El archivo no tiene el formato de Community Match.")

        def populate(state):
            if any(state[name] for name in defaults):
                raise CommandError("La base ya contiene datos. La importación requiere una base vacía.")
            state.update({name: source.get(name, value) for name, value in defaults.items()})
            return (len(state["users"]), len(state["posts"])), True

        users, posts = with_state(True, populate)
        self.stdout.write(self.style.SUCCESS(f"Importación completa: {users} cuentas y {posts} publicaciones."))
