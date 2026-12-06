/* Community Match · servidor local sin dependencias externas */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const derive = promisify(crypto.scrypt);
const root = __dirname;
const database = process.env.CM_DATA || path.join(root, 'datos-locales', 'community.json');
const roles = ['empresa', 'municipalidad', 'comunidad'];
const names = ['Red de Empresas Locales', 'Mesa de Municipios Asociados', 'Red de Organizaciones Comunitarias'];
const port = Number(process.env.PORT ?? 4173);
const expire = 1000 * 60 * 60 * 12;
const sessions = new Map();
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const initial = {users:[],posts:[],saved:{},collabs:[],messages:[],notifications:[],scenarios:[]};
let state = fs.existsSync(database) ? JSON.parse(fs.readFileSync(database,'utf8')) : initial;
const seeds = JSON.parse(fs.readFileSync(path.join(root,'seed.json'),'utf8').replace(/^\uFEFF/,''));
function fail(status, message) {throw Object.assign(new Error(message),{status});}
function transaction(fn) {
  const draft = structuredClone(state);
  const result = fn(draft);
  fs.mkdirSync(path.dirname(database),{recursive:true});
  fs.writeFileSync(database+'.tmp',JSON.stringify(draft),{mode:0o600});
  fs.renameSync(database+'.tmp',database);
  state = draft;
  return result;
}
function input(body, key, max, required = true) {
  const value = body[key] ?? '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400,'Revisa el campo '+key+'.');
  return value.trim();
}
function choice(value, options) {
  if (!options.includes(value)) fail(400,'Selecciona una opción válida.');
  return value;
}
function numeric(value, min, max, integer=false) {
  const n = Number(value);
  if (value === '' || value == null || !Number.isFinite(n) || n<min || n>max || (integer&&!Number.isInteger(n))) fail(400,'Revisa el valor numérico.');
  return n;
}
function validateReview(value) {
  if(!value || typeof value!=='object' || Array.isArray(value))fail(400,'Evaluación inválida.');
  const result={notes:input(value,'notes',2400,false)};
  for(const key of ['discovery','data','economics','capacity','process','impact','geography','viability'])
    result[key]=choice(value[key]||'Pendiente',['Pendiente','Sí','No','Parcial']);
  return result;
}
function evidence(value) {
  if (!value) return null;
  if (typeof value !== 'object') fail(400,'Adjunta una imagen o un PDF.');
  const name=input(value,'name',180);
  const source=input(value,'data',2800000);
  const parts=/^data:(image\/png|image\/jpeg|application\/pdf);base64,([a-zA-Z0-9+/]+=*)$/.exec(source);
  if (!parts) fail(400,'Se admiten archivos PNG, JPEG o PDF.');
  const bytes=Buffer.from(parts[2],'base64');
  const signatures={'image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff','application/pdf':'255044462d'};
  if (bytes.length>2*1024*1024 || !bytes.subarray(0,8).toString('hex').startsWith(signatures[parts[1]])) fail(400,'Verifica el tipo de archivo y el máximo de 2 MB.');
  return {name,data:source};
}
function projectUser(u) {return u ? {id:u.id,name:u.name,role:u.role,email:u.email,demo:!!u.demo} : null;}
function projectPost({scenario, ...post}) {return post;}
function objectById(list, key) {return list.find(x=>x.id===key) || fail(404,'Registro no disponible.');}
function checkMember(c,u) {if (!c.members.includes(u.id)) fail(403,'Esta conversación es privada.');return c;}
function notify(s,userId,text) {s.notifications.push({id:id(),userId,text,date:now()});}
function viewCollab(s,c,u) {
  const other=s.users.find(v=>v.id===c.members.find(v=>v!==u.id));
  return {id:c.id,postId:c.postId,title:c.title,org:c.org,otherOrg:other?.name||c.org,status:c.status,date:c.date,validation:c.validation||null};
}
function makeMessage(s,c,u,text) {
  const message={id:id(),collabId:c.id,postId:c.postId,fromId:u.id,fromName:u.name,text,date:now()};
  s.messages.push(message);
  notify(s,c.members.find(x=>x!==u.id),'Nuevo mensaje de '+u.name+' sobre '+c.title+'.');
  return message;
}
function cookie(req,key) {
  return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(key+'='))?.slice(key.length+1);
}
function setCookie(res,key,value,age) {
  const existing=res.getHeader('Set-Cookie')||[];
  res.setHeader('Set-Cookie',[...existing,key+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age]);
}
function newSession(req,res,u) {
  sessions.delete(cookie(req,'cm_session'));
  const token=crypto.randomBytes(32).toString('hex');
  sessions.set(token,{userId:u.id,expires:Date.now()+expire});
  setCookie(res,'cm_session',token,expire/1000);
  return {user:projectUser(u)};
}
function scenario(req,res) {
  const existing=cookie(req,'cm_scenario');
  if (existing && state.scenarios.includes(existing)) return existing;
  const key=crypto.randomBytes(24).toString('hex');
  transaction(s=>{
    s.scenarios.push(key);
    const owners=new Map();
    roles.forEach((role,i)=>{
      const uid=id(); owners.set('demo-'+role,uid);
      s.users.push({id:uid,role,name:names[i],email:'',demo:key});
      notify(s,uid,'Tu espacio de demostración está disponible.');
    });
    for (const p of seeds) {
      const owner=objectById(s.users,owners.get(p.ownerId));
      s.posts.push({...p,id:id(),ownerId:owner.id,org:owner.name,description:p.description+' Organización representada: '+p.org+'.',scenario:key,kind:p.kind||'opportunity'});
    }
  });
  setCookie(res,'cm_scenario',key,60*60*24*365);
  return key;
}
async function readBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415,'Envía los datos en JSON.');
  const parts=[];
  let size=0;
  for await (const part of req) {
    size+=part.length;
    if (size>3000000) fail(413,'El archivo o formulario supera el tamaño permitido.');
    parts.push(part);
  }
  try {
    const body=JSON.parse(Buffer.concat(parts).toString('utf8')||'{}');
    if (!body || Array.isArray(body) || typeof body!=='object') throw Error();
    return body;
  } catch {fail(400,'Formulario JSON inválido.');}
}
async function api(req,res,url) {
  const method=req.method;
  const parts=url.pathname.slice(5).split('/');
  const [route,key]=parts;
  if (parts.length>2) fail(404,'Ruta no disponible.');
  const writable=method==='POST'||method==='PATCH';
  if (writable && req.headers.origin && req.headers.origin!=='http://'+req.headers.host) fail(403,'Origen de solicitud no permitido.');
  const body=writable ? await readBody(req) : {};
  const session=sessions.get(cookie(req,'cm_session'));
  const u=session && session.expires>Date.now() ? state.users.find(x=>x.id===session.userId) : null;
  if (route==='session' && method==='GET') return {user:projectUser(u)};
  if (route==='logout' && method==='POST') {
    sessions.delete(cookie(req,'cm_session'));setCookie(res,'cm_session','',0);return {user:null};
  }
  if (route==='demo' && method==='POST') {
    const role=choice(body.role,roles), key=scenario(req,res);
    return newSession(req,res,state.users.find(x=>x.demo===key&&x.role===role));
  }
  if ((route==='login'||route==='register') && method==='POST') {
    const email=input(body,'email',200).toLowerCase();
    const password=body.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password!=='string' || password.length>256) fail(400,'Revisa el correo y la contraseña.');
    if (route==='register') {
      const role=choice(body.role,roles), name=input(body,'name',120);
      if (password.length<8) fail(400,'La contraseña debe tener al menos 8 caracteres.');
      const salt=crypto.randomBytes(16).toString('hex'), hash=(await derive(password,salt,64)).toString('hex');
      const user={id:id(),name,role,email,salt,hash};
      transaction(s=>{if(s.users.some(v=>v.email===email))fail(409,'El correo ya tiene una cuenta.');s.users.push(user);});
      return newSession(req,res,user);
    }
    const user=state.users.find(v=>!v.demo && v.email===email);
    const actual=await derive(password,user?.salt||'community-match-invalid',64);
    if (!user || !crypto.timingSafeEqual(actual,Buffer.from(user.hash,'hex'))) fail(401,'Correo o contraseña incorrectos.');
    return newSession(req,res,user);
  }
  if (!u && !(route==='posts' && method==='GET')) fail(401,'Inicia sesión para continuar.');
  const scope=u?.demo||scenario(req,res);
  const visible=p=>p.scenario ? p.scenario===scope : !u?.demo;
  const findPost=(s,pid)=>objectById(s.posts.filter(visible),pid);
  if (route==='posts' && method==='GET') return state.posts.filter(visible).sort((a,b)=>b.date.localeCompare(a.date)).map(projectPost);
  if (route==='posts' && !key && method==='POST') {
    const kind=choice(body.kind||'opportunity',['opportunity','voice']);
    if (kind==='voice' && u.role!=='comunidad') fail(403,'El registro de Voz del Territorio requiere un perfil comunitario.');
    const p={id:id(),ownerId:u.id,org:u.name,date:now(),status:'Abierta',kind,scenario:u.demo||null};
    for(const k of ['title','description','category','location']) p[k]=input(body,k,k==='description'?6000:180);
    for(const k of ['resources','requirements','region','solution']) p[k]=input(body,k,2400,false);
    p.evidence=evidence(body.evidence);
    if(kind==='voice') {
      p.affected=numeric(body.affected,1,100000000,true);p.urgency=input(body,'urgency',50);
      p.lat=numeric(body.lat,-90,90);p.lng=numeric(body.lng,-180,180);
    }
    return transaction(s=>{s.posts.push(p);return projectPost(p);});
  }
  if(route==='posts' && key && method==='PATCH') return transaction(s=>{
    const p=findPost(s,key);if(p.ownerId!==u.id)fail(403,'Solo la organización responsable puede editar el estado.');
    p.status=choice(body.status,['Abierta','En evaluación','Cerrada']);return projectPost(p);
  });
  if(route==='saved' && method==='GET')return state.saved[u.id]||[];
  if(route==='saved' && key && method==='POST')return transaction(s=>{
    findPost(s,key);const list=s.saved[u.id]||[];
    return s.saved[u.id]=list.includes(key)?list.filter(x=>x!==key):[...list,key];
  });
  if(route==='collabs' && method==='GET')return state.collabs.filter(c=>c.members.includes(u.id)).map(c=>viewCollab(state,c,u));
  if(route==='collabs' && !key && method==='POST')return transaction(s=>{
    const p=findPost(s,body.postId);
    if(p.ownerId===u.id || p.status==='Cerrada')fail(409,'Esta publicación no admite una nueva solicitud de contacto.');
    const text=input(body,'message',5000);
    let c=s.collabs.find(c=>c.postId===p.id&&c.members.includes(u.id));
    if(!c){c={id:id(),postId:p.id,title:p.title,org:p.org,date:now(),status:'En evaluación',members:[u.id,p.ownerId]};s.collabs.push(c);}
    makeMessage(s,c,u,text);return viewCollab(s,c,u);
  });
  if(route==='collabs' && key && method==='PATCH')return transaction(s=>{
    const c=checkMember(objectById(s.collabs,key),u);
    if(body.validation!==undefined)c.validation=validateReview(body.validation);
    if(body.status!==undefined || body.validation===undefined)c.status=choice(body.status,['En evaluación','En curso','Finalizada','Descartada']);
    notify(s,c.members.find(x=>x!==u.id),c.title+' · '+c.status);return viewCollab(s,c,u);
  });
  if(route==='messages' && method==='GET'){
    const ids=new Set(state.collabs.filter(c=>c.members.includes(u.id)).map(c=>c.id));
    return state.messages.filter(m=>ids.has(m.collabId));
  }
  if(route==='messages' && method==='POST')return transaction(s=>makeMessage(s,checkMember(objectById(s.collabs,body.collabId),u),u,input(body,'text',5000)));
  if(route==='notifications' && method==='GET')return state.notifications.filter(n=>n.userId===u.id).reverse();
  if(route==='profile' && method==='PATCH')return transaction(s=>{
    const user=objectById(s.users,u.id);user.name=input(body,'name',120);
    s.posts.filter(p=>p.ownerId===u.id).forEach(p=>p.org=user.name);return {user:projectUser(user)};
  });
  fail(404,'Ruta no disponible.');
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
  try{
    if(!process.env.VERCEL && !/^((127\.0\.0\.1)|(localhost))(:\d+)?$/.test(req.headers.host||''))fail(403,'El servidor acepta conexiones locales.');
    const url=new URL(req.url,'http://127.0.0.1');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    if(url.pathname.startsWith('/api/')){
      const result=await api(req,res,url);
      res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify(result));return;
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
