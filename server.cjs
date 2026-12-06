/* Community Match · servidor HTTP */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const root = __dirname;
const port = Number(process.env.PORT ?? 4173);
const database = process.env.CM_DATA || path.join(root, 'datos-locales', 'community.json');
const databaseUrl = process.env.CM_DATABASE_URL;
let apiPromise;

async function configureApi() {
  const [{createApi}, {localStorage, postgresStorage, databaseConnectionString}] = await Promise.all([
    import('./supabase/functions/_shared/api.mjs'),
    import('./supabase/functions/_shared/storage.mjs'),
  ]);
  const seeds = require('./supabase/functions/_shared/seed.json');
  if (!databaseUrl) return createApi(localStorage(database), seeds);
  const {Pool} = require('pg');
  return createApi(postgresStorage(new Pool({
    connectionString: databaseConnectionString(databaseUrl),
    max: 4,
    connectionTimeoutMillis: 5000,
  })), seeds);
}

function fail(status, message) {throw Object.assign(new Error(message),{status});}

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
  try{
    if(!/^((127\.0\.0\.1)|(localhost))(:\d+)?$/.test(req.headers.host||''))fail(403,'El servidor acepta conexiones locales.');
    const url=new URL(req.url,'http://127.0.0.1');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    if(url.pathname.startsWith('/api/')){
      apiPromise ??= configureApi();
      const api=await apiPromise;
      const result=await api({
        method:req.method,
        headers:req.headers,
        body:req,
        origin:'http://'+req.headers.host,
        pathname:url.pathname,
      });
      if(result.cookies.length) res.setHeader('Set-Cookie',result.cookies);
      res.writeHead(result.status,{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(result.body));return;
    }
    const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
    const type=types[path.extname(name)];
    if(!['HEAD','GET'].includes(req.method)||!type||!/^([\w-]+\.)?[\w-]+\.[\w]+$/.test(name))fail(404,'Archivo no disponible.');
    const file=path.join(root,name);
    if(!fs.existsSync(file))fail(404,'Archivo no disponible.');
    res.setHeader('Content-Type',type);
    if(req.method==='HEAD')res.end();else fs.createReadStream(file).pipe(res);
  }catch(err){
    const status=err.status||500;
    if(status===500) console.error(err);
    res.removeHeader('Set-Cookie');
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:status===500?'No se pudo guardar o consultar la información.':err.message}));
  }
});
server.on('error',err=>{
  if(err.code==='EADDRINUSE')console.error('El puerto está en uso. Si Community Match ya está abierto, vuelve a su ventana.');
  console.error(err.message);process.exitCode=1;
});
server.on('listening',()=>{
  const address='http://127.0.0.1:'+server.address().port+'/';
  console.log('Community Match · '+address);
  if(process.argv.includes('--open') && process.platform==='win32')execFile('rundll32.exe',['url.dll,FileProtocolHandler',address]);
});
if(require.main===module) server.listen(port,'127.0.0.1');
module.exports=server;
