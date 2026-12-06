import os
from pathlib import Path
from secrets import token_urlsafe

from django.core.exceptions import ImproperlyConfigured
from psycopg import ProgrammingError
from psycopg.conninfo import conninfo_to_dict


BASE_DIR = Path(__file__).resolve().parent.parent
ON_VERCEL = os.environ.get("VERCEL") == "1"
DEBUG = not ON_VERCEL and os.environ.get("DJANGO_DEBUG", "1") == "1"
secret_key = os.environ.get("DJANGO_SECRET_KEY")
SECRET_KEY = secret_key or token_urlsafe(48)
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]"]
ALLOWED_HOSTS += [
    host for key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL")
    if (host := os.environ.get(key))
]
ALLOWED_HOSTS += [host.strip() for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "").split(",") if host.strip()]

INSTALLED_APPS = ["django.contrib.staticfiles", "community_match"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "community_match.urls"
WSGI_APPLICATION = "community_match.wsgi.application"
TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "APP_DIRS": True}]
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

database_url = os.environ.get("CM_DATABASE_URL") or os.environ.get("DATABASE_URL")
COMMUNITY_DATABASE_READY = bool(database_url and secret_key) if ON_VERCEL else True
if database_url:
    try:
        db = conninfo_to_dict(database_url)
    except ProgrammingError:
        raise ImproperlyConfigured("CM_DATABASE_URL debe ser una URL válida de PostgreSQL.") from None
    host = db.pop("host", "")
    if host not in {"", "localhost", "127.0.0.1", "::1"}:
        db.setdefault("sslmode", "verify-full")
        if db["sslmode"] == "verify-full":
            supabase_ca = BASE_DIR / "community_match" / "certs" / "supabase-root-2021.crt"
            db.setdefault("sslrootcert", str(supabase_ca) if host.endswith(".pooler.supabase.com") else "system")
    db.setdefault("connect_timeout", "5")
    DATABASES = {"default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": db.pop("dbname", "postgres"),
        "USER": db.pop("user", ""),
        "PASSWORD": db.pop("password", ""),
        "HOST": host,
        "PORT": db.pop("port", "5432"),
        "OPTIONS": {**db, "prepare_threshold": None},
        "DISABLE_SERVER_SIDE_CURSORS": True,
    }}
else:
    DATABASES = {"default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": os.environ.get("CM_SQLITE_PATH", BASE_DIR / "db.sqlite3"),
        "OPTIONS": {"timeout": 10, "transaction_mode": "IMMEDIATE"},
    }}

LANGUAGE_CODE = "es-cl"
TIME_ZONE = "America/Santiago"
USE_TZ = True
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

CSRF_FAILURE_VIEW = "community_match.views.csrf_failure"
CSRF_COOKIE_SECURE = ON_VERCEL
CSRF_COOKIE_SAMESITE = "Strict"
SESSION_COOKIE_SECURE = ON_VERCEL
SECURE_REFERRER_POLICY = "same-origin"
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https") if ON_VERCEL else None
DATA_UPLOAD_MAX_MEMORY_SIZE = 3_000_000
