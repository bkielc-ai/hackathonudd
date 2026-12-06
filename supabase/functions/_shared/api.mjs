import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { promisify } from 'node:util';

const derive = promisify(crypto.scrypt);
const roles = ['empresa', 'municipalidad', 'comunidad'];
const names = ['Red de Empresas Locales', 'Mesa de Municipios Asociados', 'Red de Organizaciones Comunitarias'];
const expire = 1000 * 60 * 60 * 12;
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function fail(status, message) {throw Object.assign(new Error(message),{status});}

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
function setCookie(req,cookies,key,value,age) {
  const secure=req.secureCookies ? '; Secure' : '';
  cookies.push(key+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+secure);
}
function sessionKey(token) {
  return token ? crypto.createHash('sha256').update(token).digest('hex') : '';
}
function newSession(req,cookies,u,transaction) {
  const token=crypto.randomBytes(32).toString('hex');
  const time=Date.now();
  transaction(s=>{
    delete s.sessions[sessionKey(cookie(req,'cm_session'))];
    for(const [key,session] of Object.entries(s.sessions)) {
      if(session.expires<=time) delete s.sessions[key];
    }
    s.sessions[sessionKey(token)]={userId:u.id,expires:time+expire};
  });
  setCookie(req,cookies,'cm_session',token,expire/1000);
  return {user:projectUser(u)};
}
function scenario(req,cookies,state,transaction,seeds) {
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
  setCookie(req,cookies,'cm_scenario',key,60*60*24*365);
  return key;
}
async function readBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415,'Envía los datos en JSON.');
  const parts=[];
  let size=0;
  for await (const part of req.body ?? []) {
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
export function createApi(withState, seeds) {
  return async req => {
    const cookies=[];
    try {
      const writable=req.method==='POST'||req.method==='PATCH';
      if (writable && (req.requireOrigin || req.headers.origin) && req.headers.origin!==req.origin)
        fail(403,'Origen de solicitud no permitido.');
      const body=writable ? await readBody(req) : {};
      // Listing posts can initialize a new demo scenario.
      const mayWrite=writable || (req.method==='GET' && req.pathname==='/api/posts');
      const result=await withState(mayWrite,(state,transaction)=>api(req,cookies,body,state,transaction,seeds));
      return {status:200,body:result,cookies};
    } catch (error) {
      const status=error.status||500;
      if(status===500) console.error(error);
      return {status,body:{error:status===500?'No se pudo guardar o consultar la información.':error.message},cookies:[]};
    }
  };
}

async function api(req,cookies,body,state,transaction,seeds) {
  const method=req.method;
  const parts=req.pathname.slice(5).split('/');
  const [route,key]=parts;
  if (parts.length>2) fail(404,'Ruta no disponible.');
  const keyForSession=sessionKey(cookie(req,'cm_session'));
  const session=state.sessions[keyForSession];
  const u=session && session.expires>Date.now() ? state.users.find(x=>x.id===session.userId) : null;
  if (route==='session' && method==='GET') return {user:projectUser(u)};
  if (route==='logout' && method==='POST') {
    if(session) transaction(s=>{delete s.sessions[keyForSession];});
    setCookie(req,cookies,'cm_session','',0);return {user:null};
  }
  if (route==='demo' && method==='POST') {
    const role=choice(body.role,roles), key=scenario(req,cookies,state,transaction,seeds);
    return newSession(req,cookies,state.users.find(x=>x.demo===key&&x.role===role),transaction);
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
      return newSession(req,cookies,user,transaction);
    }
    const user=state.users.find(v=>!v.demo && v.email===email);
    const actual=await derive(password,user?.salt||'community-match-invalid',64);
    if (!user || !crypto.timingSafeEqual(actual,Buffer.from(user.hash,'hex'))) fail(401,'Correo o contraseña incorrectos.');
    return newSession(req,cookies,user,transaction);
  }
  if (!u && !(route==='posts' && method==='GET')) fail(401,'Inicia sesión para continuar.');
  const scope=u?.demo || (route==='posts'&&method==='GET' ? scenario(req,cookies,state,transaction,seeds) : cookie(req,'cm_scenario'));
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
