# Community Match

## Inicio en Windows

Con Node.js 18 o posterior instalado, abre Inicio.cmd. El navegador mostrará la aplicación en http://127.0.0.1:4173. Mantén abierta la ventana del servidor durante la demostración. También puedes ejecutar node server.cjs desde esta carpeta.

## Recorrido para una presentación

1. En la portada, selecciona el perfil Empresa y entra al panel. En Smart Match escribe «Busco una comuna para una residencia de adultos mayores». Ajusta los pesos y compara las comunas elegibles con las descartadas.
2. Explora la comuna recomendada y sus indicadores. El mapa es esquemático y contiene una muestra de 14 comunas. Las 12 capas y las puntuaciones usan datos sintéticos.
3. Abre el simulador y modifica la inversión y los costos mensuales para comparar escenarios. Las cifras sociales representan hipótesis aportadas por el usuario.
4. Desde Marketplace guarda una publicación de otra organización y envíale una solicitud. En Mis colaboraciones puedes cambiar su estado, registrar la evaluación y consultar la conversación.
5. Cierra sesión y entra con el perfil Comunidad desde el mismo navegador. Abre Voz del Territorio, registra una necesidad con ubicación y adjunta una evidencia de prueba. Con Municipalidad puedes identificar oportunidades y seguir proyectos.

## Persistencia y alcance

El servidor guarda los datos en datos-locales/community.json. Cada navegador conserva su propio escenario de demostración. Las cuentas registradas usan contraseña y permisos controlados por el servidor. Los datos permanecen en el equipo donde se ejecuta la copia local. Los mensajes circulan dentro de la plataforma.

### Usar Supabase para la persistencia

1. En el proyecto de Supabase, aplica `supabase/migrations/20261206041851_community_match.sql`. La migración crea un esquema privado de PostgreSQL y lo inicializa vacío.
2. En **Connect**, copia la cadena de conexión de **Session pooler** y configura `CM_DATABASE_URL` como variable de entorno privada del servidor Node.js. Completa la contraseña de la base de datos y agrega `sslmode=verify-full` a la cadena. Si la conexión requiere un certificado raíz de Supabase, configura también `sslrootcert`. La URL se usa exclusivamente en el servidor.
3. Ejecuta `npm ci` y luego `npm start`. Las cuentas, publicaciones, colaboraciones, mensajes y sesiones se guardarán en PostgreSQL. El archivo JSON de una instalación previa se conserva y sus datos pueden seguir usándose en modo local al iniciar sin `CM_DATABASE_URL`.

### Despliegue web

Vercel publica los archivos de `dist/` que genera `npm run build`. Las solicitudes a `/api/` se envían a la función `community-match-api` de Supabase, que utiliza la conexión PostgreSQL privada del entorno de Supabase. La función espera que las solicitudes del navegador que modifican datos lleguen desde `https://community-mach.vercel.app`.

Para actualizar la función, usa `supabase functions deploy community-match-api --project-ref keapivwxizdisdhipdyk`. Comparte la lógica de la API con el servidor local. La aplicación valida sus propias sesiones mediante cookies; la función no usa Supabase Auth.

Las ubicaciones e indicadores del prototipo sirven para mostrar el método. La integración de estadísticas oficiales, la verificación de organizaciones y el contraste con resultados reales quedan para la etapa piloto.
