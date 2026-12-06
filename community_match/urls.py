from django.urls import path
from django.views.generic import RedirectView

from . import views


urlpatterns = [
    path("", views.index, name="home"),
    path("index.html", RedirectView.as_view(pattern_name="home", permanent=True)),
    path("mapa.webp", RedirectView.as_view(url="/static/mapa.webp", permanent=True)),
    path("api/<str:route>", views.api),
    path("api/<str:route>/<str:key>", views.api),
]
