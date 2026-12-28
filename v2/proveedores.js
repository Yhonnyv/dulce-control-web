document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {filtrarProveedores,resumenDeudaProveedores,mensajePedidoWhatsApp,telefonoProveedorWA,hoyAR,fechaAR,pesos}=await import('./directorio.js');

 const $=id=>document.getElementById(id);
 const msg=$('mensaje');
 const today=hoyAR();
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));
 $('oc-fecha').value=today;

 let proveedores=[],ordenes=[],negocio='',editId=null,busy=false;

 function renderProveedores(){
  const res=resumenDeudaProveedores(proveedores);
  $('kpi-total').textContent=res.total;
  $('kpi-deuda').textContent=pesos(res.deudaCents);
  $('nueva-oc').disabled=!proveedores.length;

  const visibles=filtrarProveedores(proveedores,$('buscar').value);
  const grid=$('grid-prov');grid.replaceChildren();
  $('vacio-prov').hidden=visibles.length>0;
  for(const p of visibles){
   const card=document.createElement('article');card.className='prv-card';
   const top=document.createElement('div');top.className='prv-card-top';
   const h3=document.createElement('h3');h3.textContent=p.nombre;
   top.append(h3);
   if(p.rubro){
    const r=document.createElement('span');r.className='prv-rubro';r.textContent=p.rubro;
    top.append(r);
   }
   const meta=document.createElement('div');meta.className='prv-meta';
   for(const line of [
    p.contacto?'Contacto: '+p.contacto:'',
    p.dias_entrega?'Entregas: '+p.dias_entrega:'',
    p.condicion_pago?'Pago: '+p.condicion_pago:'',
    Number(p.compra_minima)>0?'Compra mínima: '+pesos(Math.round(Number(p.compra_minima)*100)):'',
    p.notas
   ].filter(Boolean)){
    const d=document.createElement('div');d.textContent=line;meta.append(d);
   }
   const foot=document.createElement('div');foot.className='prv-foot';
   const deudaCents=Math.round(Number(p.saldo_adeudado||0)*100);
   const deuda=document.createElement('span');
   deuda.className='prv-deuda '+(deudaCents>0?'debe':'ok');
   deuda.textContent=deudaCents>0?'Debe '+pesos(deudaCents):'Sin deuda';

   const ops=document.createElement('div');ops.className='prv-ops';
   const waNum=telefonoProveedorWA(p.whatsapp);
   if(waNum){
    const a=document.createElement('a');a.className='prv-wa';
    a.href='https://wa.me/'+waNum+'?text='+encodeURIComponent(mensajePedidoWhatsApp({proveedor:p,negocio}));
    a.target='_blank';a.rel='noopener noreferrer';a.textContent='WhatsApp';
    ops.append(a);
   }
   const ed=document.createElement('button');ed.type='button';ed.textContent='Editar';
   ed.onclick=()=>abrirProveedor(p);
   const ar=document.createElement('button');ar.type='button';ar.className='borrar';ar.textContent='Archivar';
   ar.onclick=()=>archivarProveedor(p);
   ops.append(ed,ar);
   foot.append(deuda,ops);
   card.append(top,meta,foot);
   grid.append(card);
  }
 }

 function renderOrdenes(){
  const ul=$('lista-oc');ul.replaceChildren();
  $('vacio-oc').hidden=ordenes.length>0;
  const mapa=new Map(proveedores.map(p=>[p.id,p]));
  for(const o of ordenes){
   const prov=mapa.get(o.proveedor_id);
   const li=document.createElement('li');
   const left=document.createElement('div');
   const title=document.createElement('strong');
   title.textContent=(prov?.nombre||'Proveedor')+' · '+fechaAR(o.fecha);
   const det=document.createElement('div');det.className='prv-meta';det.textContent=o.detalle;
   left.append(title,det);

   const lado=document.createElement('div');lado.className='prv-oc-lado';
   const amt=document.createElement('strong');amt.textContent=pesos(Math.round(Number(o.importe||0)*100));
   const st=document.createElement('span');st.className='prv-estado '+(o.estado==='recibida'?'recibida':'');
   st.textContent=o.estado==='recibida'?'Recibida':o.estado==='cancelada'?'Cancelada':'Enviada';
   lado.append(amt,st);

   const waNum=telefonoProveedorWA(prov?.whatsapp);
   if(waNum&&o.estado==='enviada'){
    const a=document.createElement('a');a.className='prv-wa';a.style.padding='5px 10px';a.style.fontSize='12px';a.style.borderRadius='9px';a.style.textDecoration='none';
    a.href='https://wa.me/'+waNum+'?text='+encodeURIComponent(mensajePedidoWhatsApp({proveedor:prov,negocio,detalle:o.detalle}));
    a.target='_blank';a.rel='noopener noreferrer';a.textContent='Enviar WA';
    lado.append(a);
   }
   if(o.estado==='enviada'){
    const btnRec=document.createElement('button');btnRec.type='button';btnRec.textContent='Marcar recibida';
    btnRec.onclick=()=>recibirOrden(o,prov);
    lado.append(btnRec);
   }
   li.append(left,lado);
   ul.append(li);
  }
 }

 function abrirProveedor(p=null){
  editId=p?.id||null;
  $('titulo-prov').textContent=p?'Editar '+p.nombre:'Nuevo proveedor';
  $('pr-nombre').value=p?.nombre||'';
  $('pr-rubro').value=p?.rubro||'';
  $('pr-contacto').value=p?.contacto||'';
  $('pr-wa').value=p?.whatsapp||'';
  $('pr-dias').value=p?.dias_entrega||'';
  $('pr-pago').value=p?.condicion_pago||'';
  $('pr-minima').value=p?.compra_minima??0;
  $('pr-deuda').value=p?.saldo_adeudado??0;
  $('pr-notas').value=p?.notas||'';
  $('error-prov').textContent='';
  $('modal-prov').showModal();
  $('pr-nombre').focus();
 }

 async function archivarProveedor(p){
  if(busy||!confirm('¿Archivar al proveedor «'+p.nombre+'»?'))return;
  busy=true;
  try{
   const {error}=await db.from('proveedores_dc').update({archivado:true}).eq('id',p.id).select('id').single();
   if(error)throw error;
   proveedores=proveedores.filter(x=>x.id!==p.id);
   renderProveedores();msg.textContent='Proveedor archivado.';
  }catch{msg.textContent='No se pudo archivar el proveedor.'}
  finally{busy=false}
 }

 async function recibirOrden(o,prov){
  if(busy)return;
  busy=true;msg.textContent='Actualizando orden…';
  try{
   const {error}=await db.from('ordenes_compra_dc').update({estado:'recibida'}).eq('id',o.id).select('id').single();
   if(error)throw error;
   o.estado='recibida';
   renderOrdenes();
   const imp=Number(o.importe)||0;
   if(imp>0&&confirm('Orden marcada como recibida. ¿Querés registrar también este gasto de '+pesos(Math.round(imp*100))+' en Finanzas y caja?')){
    const res=await safe(db.from('gastos_dc').insert({
     id:crypto.randomUUID(),
     fecha:today,
     descripcion:'Compra '+(prov?.nombre||'proveedor')+': '+o.detalle.slice(0,120),
     categoria:'compra_insumos',
     importe:imp.toFixed(2),
     medio:'Transferencia',
     notas:'Desde orden de compra'
    }));
    msg.textContent=res?.error?'Orden recibida (no se pudo registrar el gasto en Finanzas).':'Orden recibida y gasto registrado en Finanzas y caja.';
   }else{
    msg.textContent='Orden marcada como recibida.';
   }
  }catch{msg.textContent='No se pudo actualizar la orden.'}
  finally{busy=false}
 }

 async function cargar(){
  busy=true;msg.textContent='Cargando proveedores…';
  try{
   const [pRes,oRes,planRes]=await Promise.all([
    db.from('proveedores_dc').select('*').eq('archivado',false).order('nombre'),
    db.from('ordenes_compra_dc').select('*').order('fecha',{ascending:false}).order('creado',{ascending:false}).limit(50),
    safe(db.rpc('dc_mi_plan'))
   ]);
   const err=pRes.error||oRes.error;
   if(err)throw err;
   proveedores=pRes.data||[];
   ordenes=oRes.data||[];
   negocio=planRes?.data?.nombre||'';
   $('panel').hidden=false;
   renderProveedores();renderOrdenes();msg.textContent='';
  }catch{
   $('panel').hidden=true;
   msg.textContent='No se pudieron cargar los proveedores. Revisá la conexión e intentá recargar.';
  }finally{busy=false}
 }

 $('buscar').oninput=renderProveedores;
 $('nuevo-prov').onclick=()=>abrirProveedor();
 $('cancelar-prov').onclick=()=>$('modal-prov').close();
 $('nueva-oc').onclick=()=>{
  $('oc-prov').replaceChildren(...proveedores.map(p=>new Option(p.nombre,p.id)));
  $('form-oc').reset();$('oc-fecha').value=today;$('error-oc').textContent='';
  $('modal-oc').showModal();
 };
 $('cancelar-oc').onclick=()=>$('modal-oc').close();

 $('form-prov').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const nombre=$('pr-nombre').value.trim();
  if(!nombre){$('error-prov').textContent='Ingresá el nombre comercial.';return}
  busy=true;$('guardar-prov').disabled=true;
  try{
   const payload={
    nombre,
    rubro:$('pr-rubro').value.trim(),
    contacto:$('pr-contacto').value.trim(),
    whatsapp:$('pr-wa').value.trim(),
    dias_entrega:$('pr-dias').value.trim(),
    condicion_pago:$('pr-pago').value.trim(),
    compra_minima:Math.max(0,Number($('pr-minima').value)||0),
    saldo_adeudado:Math.max(0,Number($('pr-deuda').value)||0),
    notas:$('pr-notas').value.trim()
   };
   const res=editId
    ?await db.from('proveedores_dc').update(payload).eq('id',editId).select('*').single()
    :await db.from('proveedores_dc').insert(payload).select('*').single();
   if(res.error)throw res.error;
   if(editId)proveedores=proveedores.map(x=>x.id===editId?res.data:x);
   else proveedores=[...proveedores,res.data].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
   $('modal-prov').close();
   renderProveedores();renderOrdenes();
   msg.textContent='Proveedor guardado.';
  }catch{$('error-prov').textContent='No se pudo guardar el proveedor.'}
  finally{busy=false;$('guardar-prov').disabled=false}
 };

 $('form-oc').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const detalle=$('oc-detalle').value.trim();
  if(!detalle){$('error-oc').textContent='Ingresá el detalle del pedido.';return}
  busy=true;$('guardar-oc').disabled=true;
  try{
   const {data,error}=await db.from('ordenes_compra_dc').insert({
    proveedor_id:$('oc-prov').value,
    fecha:$('oc-fecha').value||today,
    detalle,
    importe:Math.max(0,Number($('oc-importe').value)||0),
    estado:'enviada'
   }).select('*').single();
   if(error)throw error;
   ordenes=[data,...ordenes];
   $('modal-oc').close();
   renderOrdenes();
   msg.textContent='Orden de compra registrada.';
  }catch{$('error-oc').textContent='No se pudo guardar la orden de compra.'}
  finally{busy=false;$('guardar-oc').disabled=false}
 };

 await cargar();
},{once:true});
