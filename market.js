(() => {
'use strict';
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = 'market.css';
document.head.append(sheet);
const cm = () => window.cm;
const api = (path, options) => cm().api(path, options);
const go = route => cm().go(route);
const view = () => document.querySelector('#view');
const $ = (selector, root = view()) => root.querySelector(selector);
const $$ = (selector, root = view()) => [...root.querySelectorAll(selector)];
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const roles = {empresa:'Empresa', municipalidad:'Municipalidad', comunidad:'Comunidad'};
const categories = ['Proveedores','Empleo','Infraestructura','Transporte','Inversión','Servicios','Capacitación','Maquinaria','Recursos compartidos','Necesidades comunitarias'];
const colors = ['#087F8C','#6d5aa0','#a75b2a','#276692','#287248','#4d638c','#7555a1','#855535','#076f71','#8d546d'];
const icons = {
 Proveedores:'M3 10l9-6 9 6M5 10v10h14V10M8 20v-6h8v6', Empleo:'M3 8h18v12H3zM8 8V5h8v3M3 12c5 3 13 3 18 0', Infraestructura:'M4 20V8l8-4v16M12 10h7v10M2 20h20M7 11h1m-1 4h1', Transporte:'M3 6h12v11H3zM15 9h4l2 4v4h-6M6 19a2 2 0 1 0 0-4 2 2 0 1 0 0 4M18 19a2 2 0 1 0 0-4 2 2 0 1 0 0 4', Inversión:'M4 19h16M5 15l5-5 3 3 7-8m-5 0h5v5', Servicios:'M4 18h16M5 15a7 7 0 0114 0zM12 8V5', Capacitación:'M2 9l10-5 10 5-10 5zM6 12v5l6 3 6-3v-5', Maquinaria:'M4 18h16M6 16V7h12M14 7v5l3 2', 'Recursos compartidos':'M4 7h11l-3-3m8 13H9l3 3M4 7v6m16 4v-6', 'Necesidades comunitarias':'M4 12l8-8 8 8M6 11v9h12v-9M10 20v-6h4v6', saved:'M6 4h12v17l-6-4-6 4z', pin:'M12 21s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12zM12 11a2 2 0 100-4 2 2 0 000 4', chat:'M4 4h16v12H9l-5 4z', close:'M6 6l12 12M18 6L6 18', bell:'M5 17h14l-2-4V9a5 5 0 00-10 0v4zM10 20h4'};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+(icons[name] || icons.Servicios)+'"/></svg>';
const options = (list, current='') => list.map(x => '<option'+(x===current?' selected':'')+'>'+safe(x)+'</option>').join('');
const fmtDate = date => date && !isNaN(Date.parse(date)) ? new Intl.DateTimeFormat('es-CL',{day:'numeric',month:'short',year:'numeric'}).format(new Date(date)) : '';
const button = (title, action, cls='btn') => '<button class="'+cls+'" data-act="'+action+'">'+safe(title)+'</button>';
const head = (eyebrow, title, sub, action='') => '<header class="mk-head"><div><small>'+safe(eyebrow)+'</small><h1>'+safe(title)+'</h1><p>'+safe(sub)+'</p></div>'+action+'</header>';
const demo = '<div class="mk-demo">Datos demostrativos · Chile</div>';
const empty = text => '<div class="mk-empty">'+safe(text)+'</div>';
let activeDialog;
function closeDialog(){ if(activeDialog?.open) activeDialog.close(); }
function dialog(title, body){
 closeDialog();
 const d=document.createElement('dialog'); d.className='mk-dialog';
 d.innerHTML='<div class="mk-dhead"><h2>'+safe(title)+'</h2><button class="mk-icon" aria-label="Cerrar">'+icon('close')+'</button></div>'+body;
 document.body.append(d); $('.mk-icon',d).onclick=()=>d.close(); d.addEventListener('close',()=>d.remove(),{once:true});
 d.addEventListener('click',e=>{if(e.target===d)d.close()}); activeDialog=d; d.showModal(); return d;
}
function notice(text){
 document.querySelector('.mk-toast')?.remove(); const n=document.createElement('div');n.className='mk-toast';n.setAttribute('role','status');n.textContent=text;document.body.append(n);setTimeout(()=>n.remove(),3800);
}
function asyncClick(node, handler){if(!node)return; node.onclick=async e=>{node.disabled=true;try{await handler(e)}catch(err){notice(err.message || 'No se pudo completar la acción.')}finally{node.disabled=false}}}
async function page(load, paint){
 closeDialog(); const parent=view(), token=document.createElement('div'); token.className='mk';token.innerHTML='<p role="status">Cargando información…</p>';parent.replaceChildren(token);
 try{const data=await load(); if(token.isConnected)paint(token,data)}catch(err){if(token.isConnected){token.innerHTML='<p role="alert">'+safe(err.message || 'Error de conexión.')+'</p>'+button('Reintentar','retry');$('[data-act=retry]',token).onclick=()=>page(load,paint)}}
}
function needUser(){if(cm().user)return true;go('login');return false;}
function authenticated(fn){if(needUser())fn();}
const idSame = (a,b)=>String(a)===String(b);
function own(post){return cm().user && idSame(post.ownerId,cm().user.id);}
function chip(p){return '<span class="mk-chip" style="--accent:'+colors[Math.max(0,categories.indexOf(p.category))]+'">'+icon(p.category)+safe(p.category)+'</span>';}
function card(p,saved){const mark=saved.some(id=>idSame(id,p.id));return '<article class="mk-card"><div class="mk-row">'+chip(p)+'<button class="mk-icon mk-save" aria-pressed="'+mark+'" aria-label="'+(mark?'Quitar de guardadas':'Guardar oportunidad')+'" data-save="'+safe(p.id)+'">'+icon('saved')+'</button></div><h3><button data-detail="'+safe(p.id)+'">'+safe(p.title)+'</button></h3><p>'+safe(p.org)+'</p><div class="mk-place">'+icon('pin')+safe(p.location)+' · '+safe(p.region)+'</div><footer><span>'+safe(p.status)+'</span><time>'+fmtDate(p.date)+'</time></footer></article>';}
function bindCards(root, posts, saved, refresh){
 $$('[data-detail]',root).forEach(n=>n.onclick=()=>details(posts.find(p=>idSame(p.id,n.dataset.detail)),posts,refresh));
 $$('[data-save]',root).forEach(n=>asyncClick(n,async()=>{if(!needUser())return;const next=await api('/saved/'+encodeURIComponent(n.dataset.save),{method:'POST',body:{}});saved.splice(0,saved.length,...next);refresh();notice(saved.some(id=>idSame(id,n.dataset.save))?'Oportunidad guardada.':'Oportunidad retirada de guardadas.')}));
}
function details(p,posts,refresh){
 if(!p)return; const doc=p.evidence;
 const evidence=doc && (/^data:(application\/pdf|image\/(png|jpeg));base64,[A-Za-z0-9+/=\s]+$/.test(doc.data||'') || /^\/api\/evidence\/[a-f0-9-]{36}$/.test(doc.data||'')) ? '<a download="'+safe(doc.name)+'" href="'+safe(doc.data)+'">'+safe(doc.name)+'</a>' : 'Sin archivo adjunto';
 const def=(k,v)=>'<div><dt>'+safe(k)+'</dt><dd>'+safe(v || 'Sin información')+'</dd></div>';
 const candidates=p.kind==='voice'?posts.filter(x=>x.id!==p.id && x.org!==p.org && x.status==='Abierta' && (x.region===p.region || x.category===p.category)).slice(0,3):[];
 const d=dialog(p.title,'<div class="mk-body">'+chip(p)+'<p><b>'+safe(p.org)+'</b><br>'+safe(p.location)+' · '+safe(p.region)+'</p><p>'+safe(p.description)+'</p><dl class="mk-dl">'+def('Estado',p.status)+def('Publicación',fmtDate(p.date))+def('Recursos',p.resources)+def('Requisitos',p.requirements)+(p.kind==='voice'?def('Personas afectadas (estimación)',String(p.affected ?? 'Sin registro'))+def('Urgencia',p.urgency)+def('Posible solución',p.solution)+def('Ubicación declarada',p.lat!=null && p.lng!=null?p.lat+', '+p.lng:'Sin coordenadas'):'')+'<div><dt>Evidencias</dt><dd>'+evidence+'</dd></div></dl>'+(p.kind==='voice'?'<h3>Posibles colaboradores</h3>'+(candidates.length?'<p>Publicaciones abiertas que comparten región o categoría. La capacidad requiere confirmación.</p>'+candidates.map(x=>'<button class="mk-link" data-other="'+safe(x.id)+'">'+safe(x.org)+' · '+safe(x.title)+'</button>').join(''):empty('Aún no hay organizaciones con una publicación relacionada.')):'')+(!own(p)&&p.status==='Abierta'?button('Contactar a la organización','contact'):'')+'</div>');
 $$('[data-other]',d).forEach(n=>n.onclick=()=>details(posts.find(x=>idSame(x.id,n.dataset.other)),posts,refresh));
 const contact=$('[data-act=contact]',d);if(contact)contact.onclick=()=>{if(!cm().user){d.close();go('login');return}const q=dialog('Contactar a '+p.org,'<form class="mk-form"><p>'+safe(p.title)+'</p><label>Mensaje<textarea name="text" required minlength="3" maxlength="1500">Me interesa conocer los requisitos y la disponibilidad para colaborar.</textarea></label><button class="btn">Enviar mensaje</button><p class="mk-error" role="alert"></p></form>');formSubmit(q,async f=>{await api('/collabs',{method:'POST',body:{postId:p.id,message:f.text}});q.close();go('messages')})};
}
function formSubmit(root,handler){
 const form=$('form',root);form.onsubmit=async e=>{e.preventDefault();const submit=$('button[type=submit],button.btn:last-of-type',form)||$('button.btn',form);if(submit.disabled)return;submit.disabled=true;const error=$('.mk-error',form);if(error)error.textContent='';try{await handler(Object.fromEntries(new FormData(form)),form)}catch(err){if(error)error.textContent=err.message;else notice(err.message)}finally{submit.disabled=false}};
}
const state={query:'',category:'',region:'',sort:'Recientes',savedOnly:false};
function listings(voice=false, mine=false){
 return page(async()=>Promise.all([api('/posts'),cm().user?api('/saved'):[]]),(root,[all,saved])=>{
 const posts=all.filter(p=>(!voice || p.kind==='voice') && (!mine || own(p)));
 const canCreate=!voice || cm().user?.role==='comunidad' || !cm().user;
 const labels=mine?['Área de trabajo','Mis publicaciones','Gestiona tus convocatorias, necesidades y recursos.']:voice?['Participación comunitaria','Voz del Territorio','Necesidades identificadas por las organizaciones que viven y trabajan en el territorio.']:['Red de colaboración','Marketplace','Encuentra organizaciones, recursos y oportunidades en el territorio.'];
 const params=(voice||mine)?{query:'',category:'',region:'',sort:'Recientes',savedOnly:false}:state;
 root.innerHTML=head(...labels,canCreate?button(voice?'Registrar problemática':'Publicar oportunidad','new'):'')+demo+'<section class="mk-tools"><label class="mk-grow">Buscar<input type="search" placeholder="Título, organización o comuna" aria-label="Buscar oportunidades"></label><label>Categoría<select name="category"><option value="">Todas las categorías</option>'+options(categories,params.category)+'</select></label><label>Región<select name="region"><option value="">Todas las regiones</option>'+options([...new Set(posts.map(p=>p.region).filter(Boolean))].sort(),params.region)+'</select></label><label>Orden<select name="sort">'+options(['Recientes','Más antiguas','Título A–Z'],params.sort)+'</select></label></section><div class="mk-row"><p class="mk-count" aria-live="polite"></p>'+(!mine?'<label class="mk-check"><input type="checkbox" '+(params.savedOnly?'checked':'')+'> Solo guardadas</label>':'')+'</div><div class="mk-grid"></div>';
 const query=$('[type=search]',root);query.value=params.query;
 const render=()=>{let items=posts.filter(p=>(!params.category||p.category===params.category)&&(!params.region||p.region===params.region)&&(!params.savedOnly||saved.some(id=>idSame(id,p.id)))&&norm([p.title,p.org,p.location,p.region,p.description].join(' ')).includes(norm(params.query)));items.sort((a,b)=>params.sort==='Título A–Z'?a.title.localeCompare(b.title,'es'):((params.sort==='Recientes'?-1:1)*(new Date(a.date)-new Date(b.date))));$('.mk-count',root).textContent=items.length+' '+(items.length===1?'publicación':'publicaciones');
 const grid=$('.mk-grid',root);grid.innerHTML=items.length?items.map(p=>'<div>'+card(p,saved)+(mine?'<label class="mk-status">Estado<select data-status="'+safe(p.id)+'">'+options(['Abierta','En evaluación','Cerrada'],p.status)+'</select></label>':'')+'</div>').join(''):empty('No hay publicaciones para estos filtros.');
 bindCards(grid,all,saved,render);$$('[data-status]',grid).forEach(n=>n.onchange=async()=>{n.disabled=true;const p=posts.find(x=>idSame(x.id,n.dataset.status));try{await api('/posts/'+encodeURIComponent(p.id),{method:'PATCH',body:{status:n.value}});p.status=n.value;render();notice('Estado actualizado.')}catch(e){n.value=p.status;notice(e.message)}finally{n.disabled=false}})};
 query.oninput=()=>{params.query=query.value;render()};$$('select[name]',root).forEach(n=>n.onchange=()=>{params[n.name]=n.value;render()});const chk=$('[type=checkbox]',root);if(chk)chk.onchange=()=>{if(chk.checked&&!cm().user){chk.checked=false;go('login');return}params.savedOnly=chk.checked;render()};const add=$('[data-act=new]',root);if(add)add.onclick=()=>authenticated(()=>publication(voice,()=>listings(voice,mine)));render();
 });
}
const territories={
'Arica y Parinacota':['Arica',-18.48,-70.31],'Tarapacá':['Iquique',-20.21,-70.15],Antofagasta:['Calama',-22.46,-68.93],Atacama:['Copiapó',-27.37,-70.33],Coquimbo:['Coquimbo',-29.95,-71.34],Valparaíso:['Quillota',-32.88,-71.25],'Metropolitana de Santiago':['San Bernardo',-33.59,-70.7],'O’Higgins':['Rancagua',-34.17,-70.74],Maule:['Talca',-35.43,-71.67],Ñuble:['Chillán',-36.61,-72.10],Biobío:['Coronel',-37.03,-73.13],'La Araucanía':['Temuco',-38.74,-72.6],'Los Ríos':['Valdivia',-39.81,-73.25],'Los Lagos':['Puerto Montt',-41.47,-72.94],Aysén:['Coyhaique',-45.57,-72.07],Magallanes:['Punta Arenas',-53.16,-70.92]};
const field=(label,name,attrs='required maxlength="160"',tag='input')=>'<label>'+label+(tag==='textarea'?'<textarea name="'+name+'" '+attrs+'></textarea>':'<input name="'+name+'" '+attrs+'>')+'</label>';
const readEvidence = async f => {
 if(!f?.size)return null;
 if(f.size>2*1024*1024)throw Error('El archivo supera los 2 MB.');
 if(!['application/pdf','image/jpeg','image/png'].includes(f.type))throw Error('Selecciona un PDF, JPG o PNG.');
 return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error('No se pudo leer el archivo.'));r.onload=()=>resolve({name:f.name,data:r.result});r.readAsDataURL(f)});
};
function publication(voice,done){
 const u=cm().user, d=dialog(voice?'Registrar problemática':'Publicar oportunidad','<form class="mk-form"><p>Organización responsable · <b>'+safe(u.name)+'</b></p>'+field(voice?'Nombre de la problemática':'Título de la oportunidad','title','required minlength="5" maxlength="150"')+'<div class="mk-pair"><label>Región<select name="region">'+options(Object.keys(territories),'Metropolitana de Santiago')+'</select></label>'+field('Comuna','location','required value="San Bernardo" maxlength="100"')+'</div><label>Categoría<select name="category">'+options(categories,voice?'Necesidades comunitarias':'Proveedores')+'</select></label>'+field('Descripción','description','required minlength="10" maxlength="3000"','textarea')+field('Recursos disponibles o necesarios','resources','required maxlength="1500"','textarea')+field('Requisitos de colaboración','requirements','required maxlength="1500"')+(voice?'<div class="mk-pair">'+field('Personas afectadas (estimación)','affected','required type="number" min="1" max="10000000"')+'<label>Urgencia<select name="urgency">'+options(['Baja','Media','Alta'],'Media')+'</select></label></div>'+field('Posibles soluciones','solution','required maxlength="1500"','textarea')+'<fieldset><legend>Ubicar la problemática</legend><p>Selecciona un punto en la cuadrícula local o introduce sus coordenadas. La cuadrícula está centrada en la comuna de referencia de la región.</p><svg class="mk-locator" viewBox="0 0 400 150" preserveAspectRatio="none" role="img" aria-label="Cuadrícula geográfica local"><defs><pattern id="mk-mapgrid" width="40" height="30" patternUnits="userSpaceOnUse"><path d="M40 0H0V30" fill="none" stroke="#427179"/></pattern></defs><rect width="400" height="150" fill="#153b4d"/><rect width="400" height="150" fill="url(#mk-mapgrid)"/><text x="12" y="21" fill="white" font-size="12">N ↑</text><circle cx="200" cy="75" r="6" fill="#41e3a8" stroke="white" stroke-width="2"/></svg><div class="mk-pair">'+field('Latitud','lat','type="number" step="any" min="-90" max="90" required value="-33.59"')+field('Longitud','lng','type="number" step="any" min="-180" max="180" required value="-70.7"')+'</div></fieldset>':'')+'<label>Evidencia opcional · JPG, PNG o PDF hasta 2 MB<input type="file" name="file" accept="application/pdf,image/jpeg,image/png"></label><p class="mk-error" role="alert"></p><button class="btn" type="submit">Publicar</button></form>');
 const form=$('form',d), get=n=>form.elements.namedItem(n);
 const coords=()=>territories[get('region').value];
 function place(){if(!voice)return;const [,lat,lng]=coords(), point=$('.mk-locator circle',d),x=200+(Number(get('lng').value)-lng)*4000,y=75-(Number(get('lat').value)-lat)*3000;point.setAttribute('cx',x);point.setAttribute('cy',y)}
 get('region').onchange=()=>{const [loc,lat,lng]=coords();get('location').value=loc;if(voice){get('lat').value=lat;get('lng').value=lng;place()}};
 if(voice){get('lat').oninput=place;get('lng').oninput=place;$('.mk-locator',d).onclick=e=>{const rect=e.currentTarget.getBoundingClientRect(),[,lat,lng]=coords();get('lat').value=(lat+(0.5-(e.clientY-rect.top)/rect.height)*.05).toFixed(5);get('lng').value=(lng+((e.clientX-rect.left)/rect.width-.5)*.1).toFixed(5);place()}}
 formSubmit(d,async f=>{const evidence=await readEvidence(f.file);delete f.file;for(const n of ['lat','lng','affected'])if(f[n]!==undefined)f[n]=Number(f[n]);await api('/posts',{method:'POST',body:{...f,kind:voice?'voice':'opportunity',evidence}});d.close();notice('Publicación registrada.');done()});
}
const measures = [
 ['discovery','¿Se descubrió una oportunidad que la organización desconocía?'],
 ['data','¿Los datos disponibles permitieron tomar una decisión?'],
 ['economics','¿La alternativa local resulta económicamente viable?'],
 ['capacity','¿Se verificó la capacidad del proveedor?'],
 ['process','¿La plataforma aportó valor frente al proceso habitual?'],
 ['impact','¿Hay evidencia de un beneficio adicional para el territorio?'],
 ['geography','¿Los datos territoriales mejoraron la recomendación?'],
 ['viability','¿Se identificó a tiempo una condición de inviabilidad?']
];
function validation(project){
 const previous=project.validation||{}, fields=measures.map(([key,label])=>'<label>'+safe(label)+'<select name="'+key+'">'+options(['Pendiente','Sí','No','Parcial'],previous[key]||'Pendiente')+'</select></label>').join('');
 const d=dialog('Evaluar la colaboración','<form class="mk-form"><p><b>'+safe(project.title)+'</b></p><p>Registra qué pudo comprobarse y qué evidencia respalda la conclusión. Ambas organizaciones pueden actualizar esta ficha.</p>'+fields+'<label>Evidencias, fuentes y supuestos<textarea name="notes" maxlength="2400">'+safe(previous.notes||'')+'</textarea></label><p class="mk-error" role="alert"></p><button class="btn" type="submit">Guardar evaluación</button></form>');
 formSubmit(d,async f=>{await api('/collabs/'+encodeURIComponent(project.id),{method:'PATCH',body:{validation:f}});d.close();notice('Evaluación compartida guardada.');collabs()});
}
function collabs(){
 if(!needUser())return;
 return page(()=>api('/collabs'),(root,items)=>{
 root.innerHTML=head('Área de trabajo','Mis colaboraciones','Revisa las conversaciones abiertas y actualiza el avance de cada iniciativa.')+demo+(items.length?'<div class="mk-stack">'+items.map(x=>'<article class="mk-strip"><div><small>'+safe(x.otherOrg||x.org)+'</small><h3>'+safe(x.title)+'</h3><p>'+fmtDate(x.date)+'</p></div><label>Estado<select data-id="'+safe(x.id)+'">'+options(['En evaluación','En curso','Finalizada','Descartada'],x.status)+'</select></label><button class="btn secondary" data-eval="'+safe(x.id)+'">Evaluar</button><button class="btn secondary" data-conv="'+safe(x.id)+'">Ver mensajes</button></article>').join('')+'</div>':empty('Aún no tienes colaboraciones. Contacta a una organización desde una oportunidad.')+button('Buscar oportunidades','market'));$$('[data-eval]',root).forEach(n=>n.onclick=()=>validation(items.find(x=>idSame(x.id,n.dataset.eval))));const b=$('[data-act=market]',root);if(b)b.onclick=()=>go('marketplace');$$('[data-conv]',root).forEach(n=>n.onclick=()=>{selectedChat=n.dataset.conv;go('messages')});
 $$('select',root).forEach(n=>n.onchange=async()=>{n.disabled=true;const x=items.find(item=>idSame(item.id,n.dataset.id));try{await api('/collabs/'+encodeURIComponent(n.dataset.id),{method:'PATCH',body:{status:n.value}});x.status=n.value;notice('Colaboración actualizada.')}catch(e){n.value=x.status;notice(e.message)}finally{n.disabled=false}});
 });
}
let selectedChat=null;
function messages(){
 if(!needUser())return;
 return page(async()=>Promise.all([api('/collabs'),api('/messages')]),(root,[chats,msgs])=>{
 root.innerHTML=head('Área de trabajo','Mensajes','Conversa con las organizaciones vinculadas a tus colaboraciones.')+demo;
 if(!chats.length){root.insertAdjacentHTML('beforeend',empty('Todavía no tienes conversaciones. Abre una oportunidad y contacta a la organización responsable.')+button('Explorar oportunidades','market'));$('[data-act=market]',root).onclick=()=>go('marketplace');return}
 let selected=chats.find(c=>idSame(c.id,selectedChat))||chats[0];
 root.insertAdjacentHTML('beforeend','<div class="mk-thread"><aside aria-label="Conversaciones"></aside><section></section></div>');
 function draw(){selectedChat=selected.id;const aside=$('.mk-thread aside',root),main=$('.mk-thread section',root);aside.innerHTML=chats.map(c=>'<button aria-pressed="'+idSame(c.id,selected.id)+'" data-id="'+safe(c.id)+'"><strong>'+safe(c.title)+'</strong><small>'+safe(c.otherOrg||c.org)+'</small></button>').join('');$$('button',aside).forEach(b=>b.onclick=()=>{selected=chats.find(c=>idSame(c.id,b.dataset.id));draw()});const current=msgs.filter(m=>idSame(m.collabId,selected.id)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));main.innerHTML='<h3>'+safe(selected.title)+'</h3><small>'+safe(selected.otherOrg||selected.org)+'</small><div class="mk-history">'+(current.length?current.map(m=>'<div class="mk-msg '+(idSame(m.fromId,cm().user.id)?'mine':'')+'"><small>'+safe(m.fromName)+' · '+fmtDate(m.date)+'</small><p>'+safe(m.text)+'</p></div>').join(''):empty('Inicia la conversación.'))+'</div><form class="mk-form">'+field('Mensaje','text','required minlength="1" maxlength="1500"','textarea')+'<p class="mk-error" role="alert"></p><button type="submit" class="btn">Enviar</button></form>';const hist=$('.mk-history',main);hist.scrollTop=hist.scrollHeight;formSubmit(main,async f=>{const t=f.text.trim();if(!t)throw Error('Escribe un mensaje.');await api('/messages',{method:'POST',body:{collabId:selected.id,text:t}});messages()})}
 draw();
 });
}
function settings(){
 if(!needUser())return;
 return page(async()=>cm().user,(root,u)=>{root.innerHTML=head('Cuenta','Configuración','Administra los datos de tu organización.')+'<form class="mk-form mk-panel">'+field('Nombre de la organización','name','required minlength="2" maxlength="100" value="'+safe(u.name)+'"')+'<p>Perfil · <b>'+safe(roles[u.role])+'</b></p><p class="mk-error" role="alert"></p><button type="submit" class="btn">Guardar cambios</button></form>';formSubmit(root,async f=>{const name=f.name.trim();if(name.length<2)throw Error('Ingresa el nombre de la organización.');const result=await api('/profile',{method:'PATCH',body:{name}});Object.assign(cm().user,result.user||{name});notice('Datos de la organización actualizados.');go('settings')})});
}
function notify(){if(!needUser())return;return page(()=>api('/notifications'),(root,items)=>{root.innerHTML=head('Área de trabajo','Notificaciones','Actividad relacionada con tus publicaciones y colaboraciones.')+(items.length?items.map(x=>'<article class="mk-strip">'+icon('bell')+'<div><b>'+safe(x.text)+'</b><p>'+fmtDate(x.date)+'</p></div></article>').join(''):empty('No tienes notificaciones.'))})}
function dashboard(){
 if(!needUser())return;
 return page(()=>Promise.all([api('/posts'),api('/saved'),api('/collabs'),api('/notifications')]),(root,[posts,saved,projects,news])=>{
 const u=cm().user, active=posts.filter(p=>p.status==='Abierta'), cats={empresa:['Proveedores','Empleo','Transporte','Inversión','Servicios'],municipalidad:['Inversión','Infraestructura','Necesidades comunitarias','Capacitación'],comunidad:['Empleo','Capacitación','Recursos compartidos','Servicios','Transporte']}[u.role]||[],recommended=active.filter(p=>!own(p)&&cats.includes(p.category)),count=posts.filter(p=>own(p)).length,voices=posts.filter(p=>p.kind==='voice'),est=voices.reduce((s,p)=>s+(Number(p.affected)||0),0);
 const tiles=[['Oportunidades abiertas',active.length,'marketplace'],['Por afinidad con tu perfil',recommended.length,'match'],['Guardadas',saved.length,'saved'],['Colaboraciones',projects.length,'collabs']];
 root.innerHTML=head(roles[u.role]+' · '+u.name,'Resumen territorial',{empresa:'Encuentra proveedores, talento y alternativas locales para tu organización.',municipalidad:'Identifica necesidades y coordina proyectos con actores del territorio.',comunidad:'Visibiliza capacidades y da seguimiento a las necesidades de tu comunidad.'}[u.role],button(u.role==='comunidad'?'Registrar necesidad':'Publicar oportunidad','new'))+demo+'<section class="mk-tiles">'+tiles.map(([label,val,r])=>'<button data-route="'+r+'"><span>'+label+'</span><strong>'+val+'</strong></button>').join('')+'</section><div class="mk-dashcols"><section class="mk-panel"><div class="mk-row"><h2>Actividad territorial</h2>'+button('Explorar mapa','map','btn secondary')+'</div><div class="mk-mapband"><div><small>COBERTURA DEL ESCENARIO</small><strong>'+new Set(posts.map(p=>p.region)).size+' regiones</strong><span>'+new Set(posts.map(p=>p.location)).size+' comunas con publicaciones</span></div><svg viewBox="0 0 280 120" aria-hidden="true"><defs><pattern id="boardgrid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#305660" stroke-width=".6"/></pattern></defs><rect width="280" height="120" fill="url(#boardgrid)"/><path d="M255 9Q220 12 205 34L177 35 142 52 132 69 102 73 77 88 27 111M204 34l-14 41-57 24-31-26M142 52l-34-15-59 29" fill="none" stroke="#46bbac" stroke-width="2"/>'+[[205,34],[142,52],[102,73],[77,88],[190,75]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="8" fill="#27b78b" opacity=".23"/><circle cx="'+x+'" cy="'+y+'" r="3.5" fill="#7df6b9"/>').join('')+'</svg></div><dl class="mk-dl"><div><dt>Búsquedas de proveedores abiertas</dt><dd>'+active.filter(p=>p.category==='Proveedores').length+'</dd></div><div><dt>Personas afectadas declaradas¹</dt><dd>'+est.toLocaleString('es-CL')+'</dd></div></dl><small>¹ Suma de estimaciones comunitarias. Una persona puede figurar en más de una publicación.</small></section><section class="mk-panel"><h2>Mi organización</h2><div class="mk-menu">'+[['posts','Mis publicaciones',count],['collabs','En seguimiento',projects.filter(p=>['En curso','En evaluación'].includes(p.status)).length],['notifications','Notificaciones',news.length],['messages','Mensajes','›']].map(([r,t,n])=>'<button data-route="'+r+'">'+t+'<b>'+n+'</b></button>').join('')+'</div></section></div><div class="mk-row"><h2>Oportunidades para tu perfil</h2>'+button('Ajustar criterios','match','btn secondary')+'</div><p>Selección por categoría y perfil de organización. Smart Match permite evaluar la compatibilidad territorial.</p><div class="mk-grid">'+(recommended.length?recommended.slice(0,3).map(p=>card(p,saved)).join(''):empty('Sin oportunidades afines disponibles.'))+'</div><h2>Publicaciones recientes</h2><div class="mk-stack">'+[...posts].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,4).map(p=>'<div class="mk-strip"><div><small>'+safe(p.org)+' · '+fmtDate(p.date)+'</small><h3><button class="mk-link" data-detail="'+safe(p.id)+'">'+safe(p.title)+'</button></h3></div>'+chip(p)+'</div>').join('')+'</div>';
 const route=r=>{if(r==='saved'){Object.assign(state,{query:'',category:'',region:'',savedOnly:true});go('marketplace')}else if(r==='notifications')notify();else go(r)};
 $$('[data-route]',root).forEach(n=>n.onclick=()=>route(n.dataset.route));$('[data-act=map]',root).onclick=()=>go('explore');$('[data-act=match]',root).onclick=()=>go('match');$('[data-act=new]',root).onclick=()=>publication(u.role==='comunidad',dashboard);bindCards(root,posts,saved,dashboard);
 });
}
window.market={marketplace:()=>listings(),voice:()=>listings(true),posts:()=>{if(needUser())return listings(false,true)},collabs,messages,settings,dashboard,notifications:notify};
})();
