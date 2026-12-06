import pg from 'npm:pg@8.23.1';
import { createApi } from '../_shared/api.mjs';
import { postgresStorage } from '../_shared/storage.mjs';
import seeds from '../_shared/seed.json' with { type: 'json' };

const connectionString = Deno.env.get('SUPABASE_DB_URL');
if (!connectionString) throw new Error('SUPABASE_DB_URL is required.');

const api = createApi(postgresStorage(new pg.Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5000,
})), seeds);

const siteOrigin = 'https://community-mach.vercel.app';

Deno.serve(async request => {
  const pathname = new URL(request.url).pathname;
  const route = pathname.match(/^\/(?:functions\/v1\/)?community-match-api\/(.+)$/)?.[1];
  if (!route) return Response.json({error: 'Ruta no disponible.'}, {status: 404});

  const result = await api({
    method: request.method,
    headers: Object.fromEntries(request.headers),
    body: request.body,
    pathname: '/api/' + route,
    origin: siteOrigin,
    requireOrigin: true,
    secureCookies: true,
  });

  const headers = new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of result.cookies) headers.append('Set-Cookie', cookie);
  return Response.json(result.body, {status: result.status, headers});
});
