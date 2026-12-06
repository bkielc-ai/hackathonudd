import base64
import binascii
import hashlib
import hmac
import json
import math
import re
import secrets
import time
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4


ROLES = {
    "empresa": "Red de Empresas Locales",
    "municipalidad": "Mesa de Municipios Asociados",
    "comunidad": "Red de Organizaciones Comunitarias",
}
SESSION_AGE = 12 * 60 * 60
SCENARIO_AGE = 365 * 24 * 60 * 60
REVIEW_CRITERIA = ("discovery", "data", "economics", "capacity", "process", "impact", "geography", "viability")
SEEDS = json.loads(Path(__file__).with_name("seed.json").read_text(encoding="utf-8-sig"))
EVIDENCE_PATTERN = re.compile(r"data:(image/png|image/jpeg|application/pdf);base64,([a-zA-Z0-9+/]+=*)")
SIGNATURES = {"image/png": bytes.fromhex("89504e470d0a1a0a"), "image/jpeg": b"\xff\xd8\xff", "application/pdf": b"%PDF"}


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def text(body, key, limit, required=True):
    value = body.get(key)
    value = "" if value is None else value
    if not isinstance(value, str) or len(value.encode("utf-16-le", "surrogatepass")) // 2 > limit:
        raise ApiError(400, f"Revisa el campo {key}.")
    value = value.strip()
    if required and not value:
        raise ApiError(400, f"Revisa el campo {key}.")
    return value


def choice(value, options):
    if value not in options:
        raise ApiError(400, "Selecciona una opción válida.")
    return value


def number(value, minimum, maximum, integer=False):
    try:
        result = float(value)
    except (TypeError, ValueError, OverflowError):
        raise ApiError(400, "Revisa el valor numérico.") from None
    if not math.isfinite(result) or not minimum <= result <= maximum or (integer and not result.is_integer()):
        raise ApiError(400, "Revisa el valor numérico.")
    return int(result) if integer else result


def review(value):
    if not isinstance(value, dict):
        raise ApiError(400, "Evaluación inválida.")
    return {
        "notes": text(value, "notes", 2400, required=False),
        **{key: choice(value.get(key) or "Pendiente", ("Pendiente", "Sí", "No", "Parcial")) for key in REVIEW_CRITERIA},
    }


def evidence(value):
    if not value:
        return None
    if not isinstance(value, dict):
        raise ApiError(400, "Adjunta una imagen o un PDF.")
    name = text(value, "name", 180)
    source = text(value, "data", 2_800_000)
    match = EVIDENCE_PATTERN.fullmatch(source)
    if not match:
        raise ApiError(400, "Se admiten archivos PNG, JPEG o PDF.")
    kind, content = match.groups()
    try:
        data = base64.b64decode(content + "=" * (-len(content) % 4), validate=True)
    except binascii.Error:
        raise ApiError(400, "Verifica el tipo de archivo y el máximo de 2 MB.") from None
    if len(data) > 2 * 1024 * 1024 or not data.startswith(SIGNATURES[kind]):
        raise ApiError(400, "Verifica el tipo de archivo y el máximo de 2 MB.")
    return {"name": name, "data": source}


def timestamp():
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def milliseconds():
    return time.time_ns() // 1_000_000


def public_user(user):
    if user is None:
        return None
    return {**{key: user[key] for key in ("id", "name", "role", "email")}, "demo": bool(user.get("demo"))}


def public_post(post):
    return {key: value for key, value in post.items() if key != "scenario"}


def find_record(records, key):
    for record in records:
        if record["id"] == key:
            return record
    raise ApiError(404, "Registro no disponible.")


def session_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest() if token else ""


def password_hash(password, salt):
    # Keep the exact UTF-8 scrypt format used by the Node.js accounts.
    encoded = password.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "replace").encode("utf-8")
    return hashlib.scrypt(encoded, salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64).hex()


class Community:
    def __init__(self, state, cookies):
        self.state = state
        self.cookies = cookies
        self.cookie_updates = []
        self.changed = False
        self.session_key = session_hash(cookies.get("cm_session"))
        session = state["sessions"].get(self.session_key)
        self.user = None
        if session and session["expires"] > milliseconds():
            self.user = next((user for user in state["users"] if user["id"] == session["userId"]), None)

    def dispatch(self, method, route, key, body):
        endpoint = (method, route, key is not None)
        action = ROUTES.get(endpoint)
        if self.user is None and endpoint not in GUEST_ROUTES:
            raise ApiError(401, "Inicia sesión para continuar.")
        if action is None:
            raise ApiError(404, "Ruta no disponible.")
        if method in ("POST", "PATCH") and route != "logout":
            self.changed = True
        return action(self, key, body)

    def set_cookie(self, name, value, age):
        self.cookie_updates.append((name, value, age))

    def start_session(self, user):
        now = milliseconds()
        sessions = self.state["sessions"]
        sessions.pop(self.session_key, None)
        for key in [key for key, session in sessions.items() if session["expires"] <= now]:
            del sessions[key]
        token = secrets.token_hex(32)
        sessions[session_hash(token)] = {"userId": user["id"], "expires": now + SESSION_AGE * 1000}
        self.set_cookie("cm_session", token, SESSION_AGE)
        return {"user": public_user(user)}

    def ensure_scenario(self):
        existing = self.cookies.get("cm_scenario")
        if existing in self.state["scenarios"]:
            return existing
        scenario = secrets.token_hex(24)
        self.state["scenarios"].append(scenario)
        owners = {}
        for role, name in ROLES.items():
            user = {"id": str(uuid4()), "role": role, "name": name, "email": "", "demo": scenario}
            owners["demo-" + role] = user
            self.state["users"].append(user)
            self.notify(user["id"], "Tu espacio de demostración está disponible.")
        for seed in SEEDS:
            owner = owners[seed["ownerId"]]
            self.state["posts"].append({
                **seed,
                "id": str(uuid4()),
                "ownerId": owner["id"],
                "org": owner["name"],
                "description": f"{seed['description']} Organización representada: {seed['org']}.",
                "scenario": scenario,
                "kind": seed.get("kind") or "opportunity",
            })
        self.changed = True
        self.set_cookie("cm_scenario", scenario, SCENARIO_AGE)
        return scenario

    def notify(self, user_id, message):
        self.state["notifications"].append({
            "id": str(uuid4()), "userId": user_id, "text": message, "date": timestamp(),
        })

    def visible_posts(self, initialize_scenario=False):
        demo = self.user.get("demo") if self.user else None
        scenario = demo or (self.ensure_scenario() if initialize_scenario else self.cookies.get("cm_scenario"))
        return [
            post for post in self.state["posts"]
            if (post["scenario"] == scenario if post.get("scenario") else not demo)
        ]

    def member_collaboration(self, key):
        collaboration = find_record(self.state["collabs"], key)
        if self.user["id"] not in collaboration["members"]:
            raise ApiError(403, "Esta conversación es privada.")
        return collaboration

    def other_member(self, collaboration):
        return next(member for member in collaboration["members"] if member != self.user["id"])

    def collaboration_view(self, collaboration):
        other_id = self.other_member(collaboration)
        other = next((user for user in self.state["users"] if user["id"] == other_id), None)
        return {
            **{key: collaboration[key] for key in ("id", "postId", "title", "org", "status", "date")},
            "otherOrg": other["name"] if other else collaboration["org"],
            "validation": collaboration.get("validation"),
        }

    def append_message(self, collaboration, message_text):
        message = {
            "id": str(uuid4()), "collabId": collaboration["id"], "postId": collaboration["postId"],
            "fromId": self.user["id"], "fromName": self.user["name"], "text": message_text, "date": timestamp(),
        }
        self.state["messages"].append(message)
        self.notify(self.other_member(collaboration), f"Nuevo mensaje de {self.user['name']} sobre {collaboration['title']}.")
        return message

    def session(self, key, body):
        return {"user": public_user(self.user)}

    def logout(self, key, body):
        self.changed = self.state["sessions"].pop(self.session_key, None) is not None
        self.set_cookie("cm_session", "", 0)
        return {"user": None}

    def demo(self, key, body):
        role = choice(body.get("role"), tuple(ROLES))
        scenario = self.ensure_scenario()
        user = next(user for user in self.state["users"] if user.get("demo") == scenario and user["role"] == role)
        return self.start_session(user)

    def credentials(self, body):
        email = text(body, "email", 200).lower()
        password = body.get("password")
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or not isinstance(password, str):
            raise ApiError(400, "Revisa el correo y la contraseña.")
        length = len(password.encode("utf-16-le", "surrogatepass")) // 2
        if length > 256:
            raise ApiError(400, "Revisa el correo y la contraseña.")
        return email, password, length

    def register(self, key, body):
        email, password, length = self.credentials(body)
        role = choice(body.get("role"), tuple(ROLES))
        name = text(body, "name", 120)
        if length < 8:
            raise ApiError(400, "La contraseña debe tener al menos 8 caracteres.")
        if any(user["email"] == email for user in self.state["users"]):
            raise ApiError(409, "El correo ya tiene una cuenta.")
        salt = secrets.token_hex(16)
        user = {
            "id": str(uuid4()), "name": name, "role": role, "email": email,
            "salt": salt, "hash": password_hash(password, salt),
        }
        self.state["users"].append(user)
        return self.start_session(user)

    def login(self, key, body):
        email, password, _ = self.credentials(body)
        user = next((user for user in self.state["users"] if not user.get("demo") and user["email"] == email), None)
        result = password_hash(password, user["salt"] if user else "community-match-invalid")
        if user is None or not hmac.compare_digest(result, user["hash"]):
            raise ApiError(401, "Correo o contraseña incorrectos.")
        return self.start_session(user)

    def posts(self, key, body):
        posts = sorted(self.visible_posts(initialize_scenario=True), key=lambda post: post["date"], reverse=True)
        return [public_post(post) for post in posts]

    def create_post(self, key, body):
        kind = choice(body.get("kind") or "opportunity", ("opportunity", "voice"))
        if kind == "voice" and self.user["role"] != "comunidad":
            raise ApiError(403, "El registro de Voz del Territorio requiere un perfil comunitario.")
        post = {
            "id": str(uuid4()), "ownerId": self.user["id"], "org": self.user["name"], "date": timestamp(),
            "status": "Abierta", "kind": kind, "scenario": self.user.get("demo") or None,
        }
        for field in ("title", "description", "category", "location"):
            post[field] = text(body, field, 6000 if field == "description" else 180)
        for field in ("resources", "requirements", "region", "solution"):
            post[field] = text(body, field, 2400, required=False)
        post["evidence"] = evidence(body.get("evidence"))
        if kind == "voice":
            post.update(
                affected=number(body.get("affected"), 1, 100_000_000, integer=True),
                urgency=text(body, "urgency", 50),
                lat=number(body.get("lat"), -90, 90),
                lng=number(body.get("lng"), -180, 180),
            )
        self.state["posts"].append(post)
        return public_post(post)

    def update_post(self, key, body):
        post = find_record(self.visible_posts(), key)
        if post["ownerId"] != self.user["id"]:
            raise ApiError(403, "Solo la organización responsable puede editar el estado.")
        post["status"] = choice(body.get("status"), ("Abierta", "En evaluación", "Cerrada"))
        return public_post(post)

    def saved(self, key, body):
        return self.state["saved"].get(self.user["id"], [])

    def toggle_saved(self, key, body):
        find_record(self.visible_posts(), key)
        saved = self.state["saved"].setdefault(self.user["id"], [])
        if key in saved:
            saved.remove(key)
        else:
            saved.append(key)
        return saved

    def collaborations(self, key, body):
        return [
            self.collaboration_view(collaboration) for collaboration in self.state["collabs"]
            if self.user["id"] in collaboration["members"]
        ]

    def contact(self, key, body):
        post = find_record(self.visible_posts(), body.get("postId"))
        user_id = self.user["id"]
        if post["ownerId"] == user_id or post["status"] == "Cerrada":
            raise ApiError(409, "Esta publicación no admite una nueva solicitud de contacto.")
        message_text = text(body, "message", 5000)
        collaboration = next((
            item for item in self.state["collabs"]
            if item["postId"] == post["id"] and user_id in item["members"]
        ), None)
        if collaboration is None:
            collaboration = {
                "id": str(uuid4()), "postId": post["id"], "title": post["title"], "org": post["org"],
                "date": timestamp(), "status": "En evaluación", "members": [user_id, post["ownerId"]],
            }
            self.state["collabs"].append(collaboration)
        self.append_message(collaboration, message_text)
        return self.collaboration_view(collaboration)

    def update_collaboration(self, key, body):
        collaboration = self.member_collaboration(key)
        if "validation" in body:
            collaboration["validation"] = review(body["validation"])
        if "status" in body or "validation" not in body:
            collaboration["status"] = choice(body.get("status"), ("En evaluación", "En curso", "Finalizada", "Descartada"))
        self.notify(self.other_member(collaboration), f"{collaboration['title']} · {collaboration['status']}")
        return self.collaboration_view(collaboration)

    def messages(self, key, body):
        allowed = {item["id"] for item in self.state["collabs"] if self.user["id"] in item["members"]}
        return [message for message in self.state["messages"] if message["collabId"] in allowed]

    def send_message(self, key, body):
        collaboration = self.member_collaboration(body.get("collabId"))
        return self.append_message(collaboration, text(body, "text", 5000))

    def notifications(self, key, body):
        return [item for item in reversed(self.state["notifications"]) if item["userId"] == self.user["id"]]

    def update_profile(self, key, body):
        self.user["name"] = text(body, "name", 120)
        for post in self.state["posts"]:
            if post["ownerId"] == self.user["id"]:
                post["org"] = self.user["name"]
        return {"user": public_user(self.user)}


ROUTES = {
    ("GET", "session", False): Community.session,
    ("POST", "logout", False): Community.logout,
    ("POST", "demo", False): Community.demo,
    ("POST", "register", False): Community.register,
    ("POST", "login", False): Community.login,
    ("GET", "posts", False): Community.posts,
    ("POST", "posts", False): Community.create_post,
    ("PATCH", "posts", True): Community.update_post,
    ("GET", "saved", False): Community.saved,
    ("POST", "saved", True): Community.toggle_saved,
    ("GET", "collabs", False): Community.collaborations,
    ("POST", "collabs", False): Community.contact,
    ("PATCH", "collabs", True): Community.update_collaboration,
    ("GET", "messages", False): Community.messages,
    ("POST", "messages", False): Community.send_message,
    ("GET", "notifications", False): Community.notifications,
    ("PATCH", "profile", False): Community.update_profile,
}
GUEST_ROUTES = {
    ("GET", "session", False), ("GET", "posts", False), ("POST", "logout", False),
    ("POST", "demo", False), ("POST", "register", False), ("POST", "login", False),
}
