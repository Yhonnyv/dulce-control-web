(async()=>{
 const [{urlFotoPublica,pesosCatalogo,limpiarWhatsapp,mensajeConsultaProducto},{mejorarFechas}]=await Promise.all([
  import('./escaparate.js'),import('./fechas.js')
 ]);
 mejorarFechas(document);
 const $=id=>document.getElementById(id);
 const slug=new URLSearchParams(location.search).get('t')?.trim().toLowerCase()||'';

 function mostrarEstado(titulo,texto){
  $('hero').hidden=$('cats').hidden=$('grid').hidden=true;
  $('estado').hidden=false;
  $('estado-titulo').textContent=titulo;
  $('estado-texto').textContent=texto;
 }

 const config=window.DULCE_CONFIG;
 if(!slug){
  mostrarEstado('Catálogo no especificado','Pedí el enlace o escaneá el código QR de la pastelería para ver sus productos.');
  return;
 }
 if(!config?.projectUrl||!config?.publishableKey||!window.supabase){
  mostrarEstado('Catálogo temporalmente no disponible','Volvé a intentarlo en unos minutos.');
  return;
 }

 const db=window.supabase.createClient(config.projectUrl,config.publishableKey,{auth:{persistSession:false}});
 let tienda=null,categoria='Todas',productoActual=null;

 function render(){
  const productos=tienda.productos||[];
  const cats=['Todas',...new Set(productos.map(p=>p.categoria).filter(Boolean))];
  const catsEl=$('cats');
  catsEl.replaceChildren(...cats.map(c=>{
   const b=document.createElement('button');
   b.type='button';b.textContent=c;b.setAttribute('aria-pressed',String(c===categoria));
   b.onclick=()=>{categoria=c;render()};
   return b;
  }));
  catsEl.hidden=cats.length<=2;

  const visibles=productos.filter(p=>categoria==='Todas'||p.categoria===categoria);
  const grid=$('grid');
  grid.replaceChildren();
  if(!visibles.length){
   const p=document.createElement('p');p.textContent='Todavía no hay productos publicados en esta categoría.';
   grid.append(p);return;
  }
  for(const prod of visibles){
   const card=document.createElement('article');
   card.className='vid-card'+(prod.destacado?' destacado':'');
   if(prod.foto_path){
    const img=document.createElement('img');
    img.className='vid-foto';img.loading='lazy';img.alt=prod.nombre;
    img.src=urlFotoPublica(config.projectUrl,prod.foto_path);
    img.onerror=()=>img.remove();
    card.append(img);
   }
   const body=document.createElement('div');body.className='vid-body';
   const top=document.createElement('div');top.className='vid-top';
   const cat=document.createElement('span');cat.className='vid-cat';cat.textContent=prod.categoria||'Pastelería';
   top.append(cat);
   if(prod.destacado){
    const star=document.createElement('span');star.className='vid-star';star.textContent='★ Destacado';
    top.append(star);
   }
   const h2=document.createElement('h2');h2.textContent=prod.nombre;
   const meta=document.createElement('div');meta.className='vid-meta';
   meta.textContent=[prod.porciones,prod.anticipacion_horas?'Pedido con '+prod.anticipacion_horas+' h de anticipación':''].filter(Boolean).join(' · ');
   body.append(top,h2,meta);
   if(prod.descripcion){
    const desc=document.createElement('p');desc.className='vid-desc';desc.textContent=prod.descripcion;
    body.append(desc);
   }
   const foot=document.createElement('div');foot.className='vid-foot';
   const priceEl=document.createElement('span');
   if(prod.precio!=null){priceEl.className='vid-precio';priceEl.textContent=pesosCatalogo(prod.precio)}
   else{priceEl.className='vid-consultar';priceEl.textContent='Consultar precio'}
   const btn=document.createElement('button');
   btn.type='button';btn.className='vid-btn primario';btn.textContent='Consultar / Pedir';
   btn.onclick=()=>abrirConsulta(prod);
   foot.append(priceEl,btn);
   body.append(foot);
   card.append(body);
   grid.append(card);
  }
 }

 function abrirConsulta(prod){
  productoActual=prod;
  $('consulta-titulo').textContent='Consultar por '+prod.nombre;
  $('consulta-msg').textContent='';
  $('form-consulta').reset();
  $('modal-consulta').showModal();
 }

 $('consulta-cerrar').onclick=()=>$('modal-consulta').close();
 $('form-consulta').onsubmit=async e=>{
  e.preventDefault();
  if(!productoActual||!tienda)return;
  const texto=mensajeConsultaProducto({
   negocio:tienda.nombre_negocio,
   producto:productoActual.nombre,
   cliente:$('c-nombre').value.trim(),
   fecha:$('c-fecha').value,
   porciones:$('c-porciones').value.trim(),
   notas:$('c-notas').value.trim()
  });
  const wa=limpiarWhatsapp(tienda.whatsapp);
  navigator.clipboard?.writeText(texto).catch(()=>{});
  if(wa){
   const a=document.createElement('a');
   a.href='https://wa.me/'+wa+'?text='+encodeURIComponent(texto);
   a.target='_blank';a.rel='noopener noreferrer';a.click();
   $('consulta-msg').textContent='Abriendo WhatsApp con tu consulta…';
  }else{
   $('consulta-msg').textContent='Consulta copiada al portapapeles. Pegala en el WhatsApp o Instagram de la pastelería.';
  }
 };

 try{
  const {data,error}=await db.rpc('dc_vidriera_publica',{p_slug:slug});
  if(error)throw error;
  if(!data){
   mostrarEstado('Catálogo no disponible','Este catálogo no existe o está pausado temporalmente.');
   return;
  }
  tienda=data;
  document.title=(tienda.nombre_negocio||'Catálogo digital')+' · Dulce Control';
  $('nombre').textContent=tienda.nombre_negocio||'Catálogo artesanal';
  $('bienvenida').textContent=tienda.bienvenida||'Elegí tus favoritos y consultanos disponibilidad para tu fecha.';
  const redes=$('redes');redes.replaceChildren();
  const wa=limpiarWhatsapp(tienda.whatsapp);
  if(wa){
   const a=document.createElement('a');a.className='vid-btn wa';
   a.href='https://wa.me/'+wa+'?text='+encodeURIComponent('Hola! Vi tu Catálogo Digital y quería hacer una consulta.');
   a.target='_blank';a.rel='noopener noreferrer';a.textContent='Escribir por WhatsApp';
   redes.append(a);
  }
  if(tienda.instagram){
   const ig=tienda.instagram.replace(/^@+/,'').replace(/^https?:\/\/(www\.)?instagram\.com\//i,'').replace(/\/.*$/,'');
   if(ig){
    const a=document.createElement('a');a.className='vid-btn';
    a.href='https://instagram.com/'+encodeURIComponent(ig);
    a.target='_blank';a.rel='noopener noreferrer';a.textContent='Instagram @'+ig;
    redes.append(a);
   }
  }
  $('estado').hidden=true;
  $('hero').hidden=$('grid').hidden=false;
  render();
 }catch{
  mostrarEstado('No se pudo cargar el catálogo','Revisá tu conexión e intentá recargar la página.');
 }
})();
