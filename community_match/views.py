import json
import logging

from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.db import DatabaseError
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_safe

from .services import ApiError, Community
from .storage import with_state


logger = logging.getLogger(__name__)


@require_safe
@never_cache
@ensure_csrf_cookie
def index(request):
    return render(request, "index.html")


def api_response(body, status=200):
    response = JsonResponse(body, status=status, safe=isinstance(body, dict))
    response["Cache-Control"] = "no-store"
    return response


def csrf_failure(request, reason=""):
    return api_response({"error": "La solicitud no se pudo validar. Recarga la página e inténtalo de nuevo."}, 403)


def read_body(request):
    if request.content_type != "application/json":
        raise ApiError(415, "Envía los datos en JSON.")
    try:
        raw = request.body
    except RequestDataTooBig:
        raise ApiError(413, "El archivo o formulario supera el tamaño permitido.") from None
    if len(raw) > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
        raise ApiError(413, "El archivo o formulario supera el tamaño permitido.")
    try:
        body = json.loads(raw or b"{}")
    except (UnicodeError, ValueError, RecursionError):
        raise ApiError(400, "Formulario JSON inválido.") from None
    if not isinstance(body, dict):
        raise ApiError(400, "Formulario JSON inválido.")
    return body


def api(request, route, key=None):
    if not settings.COMMUNITY_DATABASE_READY:
        return api_response({"error": "La API requiere una conexión a la base de datos."}, 503)
    writable = request.method in ("POST", "PATCH")
    may_write = writable or (request.method == "GET" and route == "posts" and key is None)
    try:
        body = read_body(request) if writable else {}

        def handle(state):
            community = Community(state, request.COOKIES)
            result = community.dispatch(request.method, route, key, body)
            return (result, community.cookie_updates), community.changed

        result, cookies = with_state(may_write, handle)
    except ApiError as error:
        return api_response({"error": str(error)}, error.status)
    except DatabaseError:
        logger.exception("Error al consultar la base de datos de Community Match.")
        return api_response({"error": "No se pudo guardar o consultar la información."}, 503)
    response = api_response(result)
    for name, value, age in cookies:
        response.set_cookie(
            name, value, max_age=age, httponly=True, samesite="Strict",
            secure=settings.SESSION_COOKIE_SECURE or request.is_secure(),
        )
    return response
