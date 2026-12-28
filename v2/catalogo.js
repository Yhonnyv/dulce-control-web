document.addEventListener('dulce:sesion',async({detail:db})=>{
 const [{qrComoSvg,dibujarQrCanvas},{CATEGORIAS_CATALOGO,limpiarSlug,validarSlug,limpiarWhatsapp,urlVidrieraPublica,urlFotoPublica,pesosCatalogo,parametrosPlantilla}]=await Promise.all([
  import('./qr.js'),import('./escaparate.js')
 ]);

 const BUCKET='catalogo-fotos';
 const $=id=>document.getElementById(id);
 const msg=$('mensaje');
 const projectUrl=window.DULCE_CONFIG?.projectUrl||'';
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));
 let config=null,productos=[],plantillas=[],catFiltro='Todas',editId=null,editFotoPath='',sugeridoActual=null,calcRev=0,busy=false,uidCache=null;

 $('cat-sugeridas').replaceChildren(...CATEGORIAS_CATALOGO.map(c=>new Option(c,c)));

 async function currentUid(){
  if(uidCache)return uidCache;
  const {data,error}=await db.auth.getUser();
  if(error||!data?.user?.id)throw Error('Volvé a iniciar sesión.');
  uidCache=data.user.id;return uidCache;
 }

 async function comprimirFoto(file){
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

 function pintarQr(){
  const slug=limpiarSlug($('cfg-slug').value);
  const ok=validarSlug(slug);
  const url=ok?urlVidrieraPublica(slug):'';
  $('enlace-publico').value=url;
  $('descargar-qr').disabled=!ok;
  $('ver-publico').hidden=!(ok&&config?.activo);
  if(ok)$('ver-publico').href=url;
  if(!ok){
   $('qr-preview').textContent='Elegí una dirección de al menos 3 letras o números.';
   $('qr-estado').textContent='Completá tu dirección personalizada para generar el QR.';
   return;
  }
  try{
   $('qr-preview').innerHTML=qrComoSvg(url);
   $('qr-estado').textContent=config?.activo
    ?'Vidriera pública activa. Imprimí este QR en cajas, tarjetas o stickers.'
    :'QR listo. Activá «Publicar vidriera» y guardá para que tus clientes puedan abrirlo.';
  }catch{
   $('qr-preview').textContent='Enlace demasiado largo para QR.';
  }
 }

 function pintarFotoEditor(){
  const active=$('p-foto-activa'),removeBtn=$('p-foto-quitar'),prev=$('p-foto-preview'),info=$('p-foto-estado');
  if(!editFotoPath){
   active.checked=false;active.disabled=true;removeBtn.hidden=true;prev.hidden=true;prev.removeAttribute('src');
   info.textContent='Sin imagen (no se mostrará ningún recuadro en el catálogo).';
   return;
  }
  active.disabled=false;removeBtn.hidden=false;
  const url=urlFotoPublica(projectUrl,editFotoPath);
  if(url){prev.hidden=false;prev.src=url;prev.alt='Vista previa'}
  info.textContent=active.checked?'Imagen visible en el catálogo público.':'Imagen desactivada (no aparece ningún recuadro).';
 }

 async function actualizarInfoPlantilla(autocompletar=false){
  const rev=++calcRev;
  const plId=$('p-plantilla').value;
  sugeridoActual=null;
  $('p-usar-sugerido').hidden=true;
  if(!plId){$('p-plantilla-info').hidden=true;return}
  const pl=plantillas.find(x=>x.id===plId);
  if(!pl){$('p-plantilla-info').hidden=true;return}
  const comp=pl.composicion||{};
  if(autocompletar){
   if(!$('p-nombre').value.trim())$('p-nombre').value=pl.nombre;
   if(!$('p-porciones').value.trim()){
    const rinde=[comp.porciones?comp.porciones+' porciones':'',comp.tamano||''].filter(Boolean).join(' · ');
    if(rinde)$('p-porciones').value=rinde;
   }
   if(comp.decoracion&&!$('p-desc').value.trim())$('p-desc').value=comp.decoracion;
  }
  const params=parametrosPlantilla(comp);
  $('p-plantilla-info').hidden=false;
  if(!params){
   $('p-plantilla-costo').textContent='Plantilla vinculada: '+pl.nombre;
   return;
  }
  $('p-plantilla-costo').textContent='Calculando precio actual de «'+pl.nombre+'»…';
  const {data,error}=await safe(db.rpc('calcular_cotizacion',params));
  if(rev!==calcRev)return;
  if(error||data?.total==null){
   $('p-plantilla-costo').textContent='Plantilla vinculada: '+pl.nombre+' (no se pudo calcular el precio actual; revisá sus recetas o materiales).';
   return;
  }
  const costoBase=(Number(data.recetas)||0)+(Number(data.materiales)||0)+(Number(data.trabajo)||0);
  sugeridoActual=Math.round(Number(data.total));
  $('p-plantilla-costo').textContent='Costo base: '+pesosCatalogo(costoBase)+' · Precio plantilla: '+pesosCatalogo(data.total);
  $('p-usar-sugerido').hidden=false;
  if(autocompletar&&Number($('p-precio').value)===0)$('p-precio').value=sugeridoActual;
 }

 function renderProductos(){
  const cats=['Todas',...new Set(productos.map(p=>p.categoria).filter(Boolean))];
  $('cats').replaceChildren(...cats.map(c=>{
   const b=document.createElement('button');
   b.type='button';b.textContent=c;b.setAttribute('aria-pressed',String(c===catFiltro));
   b.onclick=()=>{catFiltro=c;renderProductos()};
   return b;
  }));
  const visibles=productos.filter(p=>catFiltro==='Todas'||p.categoria===catFiltro);
  const grid=$('grid');
  grid.replaceChildren();
  $('vacio').hidden=visibles.length>0;
  const mapaPlantillas=new Map(plantillas.map(pl=>[pl.id,pl.nombre]));
  for(const p of visibles){
   const card=document.createElement('article');
   card.className='cat-card'+(p.visible?'':' oculto');
   if(p.foto_activa&&p.foto_path){
    const img=document.createElement('img');
    img.className='cat-card-foto';img.loading='lazy';img.alt=p.nombre;
    img.src=urlFotoPublica(projectUrl,p.foto_path);
    img.onerror=()=>img.remove();
    card.append(img);
   }
   const body=document.createElement('div');body.className='cat-card-body';
   const top=document.createElement('div');top.className='cat-card-top';
   const h3=document.createElement('h3');h3.textContent=p.nombre;
   const badge=document.createElement('span');
   badge.className='cat-pill'+(p.visible?'':' off');
   badge.textContent=!p.visible?'Oculto':p.destacado?'★ Destacado':'Visible';
   top.append(h3,badge);

   const meta=document.createElement('div');meta.className='cat-card-meta';
   meta.textContent=[p.categoria,p.porciones,p.anticipacion_horas+' h anticipación'].filter(Boolean).join(' · ');
   body.append(top,meta);
   if(p.plantilla_id&&mapaPlantillas.has(p.plantilla_id)){
    const rec=document.createElement('div');rec.className='cat-card-receta';
    const txt=document.createElement('span');txt.textContent='Plantilla: '+mapaPlantillas.get(p.plantilla_id);
    const go=document.createElement('a');go.href='nuevo-presupuesto.html?plantilla='+encodeURIComponent(p.plantilla_id);
    go.textContent='Presupuestar →';
    rec.append(txt,go);
    body.append(rec);
   }
   if(p.descripcion){
    const d=document.createElement('p');d.className='cat-card-desc';d.textContent=p.descripcion;
    body.append(d);
   }

   const foot=document.createElement('div');foot.className='cat-card-foot';
   const price=document.createElement('span');price.className='cat-card-precio';
   price.textContent=($('cfg-precios').checked&&p.mostrar_precio)?pesosCatalogo(p.precio):'Precio oculto';

   const ops=document.createElement('div');ops.className='cat-card-ops';
   const btnVis=document.createElement('button');btnVis.type='button';
   btnVis.textContent=p.visible?'Ocultar':'Mostrar';
   btnVis.onclick=()=>toggleVisible(p);
   const btnEdit=document.createElement('button');btnEdit.type='button';btnEdit.textContent='Editar';
   btnEdit.onclick=()=>abrirEditor(p);
   const btnDel=document.createElement('button');btnDel.type='button';btnDel.className='borrar';btnDel.textContent='Eliminar';
   btnDel.onclick=()=>eliminarProducto(p);
   ops.append(btnVis,btnEdit,btnDel);
   foot.append(price,ops);
   body.append(foot);
   card.append(body);
   grid.append(card);
  }
 }

 function abrirEditor(p=null){
  editId=p?.id||null;
  editFotoPath=p?.foto_path||'';
  $('modal-prod-titulo').textContent=p?'Editar '+p.nombre:'Nuevo producto del catálogo';
  $('p-plantilla').replaceChildren(
   new Option(plantillas.length?'Sin plantilla vinculada':'Sin plantillas guardadas aún',''),
   ...plantillas.map(pl=>new Option(pl.nombre,pl.id))
  );
  $('p-plantilla').value=p?.plantilla_id&&plantillas.some(pl=>pl.id===p.plantilla_id)?p.plantilla_id:'';
  $('p-nombre').value=p?.nombre||'';
  $('p-categoria').value=p?.categoria||'Tortas Clásicas';
  $('p-precio').value=p?.precio??0;
  $('p-porciones').value=p?.porciones||'';
  $('p-horas').value=p?.anticipacion_horas??48;
  $('p-desc').value=p?.descripcion||'';
  $('p-visible').checked=p?Boolean(p.visible):true;
  $('p-mostrar-precio').checked=p?Boolean(p.mostrar_precio):true;
  $('p-destacado').checked=Boolean(p?.destacado);
  $('p-foto-activa').checked=Boolean(p?.foto_path&&p?.foto_activa);
  $('p-foto-archivo').value='';
  $('error-prod').textContent='';
  pintarFotoEditor();
  actualizarInfoPlantilla(false);
  $('modal-prod').showModal();
 }

 async function cargar(){
  busy=true;msg.textContent='Cargando catálogo digital…';
  try{
   const [cfgRes,prodRes,plRes,planRes]=await Promise.all([
    db.from('catalogo_config_dc').select('*').maybeSingle(),
    db.from('catalogo_productos_dc').select('*').order('destacado',{ascending:false}).order('orden',{ascending:true}).order('creado',{ascending:false}),
    safe(db.from('plantillas').select('id,nombre,composicion').order('nombre')),
    safe(db.rpc('dc_mi_plan'))
   ]);
   const err=cfgRes.error||prodRes.error;
   if(err)throw err;
   config=cfgRes.data;
   productos=prodRes.data||[];
   plantillas=plRes?.data||[];
   const sugerido=planRes?.data?.nombre||'Mi taller';
   $('cfg-nombre').value=config?.nombre_negocio||sugerido;
   $('cfg-slug').value=config?.slug||limpiarSlug(sugerido)||'mi-pasteleria';
   $('cfg-wa').value=config?.whatsapp||'';
   $('cfg-ig').value=config?.instagram||'';
   $('cfg-bienvenida').value=config?.bienvenida||'';
   $('cfg-activo').checked=Boolean(config?.activo);
   $('cfg-precios').checked=config?Boolean(config.mostrar_precios):true;
   $('panel').hidden=false;
   pintarQr();
   renderProductos();
   msg.textContent='';
  }catch{
   $('panel').hidden=true;
   msg.textContent='No se pudo cargar el catálogo digital. Revisá la conexión e intentá recargar.';
  }finally{busy=false}
 }

 async function toggleVisible(p){
  if(busy)return;
  busy=true;
  try{
   const {error}=await db.from('catalogo_productos_dc').update({visible:!p.visible}).eq('id',p.id).select('id').single();
   if(error)throw error;
   p.visible=!p.visible;renderProductos();
   msg.textContent=p.visible?'«'+p.nombre+'» ahora es visible en el catálogo.':'«'+p.nombre+'» ocultado del catálogo.';
  }catch{msg.textContent='No se pudo actualizar la visibilidad.'}
  finally{busy=false}
 }

 async function eliminarProducto(p){
  if(busy||!confirm('¿Eliminar «'+p.nombre+'» del catálogo digital? Tus plantillas y presupuestos no se modifican.'))return;
  busy=true;
  try{
   const {error}=await db.from('catalogo_productos_dc').delete().eq('id',p.id);
   if(error)throw error;
   if(p.foto_path)safe(db.storage?.from(BUCKET).remove([p.foto_path]));
   productos=productos.filter(x=>x.id!==p.id);
   renderProductos();
   msg.textContent='Producto eliminado del catálogo.';
  }catch{msg.textContent='No se pudo eliminar el producto.'}
  finally{busy=false}
 }

 $('cfg-slug').oninput=pintarQr;
 $('cfg-precios').onchange=renderProductos;
 $('nuevo-producto').onclick=$('nuevo-vacio').onclick=()=>abrirEditor();
 $('cancelar-prod').onclick=()=>$('modal-prod').close();
 $('p-plantilla').onchange=()=>actualizarInfoPlantilla(true);
 $('p-usar-sugerido').onclick=()=>{if(sugeridoActual!=null)$('p-precio').value=sugeridoActual};
 $('p-foto-activa').onchange=pintarFotoEditor;
 $('p-foto-subir').onclick=()=>$('p-foto-archivo').click();

 $('p-foto-archivo').onchange=async()=>{
  const file=$('p-foto-archivo').files?.[0];
  if(!file)return;
  $('p-foto-subir').disabled=true;$('p-foto-estado').textContent='Subiendo imagen…';
  try{
   const blob=await comprimirFoto(file);
   const uid=await currentUid();
   const newPath=uid+'/'+crypto.randomUUID()+'.jpg';
   const {error}=await db.storage.from(BUCKET).upload(newPath,blob,{contentType:'image/jpeg',upsert:false});
   if(error)throw Error('No se pudo subir la imagen.');
   const old=editFotoPath;
   editFotoPath=newPath;
   $('p-foto-activa').checked=true;
   if(old&&old!==newPath)safe(db.storage.from(BUCKET).remove([old]));
   pintarFotoEditor();
  }catch(err){$('p-foto-estado').textContent=err.message}
  finally{$('p-foto-subir').disabled=false;$('p-foto-archivo').value=''}
 };

 $('p-foto-quitar').onclick=()=>{
  if(!editFotoPath)return;
  const old=editFotoPath;
  editFotoPath='';$('p-foto-activa').checked=false;
  safe(db.storage?.from(BUCKET).remove([old]));
  pintarFotoEditor();
 };

 $('form-config').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const slug=limpiarSlug($('cfg-slug').value);
  $('cfg-slug').value=slug;
  if(!validarSlug(slug)){msg.textContent='Usá una dirección de 3 a 50 caracteres (solo letras minúsculas, números y guiones).';return}
  busy=true;$('guardar-config').disabled=true;msg.textContent='Guardando configuración…';
  try{
   const payload={
    slug,
    nombre_negocio:$('cfg-nombre').value.trim(),
    bienvenida:$('cfg-bienvenida').value.trim(),
    whatsapp:limpiarWhatsapp($('cfg-wa').value),
    instagram:$('cfg-ig').value.trim(),
    activo:$('cfg-activo').checked,
    mostrar_precios:$('cfg-precios').checked,
    actualizado:new Date().toISOString()
   };
   const res=config
    ?await db.from('catalogo_config_dc').update(payload).eq('cuenta_id',config.cuenta_id).select('*').single()
    :await db.from('catalogo_config_dc').insert(payload).select('*').single();
   if(res.error){
    if(res.error.code==='23505')throw Error('Esa dirección personalizada ya está en uso por otro taller. Probá con otra.');
    throw Error('No se pudo guardar la configuración.');
   }
   config=res.data;
   pintarQr();
   msg.textContent=config.activo?'Configuración guardada. Tu catálogo digital ya está público.':'Configuración guardada (vidriera pausada).';
  }catch(err){msg.textContent=err.message}
  finally{busy=false;$('guardar-config').disabled=false}
 };

 $('form-prod').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const nombre=$('p-nombre').value.trim();
  if(!nombre){$('error-prod').textContent='Ingresá el nombre comercial.';return}
  busy=true;$('guardar-prod').disabled=true;$('error-prod').textContent='Guardando…';
  try{
   const payload={
    plantilla_id:$('p-plantilla').value||null,
    nombre,
    categoria:$('p-categoria').value.trim()||'Tortas Clásicas',
    descripcion:$('p-desc').value.trim(),
    precio:Math.max(0,Number($('p-precio').value)||0),
    porciones:$('p-porciones').value.trim(),
    anticipacion_horas:Math.max(1,Math.round(Number($('p-horas').value)||48)),
    foto_path:editFotoPath||null,
    foto_activa:Boolean(editFotoPath&&$('p-foto-activa').checked),
    visible:$('p-visible').checked,
    mostrar_precio:$('p-mostrar-precio').checked,
    destacado:$('p-destacado').checked
   };
   const res=editId
    ?await db.from('catalogo_productos_dc').update(payload).eq('id',editId).select('*').single()
    :await db.from('catalogo_productos_dc').insert(payload).select('*').single();
   if(res.error)throw Error('No se pudo guardar el producto.');
   if(editId)productos=productos.map(x=>x.id===editId?res.data:x);
   else productos=[res.data,...productos];
   $('modal-prod').close();
   renderProductos();
   msg.textContent='Producto guardado en tu catálogo digital.';
  }catch(err){$('error-prod').textContent=err.message}
  finally{busy=false;$('guardar-prod').disabled=false}
 };

 $('copiar-enlace').onclick=async()=>{
  const url=$('enlace-publico').value;
  if(!url)return;
  try{await navigator.clipboard.writeText(url);msg.textContent='Enlace del catálogo copiado.'}
  catch{$('enlace-publico').select();msg.textContent='Copiá el enlace seleccionado.'}
 };

 $('descargar-qr').onclick=()=>{
  const url=$('enlace-publico').value;
  const slug=limpiarSlug($('cfg-slug').value)||'catalogo';
  if(!url)return;
  const canvas=$('qr-canvas');
  dibujarQrCanvas(canvas,url,{size:640});
  const a=document.createElement('a');
  a.href=canvas.toDataURL('image/png');
  a.download='qr-catalogo-'+slug+'.png';
  a.click();
  msg.textContent='Código QR descargado en PNG.';
 };

 await cargar();
},{once:true});
