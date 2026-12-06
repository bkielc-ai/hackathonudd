# Community Match

## Ejecutar en el equipo

Usa Python 3.12 o posterior. En Windows puedes abrir `Inicio.cmd` para preparar el entorno e iniciar Django.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 127.0.0.1:4173
```

Abre http://127.0.0.1:4173. El entorno local usa SQLite de forma predeterminada. Si conservas un archivo de una instalación previa, puedes importar una copia en una base local vacía.

```sh
python manage.py import_legacy_json datos-locales/community.json
```

## Recorrido para una presentación

1. En la portada, selecciona el perfil Empresa y entra al panel. En Smart Match escribe «Busco una comuna para una residencia de adultos mayores». Ajusta los pesos y compara las comunas elegibles con las descartadas.
2. Explora la comuna recomendada y sus indicadores. El mapa es esquemático y contiene una muestra de 14 comunas. Las 12 capas y las puntuaciones usan datos sintéticos.
3. Abre el simulador y modifica la inversión y los costos mensuales para comparar escenarios. Las cifras sociales representan hipótesis aportadas por el usuario.
4. Desde Marketplace guarda una publicación de otra organización y envíale una solicitud. En Mis colaboraciones puedes cambiar su estado, registrar la evaluación y consultar la conversación.
5. Cierra sesión y entra con el perfil Comunidad desde el mismo navegador. Abre Voz del Territorio, registra una necesidad con ubicación y adjunta una evidencia de prueba. Con Municipalidad puedes identificar oportunidades y seguir proyectos.

Las ubicaciones e indicadores del prototipo sirven para mostrar el método. La integración de estadísticas oficiales, la verificación de organizaciones y el contraste con resultados reales quedan para la etapa piloto.

## Vercel y Supabase

Vercel ejecuta el proyecto Django. Configura `DJANGO_SECRET_KEY` y `CM_DATABASE_URL` como variables privadas del servidor. Para Supabase utiliza el **Transaction pooler**, con TLS `verify-full` y el rol de la aplicación. La API usa la tabla privada `community_match.app_state` que ya contiene los datos y sesiones del proyecto. Las migraciones de Supabase están en `supabase/migrations/`. Ejecuta `python manage.py migrate` para preparar SQLite en el equipo. En Vercel, Django lee la base de Supabase existente.

El pooler usa el certificado raíz de Supabase incluido en el proyecto. La cadena de conexión puede indicar otro certificado mediante `sslrootcert`. [Certificado oficial de Supabase](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt)

La API acepta solicitudes JSON. Las escrituras incluyen la protección CSRF de Django y la sesión se transmite en una cookie HTTP-only. Para verificar los flujos localmente, ejecuta `python manage.py test`.
