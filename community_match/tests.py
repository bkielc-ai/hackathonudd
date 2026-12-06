import json
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import time

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client, TestCase, override_settings

from .models import AppState
from .services import session_hash
from .storage import empty_state


class CommunityApiTests(TestCase):
    def send(self, client, route, data, method="post"):
        return getattr(client, method)("/api/" + route, data, content_type="application/json")

    def register(self, client, role, name):
        return self.send(client, "register", {
            "role": role, "name": name, "email": f"{name.lower()}@example.invalid", "password": "clave-validá",
        })

    def test_old_node_account_and_session_still_work(self):
        state = empty_state()
        state["users"].append({
            "id": "legacy-id",
            "name": "Cuenta anterior",
            "role": "empresa",
            "email": "anterior@example.invalid",
            "salt": "0123456789abcdef0123456789abcdef",
            "hash": "da067d2fd95d1e110d6a19bf3b3c5f7a21d9e4575f1161f770c58fb8a914d3e3edf0e1f1eb9c7d6960377457ef758e7b45c8bfaf3bd6c8b5ac2ee2254ef8c105",
        })
        state["sessions"][session_hash("legacy-opaque-token")] = {
            "userId": "legacy-id", "expires": round(time() * 1000) + 60_000,
        }
        AppState.objects.filter(pk=1).update(data=state)
        self.client.cookies["cm_session"] = "legacy-opaque-token"
        self.assertEqual(self.client.get("/api/session").json()["user"]["id"], "legacy-id")
        result = self.send(self.client, "login", {"email": "anterior@example.invalid", "password": "Contraseña🙂"})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["user"]["id"], "legacy-id")
        self.assertNotIn(session_hash("legacy-opaque-token"), AppState.objects.get(pk=1).data["sessions"])
        self.send(self.client, "logout", {})
        self.assertIsNone(self.client.get("/api/session").json()["user"])

    def test_api_matches_the_marketplace_flow_and_permissions(self):
        company, municipality, visitor = Client(), Client(), Client()
        self.assertEqual(self.register(company, "empresa", "Empresa").status_code, 200)
        self.assertEqual(self.register(municipality, "municipalidad", "Municipio").status_code, 200)
        self.assertEqual(self.register(municipality, "municipalidad", "Municipio").status_code, 409)
        created = self.send(company, "posts", {
            "title": "Proveedores locales", "description": "Demostración", "category": "Servicios", "location": "Santiago",
        })
        self.assertEqual(created.status_code, 200)
        post_id = created.json()["id"]
        self.assertNotIn("scenario", created.json())
        self.assertEqual(self.send(municipality, f"posts/{post_id}", {"status": "Cerrada"}, "patch").status_code, 403)
        self.assertEqual(self.send(municipality, f"saved/{post_id}", {}).json(), [post_id])
        contact = self.send(municipality, "collabs", {"postId": post_id, "message": "Buscamos colaborar."})
        self.assertEqual(contact.status_code, 200)
        collab = contact.json()["id"]
        self.assertEqual(company.get("/api/messages").json()[0]["text"], "Buscamos colaborar.")
        self.assertEqual(visitor.get("/api/messages").status_code, 401)
        self.assertEqual(self.send(company, "messages", {"collabId": collab, "text": "Conversemos."}).status_code, 200)
        update = self.send(municipality, f"collabs/{collab}", {"status": "En curso", "validation": {"data": "Sí"}}, "patch")
        self.assertEqual(update.json()["validation"]["data"], "Sí")
        invalid = self.send(municipality, f"collabs/{collab}", {"status": "Inválido", "validation": {"data": "No"}}, "patch")
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(municipality.get("/api/collabs").json()[0]["validation"]["data"], "Sí")
        self.assertTrue(company.get("/api/notifications").json())
        self.assertEqual(self.send(company, "profile", {"name": "Empresa nueva"}, "patch").status_code, 200)
        self.assertEqual(next(p for p in company.get("/api/posts").json() if p["id"] == post_id)["org"], "Empresa nueva")

    def test_demo_posts_are_isolated_and_voice_accepts_evidence(self):
        community, other = Client(), Client()
        entry = self.send(community, "demo", {"role": "comunidad"})
        self.assertEqual(entry.status_code, 200)
        self.assertTrue(entry.json()["user"]["demo"])
        self.assertTrue(entry.cookies["cm_session"]["httponly"])
        voice = self.send(community, "posts", {
            "kind": "voice", "title": "Transporte", "description": "Prueba", "category": "Movilidad",
            "location": "Santiago", "affected": 120, "urgency": "Alta", "lat": -33.45, "lng": -70.66,
            "evidence": {"name": "prueba.pdf", "data": "data:application/pdf;base64,JVBERi0xLjA="},
        })
        self.assertEqual(voice.status_code, 200)
        self.assertEqual(voice.json()["evidence"]["name"], "prueba.pdf")
        self.assertFalse(any(post["id"] == voice.json()["id"] for post in other.get("/api/posts").json()))

    def test_browser_csrf_and_invalid_payload(self):
        client = Client(enforce_csrf_checks=True)
        self.assertEqual(client.get("/").status_code, 200)
        self.assertEqual(self.send(client, "demo", {"role": "empresa"}).status_code, 403)
        token = client.cookies["csrftoken"].value
        body = json.dumps({"role": "empresa"})
        accepted = client.post("/api/demo", body, content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(accepted.status_code, 200)
        rejected = client.post("/api/demo", body, content_type="application/json", HTTP_X_CSRFTOKEN=token,
                               HTTP_ORIGIN="https://otro.example")
        self.assertEqual(rejected.status_code, 403)
        self.assertEqual(client.post("/api/demo", "[1]", content_type="application/json", HTTP_X_CSRFTOKEN=token).status_code, 400)

    @override_settings(COMMUNITY_DATABASE_READY=False)
    def test_hosted_api_requires_a_persistent_database(self):
        self.assertEqual(self.client.get("/api/session").status_code, 503)

    def test_legacy_json_import_refuses_to_replace_existing_data(self):
        with TemporaryDirectory() as directory:
            source = Path(directory) / "legacy.json"
            source.write_text(json.dumps({"users": [], "posts": [{"id": "old-post"}], "scenarios": []}), encoding="utf-8")
            call_command("import_legacy_json", source, stdout=StringIO())
            self.assertEqual(AppState.objects.get(pk=1).data["posts"][0]["id"], "old-post")
            with self.assertRaises(CommandError):
                call_command("import_legacy_json", source, stdout=StringIO())
