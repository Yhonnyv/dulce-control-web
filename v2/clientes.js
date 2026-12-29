document.addEventListener('dulce:sesion',async({detail:db})=>{
 const [{enriquecerClientes,radarCumpleanos,filtrarClientes,etiquetaCumpleanos,telefonoWhatsApp,mensajeCumpleanosWhatsApp,fechaAR,pesos},{estados},{movimientos}]=await Promise.all([
  import('./crm.js'),import('./produccion.js'),import('./cobros.js')
 ]);

 const $=id=>document.getElementById(id);
 const status=$('estado');
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));

 let clientes=[],enriquecidos=[],negocio='',segmento='todos',editId=null,busy=false;

 async function paginar(tabla,columnas,filtro){
  const rows=[];
  for(let start=0;;start+=500){
   let q=db.from(tabla).select(columnas).order('id').range(start,start+499);
   if(filtro)q=filtro(q);
   const {data,error}=await q;
   if(error)throw error;
   rows.push(...data);
   if(data.length<500)return rows;
  }
 }

 function abrirWhatsApp(tel,texto){
  const num=telefonoWhatsApp(tel);
  if(!num){status.textContent='Este cliente todavía no tiene teléfono cargado.';return}
  navigator.clipboard?.writeText(texto).catch(()=>{});
  const a=document.createElement('a');
  a.href='https://wa.me/'+num+(texto?'?text='+encodeURIComponent(texto):'');
  a.target='_blank';a.rel='noopener noreferrer';a.click();
  status.textContent='Abriendo WhatsApp…';
 }

 function td(tr,cls=''){
  const el=document.createElement('td');
  if(cls)el.className=cls;
  tr.append(el);
  return el;
 }

 function renderRadar(){
  const list=radarCumpleanos(enriquecidos,15);
  $('radar-box').hidden=!list.length;
  if(!list.length)return;
  $('radar-conteo').textContent=list.length+(list.length===1?' oportunidad activa':' oportunidades activas');
  $('radar-lista').replaceChildren(...list.map(item=>{
   const c=item.cliente;
   const card=document.createElement('article');
   card.className='crm-radar-card';
   const info=document.createElement('div');
   const name=document.createElement('strong');name.textContent=c.nombre;
   const when=document.createElement('div');when.className='crm-radar-meta';
   when.textContent=etiquetaCumpleanos(item.diasCumple)+' · '+fechaAR(c.cumpleanos).slice(0,5);
   info.append(name,when);
   if(c.preferencias){
    const pref=document.createElement('div');pref.className='crm-radar-pref';pref.textContent=c.preferencias;
    info.append(pref);
   }
   const btn=document.createElement('button');
   btn.type='button';btn.className='crm-wa-btn';btn.textContent='Enviar saludo WhatsApp';
   btn.onclick=()=>abrirWhatsApp(c.telefono,mensajeCumpleanosWhatsApp(c,negocio));
   card.append(info,btn);
   return card;
  }));
 }

 function renderTabla(){
  const visibles=filtrarClientes(enriquecidos,{busqueda:$('buscar').value,segmento});
  for(const b of $('segmentos').children){
   b.setAttribute('aria-pressed',String(b.dataset.seg===segmento));
  }
  const tbody=$('tabla-clientes');
  tbody.replaceChildren();
  $('vacio').hidden=visibles.length>0;
  for(const item of visibles){
   const c=item.cliente;
   const tr=document.createElement('tr');

   const c1=td(tr,'crm-col-cliente');
   const btnPerfil=document.createElement('button');
   btnPerfil.type='button';btnPerfil.className='crm-nombre-btn';btnPerfil.textContent=c.nombre;
   btnPerfil.onclick=()=>abrirPerfil(item);
   const sub=document.createElement('div');sub.className='crm-sub';
   sub.textContent=[c.telefono||'Sin teléfono',item.ultimaCompra?'Última compra '+fechaAR(item.ultimaCompra):'Sin pedidos aún'].join(' · ');
   c1.append(btnPerfil,sub);

   const tieneAlergia=Boolean(c.alergias&&!/^ningun[ao]?$/i.test(c.alergias.trim()));
   const tienePref=Boolean(c.preferencias&&c.preferencias.trim());
   const c2=td(tr,'crm-col-pref'+(tienePref||tieneAlergia?'':' crm-vacia-movil'));
   c2.dataset.label='Preferencias / Alergias';
   const pref=document.createElement('div');pref.textContent=c.preferencias||'—';
   c2.append(pref);
   if(tieneAlergia){
    const al=document.createElement('div');al.className='crm-alergia';al.textContent='Alergia: '+c.alergias;
    c2.append(al);
   }

   const c3=td(tr,'num crm-col-compras');c3.dataset.label='Compras';c3.textContent=String(item.compras);
   const c4=td(tr,'num crm-col-total');c4.dataset.label='Total comprado';
   const tot=document.createElement('strong');tot.textContent=pesos(item.totalCents);
   c4.append(tot);

   const c5=td(tr,'num crm-col-saldo');c5.dataset.label='Saldo pendiente';
   const saldo=document.createElement('span');
   if(item.saldoPendienteCents>0){saldo.className='crm-saldo-debe';saldo.textContent=pesos(item.saldoPendienteCents)}
   else{saldo.className='crm-saldo-ok';saldo.textContent='Al día'}
   c5.append(saldo);

   const c6=td(tr,'num crm-col-ops');
   const ops=document.createElement('div');ops.className='crm-ops';
   if(telefonoWhatsApp(c.telefono)){
    const wa=document.createElement('button');wa.type='button';wa.className='crm-op-wa';wa.textContent='WhatsApp';
    wa.onclick=()=>abrirWhatsApp(c.telefono,'¡Hola '+c.nombre.split(/\s+/)[0]+'!');
    ops.append(wa);
   }
   const ed=document.createElement('button');ed.type='button';ed.textContent='Editar';
   ed.onclick=()=>abrirEditor(c);
   const ar=document.createElement('button');ar.type='button';ar.className='archivar';ar.textContent='Archivar';
   ar.onclick=()=>archivar(c);
   ops.append(ed,ar);
   c6.append(ops);
   tbody.append(tr);
  }
 }

 function abrirPerfil(item){
  const c=item.cliente;
  $('perfil-nombre').textContent=c.nombre;
  $('perfil-contacto').textContent=[c.telefono,c.email,c.direccion].filter(Boolean).join(' · ')||'Sin datos de contacto';

  const datos=$('perfil-datos');
  datos.replaceChildren();
  const bloque=(label,val,alergia=false)=>{
   const div=document.createElement('div');
   const sp=document.createElement('span');sp.textContent=label;
   const st=document.createElement('strong');st.textContent=val||'—';
   if(alergia&&val&&!/^ningun[ao]?$/i.test(val.trim()))st.className='crm-alergia';
   div.append(sp,st);datos.append(div);
  };
  bloque('Cumpleaños',c.cumpleanos?fechaAR(c.cumpleanos)+(item.diasCumple!==null?' ('+etiquetaCumpleanos(item.diasCumple)+')':''):'No cargado');
  bloque('Alergias informadas',c.alergias||'Ninguna',true);
  bloque('Preferencias',c.preferencias||'Sin preferencias cargadas');
  bloque('Notas internas',c.notas||'Sin notas');
  bloque('Total comprado',pesos(item.totalCents)+' ('+item.compras+' compras)');
  bloque('Saldo pendiente',item.saldoPendienteCents>0?pesos(item.saldoPendienteCents):'Al día');

  const acc=$('perfil-acciones');acc.replaceChildren();
  if(telefonoWhatsApp(c.telefono)){
   const wa=document.createElement('button');wa.type='button';wa.textContent='Escribir por WhatsApp';
   wa.onclick=()=>abrirWhatsApp(c.telefono,'¡Hola '+c.nombre.split(/\s+/)[0]+'!');
   acc.append(wa);
  }
  const ed=document.createElement('button');ed.type='button';ed.textContent='Editar ficha';
  ed.onclick=()=>{$('modal-perfil').close();abrirEditor(c)};
  acc.append(ed);

  const hist=$('perfil-historial');hist.replaceChildren();
  if(!item.presupuestos.length){
   const p=document.createElement('p');p.textContent='Este cliente todavía no tiene presupuestos ni pedidos registrados.';
   hist.append(p);
  }else{
   for(const pr of item.presupuestos){
    const row=document.createElement('div');row.className='crm-hist-item';
    const left=document.createElement('div');
    const link=document.createElement('a');
    link.href='vista-previa.html?id='+encodeURIComponent(pr.id);
    link.textContent=(pr.pedido||'Presupuesto')+' · '+(pr.entrega?fechaAR(pr.entrega):'Sin fecha');
    const meta=document.createElement('div');meta.className='crm-sub';
    meta.textContent=pr.etapa?pr.estado+' · '+pr.etapa:pr.estado;
    left.append(link,meta);
    const right=document.createElement('strong');
    right.textContent=pesos(Math.round(Number(pr.total||0)*100));
    row.append(left,right);
    hist.append(row);
   }
  }
  $('modal-perfil').showModal();
 }

 function abrirEditor(c=null){
  editId=c?.id||null;
  $('editar-titulo').textContent=c?'Editar: '+c.nombre:'Nuevo cliente';
  $('c-nombre').value=c?.nombre||'';
  $('c-telefono').value=c?.telefono||'';
  $('c-email').value=c?.email||'';
  $('c-cumple').value=c?.cumpleanos||'';
  $('c-cumple').dispatchEvent(new Event('change',{bubbles:true}));
  $('c-direccion').value=c?.direccion||'';
  $('c-preferencias').value=c?.preferencias||'';
  $('c-alergias').value=c?.alergias||'';
  $('c-notas').value=c?.notas||'';
  $('error-cliente').textContent='';
  $('modal-editar').showModal();
  $('c-nombre').focus();
 }

 async function archivar(c){
  if(busy||!confirm('¿Archivar a «'+c.nombre+'»? Dejará de aparecer en la lista activa pero se conservan sus presupuestos e historial.'))return;
  busy=true;status.textContent='Archivando…';
  try{
   const {error}=await db.from('clientes').update({archivado:true}).eq('id',c.id).select('id').single();
   if(error)throw error;
   await cargar();
   status.textContent='Cliente «'+c.nombre+'» archivado.';
  }catch{status.textContent='No se pudo archivar el cliente.'}
  finally{busy=false}
 }

 async function cargar(){
  busy=true;status.textContent='Cargando clientes…';
  try{
   const [cliData,presData,etapasMap,pagosData,planRes]=await Promise.all([
    paginar('clientes','id,nombre,telefono,email,direccion,cumpleanos,preferencias,alergias,notas',q=>q.eq('archivado',false)),
    paginar('cotizaciones_vigentes','id,cliente_id,propuesta').catch(()=>[]),
    estados(db).catch(()=>new Map()),
    movimientos(db).catch(()=>[]),
    safe(db.rpc('dc_mi_plan'))
   ]);
   clientes=cliData.sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
   negocio=planRes?.data?.nombre||'';
   enriquecidos=enriquecerClientes({clientes,presupuestos:presData,etapasMap,pagos:pagosData});
   $('resumen-crm').textContent=clientes.length+(clientes.length===1?' cliente activo':' clientes activos')+' · Preferencias, alergias, cuentas corrientes y Radar de Cumpleaños.';
   renderRadar();
   renderTabla();
   status.textContent='';
  }catch{
   status.textContent='No se pudo cargar el CRM de clientes. Revisá la conexión e intentá recargar.';
  }finally{busy=false}
 }

 $('nuevo-cliente').onclick=()=>abrirEditor();
 $('cancelar-editar').onclick=()=>$('modal-editar').close();
 $('perfil-cerrar').onclick=()=>$('modal-perfil').close();
 $('buscar').oninput=renderTabla;
 for(const b of $('segmentos').children){
  b.onclick=()=>{segmento=b.dataset.seg;renderTabla()};
 }

 $('form-cliente').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const nombre=$('c-nombre').value.trim();
  if(!nombre){$('error-cliente').textContent='Ingresá el nombre y apellido.';return}
  busy=true;$('guardar-cliente').disabled=true;$('error-cliente').textContent='Guardando…';
  try{
   const fields={
    nombre,
    telefono:$('c-telefono').value.trim(),
    email:$('c-email').value.trim(),
    direccion:$('c-direccion').value.trim(),
    cumpleanos:$('c-cumple').value||null,
    preferencias:$('c-preferencias').value.trim(),
    alergias:$('c-alergias').value.trim(),
    notas:$('c-notas').value.trim()
   };
   const table=db.from('clientes');
   const query=editId?table.update(fields).eq('id',editId):table.insert(fields);
   const {error}=await query.select('id').single();
   if(error)throw error;
   $('modal-editar').close();
   await cargar();
   status.textContent='Cliente «'+nombre+'» guardado.';
  }catch{
   $('error-cliente').textContent='No se pudo guardar. Revisá los datos y la conexión.';
  }finally{busy=false;$('guardar-cliente').disabled=false}
 };

 await cargar();
},{once:true});
