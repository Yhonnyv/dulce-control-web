const RecetarioStudio=(()=>{
 const categories=['Tortas Clásicas','Tortas de Evento','Tartas y Pies','Boxes y Mesa Dulce','Pastelería Seca','Subrecetas y Bases','Rellenos y Coberturas'];
 const BUCKET='recetas-fotos';
 const fmt=n=>n==null?'—':(n/100).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2});
 const fmtGram=n=>n==null||!Number.isFinite(n)?'—':(n/100).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2,maximumFractionDigits:4});
 function costPerGram(raw,t={}){
  if(raw==null||!t?.por_gramo)return null;
  const peso=Number(t.peso_total_g);
  return Number.isFinite(peso)&&peso>0?raw/peso:null;
 }
 const paths={
  heart:'M12 21 3 12C-3 5 6-1 12 6c6-7 15-1 9 6Z',
  copy:'M9 9h12v12H9ZM5 15H3V3h12v2',
  edit:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4M13 21h8',
  trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
  camera:'M4 8h3l2-3h6l2 3h3v11H4ZM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'
 };
 function hasPhoto(t){return Boolean(t?.foto_activa&&typeof t?.foto_path==='string'&&t.foto_path.includes('/'))}
 function scale(base,target,mold=false){return base>0&&target>0?Math.max(.25,Math.pow(target/base,mold?2:1)):1}
 function price(raw,t={},factor=1){
  if(raw==null)return {};
  const labor=Math.round((t.hora||0)*(t.labor||0)*100/60);
  const total=Math.round(raw*factor+labor*(.4+.6*factor)+100*((t.indirectos||0)+(t.envase||0)));
  return {total,labor,suggested:Math.round(total/Math.max(.1,1-(t.margen??30)/100))};
 }
 function amounts(rows,lines,ingredients){
  const costs=new Map(),recipes=new Map(rows.map(r=>[r.id,r])),stock=new Map(ingredients.map(i=>[i.id,i]));
  function compute(id,path=[]){
   if(costs.has(id))return costs.get(id);
   const r=recipes.get(id);
   if(!r||r.archivado||path.includes(id)||path.length>=5)return null;
   const components=[];
   const missingPrices=new Set();
   let direct=0,subs=0;
   for(const d of lines.get(id)||[]){
    const item=stock.get(d.ingrediente_id);if(!item)return null;
    const faltaPrecio=!(Number(item.precio_presentacion)>0);
    if(faltaPrecio)missingPrices.add(item.nombre);
    const cost=Math.round(100*item.precio_presentacion*d.cantidad_base/item.cantidad_presentacion+1e-8);
    direct+=cost;components.push({name:item.nombre,unit:item.unidad_base,qty:+d.cantidad_base,cost,missingPrice:faltaPrecio});
   }
   for(const d of r.subrecetas||[]){
    const part=compute(d.id,[...path,id]);if(!part)return null;
    for(const mp of part.missingPrices||[])missingPrices.add(mp);
    const sr=recipes.get(d.id);
    const inGrams=d.unidad==='g';
    const subWeight=inGrams?Number(sr?.tecnica?.peso_total_g):0;
    if(inGrams&&!(subWeight>0))return null;
    const factor=inGrams?Number(d.cantidad)/subWeight:Number(d.cantidad);
    const cost=Math.round(part.raw*factor+1e-8);
    subs+=cost;components.push({name:'Subreceta: '+sr.nombre,unit:inGrams?'g':'lote',qty:+d.cantidad,cost,missingPrice:Boolean(part.missingPrices?.length)});
   }
   if(!components.length)return null;
   const waste=Math.round((direct+subs)*(r.merma||0)/100+1e-8);
   const value={direct,subs,waste,raw:direct+subs+waste,components,missingPrices:[...missingPrices]};
   costs.set(id,value);return value;
  }
  for(const r of rows)compute(r.id);
  return costs;
 }
 async function compressPhoto(file){
  if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Elegí una imagen JPG, PNG o WebP.');
  if(file.size>10485760)throw Error('La imagen supera los 10 MB.');
  const url=URL.createObjectURL(file);
  try{
   const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('No se pudo leer la imagen.'));i.src=url});
   const max=900,ratio=Math.min(1,max/Math.max(img.width||1,img.height||1));
   const w=Math.max(1,Math.round(img.width*ratio)),h=Math.max(1,Math.round(img.height*ratio));
   const canvas=document.createElement('canvas');
   canvas.width=w;canvas.height=h;
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.82));
   if(!blob)throw Error('No se pudo procesar la imagen.');
   return blob;
  }finally{URL.revokeObjectURL(url)}
 }
 function start(db,filter){
  const $=id=>document.getElementById(id),grid=$('rejilla'),detail=$('detalle'),editor=$('editor'),photoModal=$('modal-foto');
  const add=(parent,tag,text='',cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el};
  function button(parent,label,fn,key){
   const b=add(parent,'button',key?'':label,key||'');b.type='button';b.onclick=fn;
   if(key){
    b.title=label;b.setAttribute('aria-label',label);
    b.innerHTML='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
   }
   return b;
  }
  const status=msg=>{$('estado').textContent=msg};
  let type='todas',costs=new Map(),version=0,timer=null;
  let editorPhotoPath='',photoTarget=null,photoBusy=false,uidCache=null;
  const signedUrls=new Map();
  const keys=['molde','labor','hora','margen','indirectos','envase','horno','forma','alergenos'];

  async function currentUid(){
   if(uidCache)return uidCache;
   const {data,error}=await db.auth.getUser();
   if(error||!data?.user?.id)throw Error('Volvé a iniciar sesión.');
   uidCache=data.user.id;return uidCache;
  }
  async function uploadToBucket(file,oldPath){
   if(!db.storage)throw Error('El almacenamiento de imágenes no está disponible.');
   const blob=await compressPhoto(file);
   const uid=await currentUid();
   const newPath=uid+'/'+crypto.randomUUID()+'.jpg';
   const {error}=await db.storage.from(BUCKET).upload(newPath,blob,{contentType:'image/jpeg',upsert:false});
   if(error)throw Error('No se pudo subir la imagen. Revisá la conexión.');
   const {data:signed}=await db.storage.from(BUCKET).createSignedUrl(newPath,3600);
   if(signed?.signedUrl)signedUrls.set(newPath,signed.signedUrl);
   if(oldPath&&oldPath!==newPath)db.storage.from(BUCKET).remove([oldPath]).catch(()=>{});
   return newPath;
  }
  async function hydrateUrls(rows){
   if(!db.storage)return;
   const missing=[...new Set(rows.map(r=>r.tecnica?.foto_path).filter(p=>p&&!signedUrls.has(p)))];
   if(!missing.length)return;
   try{
    const {data,error}=await db.storage.from(BUCKET).createSignedUrls(missing,3600);
    if(error||!Array.isArray(data))return;
    for(const item of data){if(item.path&&item.signedUrl)signedUrls.set(item.path,item.signedUrl)}
    for(const img of grid.querySelectorAll('img[data-path]')){
     const url=signedUrls.get(img.dataset.path);
     if(url&&img.src!==url)img.src=url;
    }
   }catch{}
  }
  function paintEditorPhoto(){
   const active=$('foto-activa'),removeBtn=$('foto-quitar'),info=$('foto-estado');
   if(!editorPhotoPath){
    active.checked=false;active.disabled=true;removeBtn.hidden=true;
    info.textContent='Sin imagen (no se mostrará ningún recuadro en la ficha).';
   }else{
    active.disabled=false;removeBtn.hidden=false;
    info.textContent=active.checked?'Imagen cargada y visible en la ficha.':'Imagen guardada pero desactivada (oculta en la ficha).';
   }
  }
  function meta(){
   const t={esBase:$('esBase').checked};
   for(const k of keys)t[k]=$(k).type==='number'?Number($(k).value)||0:$(k).value;
   const porGramo=Boolean($('por_gramo').checked);
   const pesoVal=Number($('peso_total_g').value);
   t.por_gramo=porGramo;
   if(Number.isFinite(pesoVal)&&pesoVal>0)t.peso_total_g=Math.round(pesoVal*100)/100;
   if(editorPhotoPath){t.foto_path=editorPhotoPath;t.foto_activa=Boolean($('foto-activa').checked)}
   else{t.foto_activa=false}
   return t;
  }
  function setMoreOptions(open,hasData=false){
   const box=$('mas-opciones-receta'),btn=$('toggle-mas-opciones');
   if(!box||!btn)return;
   box.hidden=!open;
   btn.setAttribute('aria-expanded',String(open));
   btn.replaceChildren();
   btn.append(document.createTextNode(open?'▾ Ocultar más opciones ':'▸ Más opciones '));
   const sub=document.createElement('small');
   sub.textContent=open
    ?'(molde, tiempos, mano de obra, margen, merma, alérgenos)'
    :(hasData?'· con datos cargados':'(molde, tiempos, mano de obra, margen, merma, alérgenos)');
   btn.append(sub);
  }
  const hasAdvancedData=r=>{
   if(!r)return false;
   const t=r.tecnica||{};
   return Number(t.molde)>0||Number(t.labor)>0||Number(t.hora)>0||Number(t.indirectos)>0||Number(t.envase)>0||Number(t.horno)>0
    ||(t.margen!=null&&Number(t.margen)!==30)||(t.forma&&t.forma!=='Redondo')||Boolean(String(t.alergenos||'').trim())
    ||Number(r.minutos)>0||Number(r.merma)>0;
  };
  let moreHasData=false;
  if($('toggle-mas-opciones')){
   $('toggle-mas-opciones').onclick=()=>{
    const box=$('mas-opciones-receta');
    if(box)setMoreOptions(box.hidden,moreHasData);
   };
  }
  function openEditor(r){
   $('error-editor').textContent='';
   const t=r?.tecnica||{};
   for(const k of keys){
    if(k==='molde')$(k).value=Number(t[k])>0?t[k]:'';
    else $(k).value=t[k]??$(k).defaultValue??'';
   }
   $('forma').value=t.forma||'Redondo';
   $('esBase').checked=!!t.esBase;
   moreHasData=hasAdvancedData(r);
   setMoreOptions(false,moreHasData);
   const porGramo=Boolean(t.por_gramo&&Number(t.peso_total_g)>0);
   $('por_gramo').checked=porGramo;
   $('peso_total_g').value=Number(t.peso_total_g)>0?t.peso_total_g:'';
   $('bloque-peso').hidden=!porGramo;
   $('peso_total_g').required=porGramo;
   editorPhotoPath=typeof t.foto_path==='string'?t.foto_path:'';
   $('foto-activa').checked=Boolean(editorPhotoPath&&t.foto_activa);
   $('foto-archivo').value='';
   paintEditorPhoto();
   $('cancelar-ficha').hidden=false;
   if(!r){$('modo').textContent='Nueva receta / ficha técnica';$('nota').textContent='Podés combinar ingredientes y subrecetas existentes sin duplicar costos.'}
   if(!editor.open)editor.showModal();editor.scrollTop=0;
  }
  $('foto-activa').onchange=paintEditorPhoto;
  $('foto-subir').onclick=()=>$('foto-archivo').click();
  $('foto-archivo').onchange=async()=>{
   const file=$('foto-archivo').files?.[0];
   if(!file)return;
   $('foto-subir').disabled=true;$('foto-estado').textContent='Subiendo imagen…';
   try{
    editorPhotoPath=await uploadToBucket(file,editorPhotoPath);
    $('foto-activa').checked=true;
    paintEditorPhoto();
   }catch(err){$('foto-estado').textContent=err.message}
   finally{$('foto-subir').disabled=false;$('foto-archivo').value=''}
  };
  $('foto-quitar').onclick=()=>{
   if(!editorPhotoPath)return;
   const old=editorPhotoPath;
   editorPhotoPath='';$('foto-activa').checked=false;
   signedUrls.delete(old);
   db.storage?.from(BUCKET).remove([old]).catch(()=>{});
   paintEditorPhoto();
  };

  async function saveQuickPhoto(r,patch){
   const next={...(r.tecnica||{}),...patch};
   if(!next.foto_path)delete next.foto_path;
   const {error}=await db.from('recetas').update({tecnica:next}).eq('id',r.id).select('id').single();
   if(error)throw Error('No se pudo guardar el cambio de imagen. Revisá la conexión.');
   r.tecnica=next;
  }
  async function paintPhotoModal(){
   const r=photoTarget;if(!r)return;
   const t=r.tecnica||{},path=typeof t.foto_path==='string'?t.foto_path:'',active=Boolean(path&&t.foto_activa);
   $('modal-foto-titulo').textContent='Imagen · '+r.nombre;
   $('modal-foto-msg').textContent='';
   const prev=$('modal-foto-preview');
   $('modal-foto-toggle').hidden=!path;
   $('modal-foto-borrar').hidden=!path;
   $('modal-foto-toggle').textContent=active?'Desactivar imagen (que no aparezca nada)':'Mostrar imagen en la ficha';
   $('modal-foto-subir').textContent=path?'Cambiar imagen':'Agregar imagen';
   if(path&&!signedUrls.has(path)&&db.storage){
    const {data}=await db.storage.from(BUCKET).createSignedUrl(path,3600).catch(()=>({}));
    if(data?.signedUrl)signedUrls.set(path,data.signedUrl);
   }
   const url=path?signedUrls.get(path):'';
   if(url){
    prev.hidden=false;prev.src=url;prev.alt=r.nombre;
    $('modal-foto-estado').textContent=active?'Imagen visible en la ficha del recetario.':'Imagen desactivada: no aparece ningún recuadro en la ficha.';
   }else{
    prev.hidden=true;prev.removeAttribute('src');
    $('modal-foto-estado').textContent='Esta receta no tiene imagen. En la ficha no aparece ningún recuadro.';
   }
  }
  function openPhotoModal(r){
   photoTarget=r;$('modal-foto-archivo').value='';
   paintPhotoModal();
   if(!photoModal.open)photoModal.showModal();
  }
  $('modal-foto-cerrar').onclick=()=>photoModal.close();
  $('modal-foto-subir').onclick=()=>$('modal-foto-archivo').click();
  $('modal-foto-archivo').onchange=async()=>{
   const file=$('modal-foto-archivo').files?.[0];
   if(!file||!photoTarget||photoBusy)return;
   photoBusy=true;$('modal-foto-msg').textContent='Subiendo imagen…';
   try{
    const newPath=await uploadToBucket(file,photoTarget.tecnica?.foto_path);
    await saveQuickPhoto(photoTarget,{foto_path:newPath,foto_activa:true});
    await paintPhotoModal();filter();
    $('modal-foto-msg').textContent='Imagen guardada y activada.';
   }catch(err){$('modal-foto-msg').textContent=err.message}
   finally{photoBusy=false;$('modal-foto-archivo').value=''}
  };
  $('modal-foto-toggle').onclick=async()=>{
   if(!photoTarget||photoBusy||!photoTarget.tecnica?.foto_path)return;
   photoBusy=true;const next=!photoTarget.tecnica.foto_activa;
   try{
    await saveQuickPhoto(photoTarget,{foto_activa:next});
    await paintPhotoModal();filter();
    $('modal-foto-msg').textContent=next?'Imagen activada en la ficha.':'Imagen desactivada: no se muestra nada en la ficha.';
   }catch(err){$('modal-foto-msg').textContent=err.message}
   finally{photoBusy=false}
  };
  $('modal-foto-borrar').onclick=async()=>{
   if(!photoTarget||photoBusy||!photoTarget.tecnica?.foto_path)return;
   if(!confirm('¿Eliminar la imagen de «'+photoTarget.nombre+'»?'))return;
   photoBusy=true;const old=photoTarget.tecnica.foto_path;
   try{
    await saveQuickPhoto(photoTarget,{foto_path:null,foto_activa:false});
    signedUrls.delete(old);
    db.storage?.from(BUCKET).remove([old]).catch(()=>{});
    await paintPhotoModal();filter();
    $('modal-foto-msg').textContent='Imagen eliminada.';
   }catch(err){$('modal-foto-msg').textContent=err.message}
   finally{photoBusy=false}
  };

  $('cerrar-editor').onclick=()=> $('cancelar-ficha').click();
  editor.oncancel=e=>{e.preventDefault();$('cancelar-ficha').click()};
  detail.onclose=()=>clearInterval(timer);
  function route(){
   const k=location.hash.slice(1);
   const other=['ingrediente','material'].includes(k);
   $('ingrediente').hidden=k!=='ingrediente';$('material').hidden=k!=='material';
   $('fichas').hidden=$('trash-box').hidden=other;
   const activeTab=other?k:'fichas';
   for(const a of document.querySelectorAll('#cat-tabs a[data-cat-tab]')){
    if(a.dataset.catTab===activeTab)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
   }
  }
  route();window.addEventListener('hashchange',route);
  for(const b of $('tipos').children)b.onclick=()=>{
   type=b.dataset.tipo;
   for(const el of $('tipos').children)el.setAttribute('aria-pressed',String(el===b));
   $('estado-ficha').value='todas';$('motivo-ficha').disabled=false;$('motivo-ficha').value='';filter();
  };
  $('pendientes').onclick=()=>{$('tipos').firstElementChild.click();$('estado-ficha').value='pendientes';$('revision').open=true;filter()};
  $('abrir-papelera').onclick=()=>{$('trash-box').open=true;$('trash-box').scrollIntoView()};
  async function load(rows,ingredients){
   const rev=++version,lines=new Map();
   costs=new Map();
   $('cantidad-fichas').textContent=rows.length+' fichas técnicas · Combiná subrecetas, escalá moldes y cociná en Modo Manos Libres.';
   $('pendientes').textContent='Por revisar ('+rows.filter(r=>r.archivado).length+')';
   try{
    for(let i=0;;i+=500){
     const {data,error}=await db.from('receta_ingredientes').select('receta_id,ingrediente_id,cantidad_base').eq('activo',true).order('id').range(i,i+499);
     if(error)throw error;
     if(rev!==version)return;
     for(const d of data){if(!lines.has(d.receta_id))lines.set(d.receta_id,[]);lines.get(d.receta_id).push(d)}
     if(data.length<500)break;
    }
    costs=amounts(rows,lines,ingredients);filter();
   }catch{if(rev===version)status('No se pudieron calcular los costos. Recargá la página.')}
  }
  function action(r,key){
   $('ficha').value=r.id;$('ficha').onchange();
   if(r.archivado&&key==='revisar')$('revision').open=true;
   $(key).click();
  }
  function draw(rows){
   grid.replaceChildren();
   const withPhotos=[];
   for(const r of rows){
    const t=r.tecnica||{},base=costs.get(r.id),v=price(base?.raw,t);
    if(type==='fav'&&!r.favorita||type==='main'&&(t.esBase||r.archivado)||type==='sub'&&!t.esBase)continue;
    const card=add(grid,'article','','ficha-card'+(t.esBase?' es-sub':'')),open=()=>r.archivado?action(r,'revisar'):show(r,base);
    if(hasPhoto(t)){
     withPhotos.push(r);
     const cover=button(card,'',open);cover.className='portada';cover.setAttribute('aria-label','Ver '+r.nombre);
     const img=add(cover,'img');img.alt=r.nombre;img.loading='lazy';img.dataset.path=t.foto_path;
     img.onerror=()=>cover.remove();
     const cached=signedUrls.get(t.foto_path);
     if(cached)img.src=cached;
    }
    const body=add(card,'div','','cuerpo'),top=add(body,'div','','entre'),left=add(top,'div');
    const pesoTag=t.por_gramo&&Number(t.peso_total_g)>0?' · '+Number(t.peso_total_g).toLocaleString('es-AR',{maximumFractionDigits:2})+' g (por g)':'';
    add(left,'small',(r.categoria||'Sin categoría')+' · '+(r.archivado?'Por revisar':t.esBase?'Subreceta':r.porciones_lote?r.porciones_lote+' porciones':'1 lote')+pesoTag);
    button(left,r.nombre,open).className='nombre-ficha';
    const fav=button(top,'Marcar favorita',async()=>{
     fav.disabled=true;
     try{
      const {error}=await db.from('recetas').update({favorita:!r.favorita}).eq('id',r.id).select('id').single();
      if(error)throw error;r.favorita=!r.favorita;fav.setAttribute('aria-pressed',String(r.favorita));
      if(type==='fav')filter();
     }catch{status('No se pudo guardar la favorita. Revisá Fichas-Studio.sql y la conexión.')}
     finally{fav.disabled=false}
    },'heart');fav.setAttribute('aria-pressed',String(!!r.favorita));
    if(r.subrecetas?.length)add(body,'small','Combina '+r.subrecetas.length+' subreceta(s) + '+(base?base.components.length-r.subrecetas.length:'—')+' insumos');
    if(!r.archivado&&base?.missingPrices?.length){
     const warn=add(body,'div','⚠️ Falta precio en '+base.missingPrices.length+' ingrediente'+(base.missingPrices.length===1?'':'s'),'aviso-precio-card');
     warn.title='Sin precio: '+base.missingPrices.join(', ');
    }
    const prices=add(body,'div','','entre precios'),a=add(prices,'div'),b=add(prices,'div');
    const cpg=costPerGram(base?.raw,t);
    add(a,'small','Costo total');add(a,'strong',fmt(v.total));
    if(cpg!=null){
     add(a,'small',fmtGram(cpg)+' / g (lote '+Number(t.peso_total_g).toLocaleString('es-AR',{maximumFractionDigits:2})+' g)');
    }else{
     add(a,'small',(v.total!=null&&r.porciones_lote?fmt(Math.round(v.total/r.porciones_lote)):'—')+' / porc.');
    }
    add(b,'small','Sugerido ('+(t.margen??30)+'%)');add(b,'strong',fmt(v.suggested));
    const foot=add(body,'div','','entre pie-ficha');
    button(foot,r.archivado?'Completar ficha':'Ver ficha y escalar',open);
    const ops=add(foot,'div');
    if(!r.archivado){
     const cook=button(ops,'Modo Cocina Manos Libres',()=>location.assign('modo-cocina.html?id='+encodeURIComponent(r.id)));
     cook.textContent='🍳';cook.title='Abrir en Modo Cocina Manos Libres';
     const cam=button(ops,hasPhoto(t)?'Cambiar o desactivar imagen':'Agregar imagen',()=>openPhotoModal(r),'camera');
     if(hasPhoto(t))cam.setAttribute('aria-pressed','true');
     button(ops,'Duplicar',()=>action(r,'duplicar'),'copy');
     button(ops,'Editar',()=>action(r,'editar'),'edit');
    }
    button(ops,'Eliminar',()=>action(r,'borrar'),'trash');
   }
   if(withPhotos.length)hydrateUrls(withPhotos);
   if(!grid.children.length){
    const empty=add(grid,'div','','vacio');add(empty,'h2','No hay recetas en esta vista');add(empty,'p','Cambiá el filtro o creá una ficha técnica nueva con tus costos reales.');button(empty,'Crear receta',()=>$('nueva').click());
   }
  }
  function show(r,base){
   const t=r.tecnica||{};
   detail.replaceChildren();clearInterval(timer);
   const title=add(detail,'div','','entre');add(title,'h2',r.nombre).id='titulo-ficha';
   button(title,'×',()=>detail.close()).setAttribute('aria-label','Cerrar');
   const pesoInfo=t.por_gramo&&Number(t.peso_total_g)>0?'Cotiza por gramo ('+Number(t.peso_total_g).toLocaleString('es-AR',{maximumFractionDigits:2})+' g)':'';
   add(detail,'p',[r.categoria,t.molde?'Molde '+t.forma+' '+t.molde+' cm':'',r.porciones_lote?r.porciones_lote+' porciones':'1 lote',pesoInfo].filter(Boolean).join(' · '));
   const tools=add(detail,'div','','escalador');add(tools,'span','Escalar por:');
   let mold=!r.porciones_lote&&!!t.molde,kitchen=false;
   const portions=button(tools,'Porciones',()=>switchMode(false)),diam=button(tools,'Molde (cm)',()=>switchMode(true));
   const amount=add(tools,'input');amount.type='number';amount.setAttribute('aria-label','Medida deseada');amount.oninput=paint;
   portions.disabled=!r.porciones_lote;diam.disabled=!t.molde;
   const hands=button(tools,'Modo Cocina Manos Libres',()=>{
    location.assign('modo-cocina.html?id='+encodeURIComponent(r.id));
   });
   detail.classList.remove('cocina');
   const clock=add(detail,'div','','reloj');clock.hidden=true;
   add(clock,'span','Temporizador de horno / preparación');
   let seconds=60*(t.horno||30),deadline=0;
   const display=add(clock,'strong');
   const tick=()=>{if(deadline)seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));display.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');if(!seconds){clearInterval(timer);deadline=0;run.textContent='Finalizado'}};
   const run=button(clock,'Iniciar',()=>{if(!seconds)return;if(deadline){tick();clearInterval(timer);deadline=0;run.textContent='Continuar'}else{deadline=Date.now()+seconds*1000;run.textContent='Pausar';timer=setInterval(tick,500)}});
   button(clock,'Reiniciar',()=>{clearInterval(timer);deadline=0;seconds=60*(t.horno||30);run.textContent='Iniciar';tick()});tick();
   const panel=add(detail,'div'),checked=new Set();
   function switchMode(flag){
    mold=flag;amount.min=mold?8:1;amount.step=mold?0.1:1;
    amount.value=mold?t.molde:r.porciones_lote||1;amount.disabled=!t.molde&&!r.porciones_lote;
    portions.setAttribute('aria-pressed',String(!mold));diam.setAttribute('aria-pressed',String(mold));paint();
   }
   function paint(){
    panel.replaceChildren();
    if(!base){add(panel,'p','Costo no disponible. Revisá los ingredientes y las subrecetas.');return}
    if(base.missingPrices?.length){
     const box=add(panel,'div','','aviso-precio');
     add(box,'strong','⚠️ Falta agregar precio a '+base.missingPrices.length+' ingrediente'+(base.missingPrices.length===1?'':'s')+': ');
     add(box,'span',base.missingPrices.join(', ')+'. El costo mostrado es parcial hasta completarlos. ');
     const go=button(box,'Cargar precios en Ingredientes →',()=>{detail.close();location.hash='#ingrediente';document.getElementById('ingrediente')?.scrollIntoView({behavior:'smooth'})});
     go.className='ir-precios';
    }
    if(!amount.value||!amount.validity.valid){add(panel,'p','Revisá la medida.');return}
    const factor=scale(mold?t.molde:r.porciones_lote,+amount.value,mold),v=price(base.raw,t,factor);
    const count=r.porciones_lote?Math.max(1,Math.round(r.porciones_lote*factor)):0;
    if(!t.molde||!r.porciones_lote)add(panel,'small','Completá el molde y las porciones en Editar para habilitar ambas escalas.');
    if(factor===.25)add(panel,'small',' Escala mínima: ¼ de lote.');
    if(!kitchen){
     const stats=add(panel,'div','','metricas-ficha');
     const cpg=costPerGram(base.raw,t);
     const cards=[
      ['Costo escalado',fmt(v.total)],
      count||cpg==null?['Por porción ('+(count||'—')+' porc.)',count?fmt(Math.round(v.total/count)):'—']:['Costo por gramo ('+Number(t.peso_total_g).toLocaleString('es-AR',{maximumFractionDigits:2})+' g)',fmtGram(cpg)+' / g'],
      ['Precio sugerido ('+(t.margen??30)+'%)',fmt(v.suggested)],
      ['Tiempo total',((r.minutos||0)+(t.horno||0))+' min']
     ];
     if(count&&cpg!=null)cards.push(['Costo por gramo ('+Number(t.peso_total_g).toLocaleString('es-AR',{maximumFractionDigits:2})+' g)',fmtGram(cpg)+' / g']);
     for(const [label,value] of cards){
      const box=add(stats,'div');add(box,'small',label);add(box,'strong',value);
     }
    }
    add(panel,'h3',kitchen?'Mise en place (tocá para tildar)':'Ingredientes y subrecetas (escalados ×'+factor.toFixed(2)+')');
    base.components.forEach((c,i)=>{
     const line=add(panel,'label','','linea-ficha');
     if(kitchen){const mark=add(line,'input');mark.type='checkbox';mark.checked=checked.has(i);mark.onchange=()=>mark.checked?checked.add(i):checked.delete(i)}
     add(line,'span',c.name);add(line,'b',(c.qty*factor).toLocaleString('es-AR',{maximumFractionDigits:6})+' '+c.unit);
     if(!kitchen)add(line,'span',c.missingPrice?'⚠️ Falta precio':fmt(Math.round(c.cost*factor)),c.missingPrice?'falta-precio-tag':'');
    });
    if(!kitchen){
     add(panel,'h3','Composición del costo (tanda base)');
     for(const [key,n] of [['Insumos directos',base.direct],['Subrecetas consolidadas',base.subs],['Merma ('+r.merma+'%)',base.waste],['Mano de obra ('+(t.labor||0)+' min)',v.labor],['Gastos indirectos (horno/frío)',100*(t.indirectos||0)],['Packaging',100*(t.envase||0)]]){
      add(add(panel,'div',key,'entre'),'span',fmt(n));
     }
     add(panel,'small','El presupuesto calcula mano de obra, materiales y multiplicador por separado.');
     if(Array.isArray(t.historial)&&t.historial.length){add(panel,'h3','Historial de versiones');for(const h of t.historial.filter(Boolean))add(panel,'div','v'+h.version+' · '+h.fecha+' — '+h.nota)}
    }
    if(t.alergenos){add(panel,'h3','Alérgenos declarados');add(panel,'p',t.alergenos)}
    add(panel,'h3',kitchen?'Procedimiento paso a paso':'Procedimiento');
    add(panel,'p',r.procedimiento||'Sin procedimiento cargado.','pasos');
   }
   switchMode(mold);
   button(detail,'Editar ficha',()=>{detail.close();action(r,'editar')});detail.showModal();detail.scrollTop=0;
  }
  return {load,draw,meta,openEditor,close:()=>editor.close(),categories,price,fmt,fmtGram,costPerGram};
 }
 return {start,price,scale,amounts,hasPhoto,costPerGram,fmtGram};
})();
if(typeof module!=='undefined')module.exports=RecetarioStudio;
