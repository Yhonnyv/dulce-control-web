document.addEventListener('dulce:sesion',async({detail:db})=>{
 const $=id=>document.getElementById(id);
 const msg=$('mensaje'),board=$('tablero'),table=$('tabla'),picker=$('aprobados');
 const [{leer},{etapas,duraciones,formatearDuracion,cargaTotalMinutos,tiempoRestantePapelera,obtenerPapelera,estados,separar,guardar,guardarDuracion,eliminarPedido,restaurarPedido,purgarPapelera}]=await Promise.all([import('./resumen.js'),import('./produccion.js')]);
 const {balance,movimientos,pesos}=await import('./cobros.js');
 let payments=null;
 function paymentLink(parent,p){
  const a=add(parent,'a');a.href='pagos.html?pedido='+encodeURIComponent(p.id);
  if(!payments){a.textContent='Consultar pagos';return}
  const {cobrado,resta}=balance(p,payments);
  a.textContent='Cobrado '+pesos(cobrado)+(p.etapa==='Cancelado'?'':resta?' · Resta '+pesos(resta):' · Saldado');
 }
 let orders=[],available=[],trash=[],busy=false,dragged=null,deleteTarget=null,deleteCobrado=0,mode=localStorage.getItem('dc2-vista')==='tabla'?'tabla':'tablero';
 const money=n=>n.toLocaleString('es-AR',{style:'currency',currency:'ARS'});
 const date=p=>p.entrega?p.entrega.split('-').reverse().join('/'):'Sin fecha';
 const code=p=>'PED-'+p.id.slice(0,6).toUpperCase();
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
 function add(parent,tag,text=''){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
 }
 function link(parent,p){
  const a=add(parent,'a',p.cliente||'Ver presupuesto');
  a.href='vista-previa.html?id='+encodeURIComponent(p.id);
 }
 function options(select){
  for(const label of etapas)select.add(new Option(label,label));
 }
 function durationOptions(select,current=0){
  for(const d of duraciones)select.add(new Option(d.etiqueta,String(d.minutos)));
  const val=Number(current)||0;
  if(val>0&&!duraciones.some(d=>d.minutos===val))select.add(new Option(formatearDuracion(val),String(val)));
  select.value=String(val);
 }
 options($('inicial'));$('inicial').value='Confirmado';
 options($('filtrar'));
 durationOptions($('duracion-inicial'),0);

 function choose(parent,p){
  const select=add(parent,'select');options(select);select.value=p.etapa;
  select.setAttribute('aria-label','Estado de '+p.cliente+' · '+p.pedido);
  select.onchange=()=>{const next=select.value;select.value=p.etapa;change(p,next)};
 }
 function chooseDuration(parent,p){
  const select=add(parent,'select');durationOptions(select,p.duracion_minutos||0);
  select.setAttribute('aria-label','Duración de '+p.cliente+' · '+p.pedido);
  select.onchange=()=>{const prev=String(p.duracion_minutos||0),next=Number(select.value)||null;select.value=prev;changeDuration(p,next)};
 }
 function removeButton(parent,p){
  const btn=add(parent,'button','Eliminar');
  btn.type='button';btn.className='eliminar-pedido';
  btn.setAttribute('aria-label','Eliminar '+code(p));
  btn.onclick=()=>remove(p);
 }

 function render(){
  const q=norm($('buscar-pedido').value.trim()),filter=$('filtrar').value;
  const shown=orders.filter(p=>(!filter||filter===p.etapa)&&norm([p.cliente,p.pedido,code(p)].join(' ')).includes(q));
  const totalMin=cargaTotalMinutos(shown);
  $('carga-total').textContent=totalMin?'Carga activa: '+formatearDuracion(totalMin):'Sin carga horaria asignada';
  board.hidden=mode!=='tablero';table.hidden=!board.hidden;
  for(const b of document.querySelectorAll('[data-vista]'))b.setAttribute('aria-pressed',String(b.dataset.vista===mode));
  $('vacio').hidden=shown.length>0;
  $('vacio').textContent=orders.length?'Sin coincidencias. Revisá los filtros.':'Agregá un presupuesto aprobado para empezar.';
  board.replaceChildren();table.replaceChildren();
  if(mode==='tabla'){
   const t=add(table,'table'),head=add(add(t,'thead'),'tr'),body=add(t,'tbody');
   for(const h of ['Pedido','Cliente','Detalle','Entrega','Total','Duración','Pagos','Estado','Acción'])add(head,'th',h);
   for(const p of shown){
    const row=add(body,'tr');add(row,'td',code(p));link(add(row,'td'),p);
    for(const value of [p.pedido,date(p),money(p.total)])add(row,'td',value);
    chooseDuration(add(row,'td'),p);
    paymentLink(add(row,'td'),p);choose(add(row,'td'),p);removeButton(add(row,'td'),p);
   }
   return;
  }
  for(const stage of etapas){
   if(filter&&stage!==filter)continue;
   const col=add(board,'section'),items=shown.filter(p=>p.etapa===stage);
   const colMin=items.reduce((s,p)=>s+(Number(p.duracion_minutos)||0),0);
   col.className='columna';col.dataset.stage=stage;
   add(add(col,'h2',stage),'span',items.length+(colMin?' · '+formatearDuracion(colMin):''));
   col.ondragover=e=>{if(dragged&&!busy){e.preventDefault();col.classList.add('destino')}};
   col.ondragleave=e=>{if(!col.contains(e.relatedTarget))col.classList.remove('destino')};
   col.ondrop=e=>{e.preventDefault();col.classList.remove('destino');if(dragged)change(dragged,stage);dragged=null};
   for(const p of items){
    const card=add(col,'article');card.draggable=true;
    card.ondragstart=e=>{if(busy||e.target.closest('select,a,button'))return e.preventDefault();dragged=p;e.dataTransfer.setData('text/plain',code(p));e.dataTransfer.effectAllowed='move'};
    card.ondragend=()=>{dragged=null;for(const c of board.children)c.classList.remove('destino')};
    add(add(card,'small',code(p)),'time',date(p));
    link(card,p);add(card,'p',p.pedido);
    add(add(card,'footer','Total presupuestado'),'strong',money(p.total));paymentLink(card,p);
    const controls=add(card,'div');controls.className='controles-pedido';
    choose(controls,p);
    const row=add(controls,'div');row.className='fila-acciones-pedido';
    chooseDuration(row,p);
    removeButton(row,p);
   }
  }
 }
 function populate(){
  picker.replaceChildren(new Option(available.length?'Elegí un presupuesto aprobado':'Sin aprobados por incorporar',''));
  for(const p of available)picker.add(new Option([date(p),p.cliente,p.pedido,code(p)].join(' · '),p.id));
  picker.disabled=!available.length;
  $('incorporar').disabled=!available.length||busy;
 }
 async function change(p,next,duracion){
  if(!p||busy||p.etapa===next)return;
  if(next==='Cancelado'&&!confirm('¿Cancelar la producción de «'+p.pedido+'»? El presupuesto seguirá aprobado.'))return;
  busy=true;msg.textContent='Guardando…';$('incorporar').disabled=true;
  try{
   const saved=await guardar(db,p,next,duracion);
   if(!p.version){
    available=available.filter(x=>x.id!==p.id);orders.push(p);
    orders.sort((a,b)=>(a.entrega||'').localeCompare(b.entrega||''));
    $('buscar-pedido').value='';
   }
   Object.assign(p,saved);$('filtrar').value='';
   populate();render();
   if(!board.hidden)Array.from(board.children).find(c=>c.dataset.stage===next)?.scrollIntoView({inline:'nearest',block:'nearest'});
   msg.textContent=code(p)+' · '+next+' guardado.';
  }catch(e){msg.textContent=e.message}
  finally{busy=false;$('incorporar').disabled=!available.length}
 }
 async function changeDuration(p,minutos){
  if(!p||busy)return;
  busy=true;msg.textContent='Guardando duración…';
  try{
   const saved=await guardarDuracion(db,p,minutos);
   Object.assign(p,saved);
   render();
   msg.textContent=code(p)+' · Duración: '+formatearDuracion(p.duracion_minutos)+'.';
  }catch(e){msg.textContent=e.message}
  finally{busy=false}
 }
 async function remove(p){
  if(!p||busy)return;
  if(!payments){
   try{payments=await movimientos(db)}catch{payments=null}
  }
  const cobrado=payments?balance(p,payments).cobrado:0;
  deleteTarget=p;
  deleteCobrado=cobrado;
  $('elim-titulo').textContent='Eliminar '+code(p);
  $('elim-detalle').textContent=[p.cliente,p.pedido,date(p)].filter(Boolean).join(' · ');
  $('elim-error').textContent='';
  $('form-eliminar').reset();
  if(cobrado>0){
   $('elim-sena-box').hidden=false;
   $('elim-sin-pagos').hidden=true;
   $('elim-cobrado').textContent='Este pedido tiene '+pesos(cobrado)+' cobrados (seña / abonos). ¿Se devolvió la seña al cliente?';
  }else{
   $('elim-sena-box').hidden=true;
   $('elim-sin-pagos').hidden=false;
  }
  $('modal-eliminar').showModal();
 }
 $('elim-cancelar').onclick=()=>$('modal-eliminar').close();
 function renderPapelera(){
  $('papelera-titulo').textContent='Papelera de pedidos ('+trash.length+') · Retención 48 h';
  const ul=$('lista-papelera');
  ul.replaceChildren();
  $('papelera-vacia').hidden=trash.length>0;
  for(const item of trash){
   const li=document.createElement('li');
   const info=document.createElement('div');
   const title=add(info,'strong',code(item)+' · '+(item.cliente||'Sin cliente')+' — '+item.pedido);
   title.style.display='block';
   const senaTxt=item.sena_devuelta===false?'Seña retenida':item.sena_devuelta===true?'Seña devuelta':'Sin cobros';
   const meta=add(info,'div',[date(item),money(item.total),senaTxt,tiempoRestantePapelera(item.eliminado_en)].join(' · '));
   meta.className='papelera-meta';
   const ops=document.createElement('div');ops.className='papelera-ops';
   const resBtn=add(ops,'button','Restaurar');resBtn.type='button';resBtn.className='restaurar-btn';
   resBtn.onclick=()=>restore(item);
   const delBtn=add(ops,'button','Borrar definitivamente');delBtn.type='button';delBtn.className='eliminar-pedido';
   delBtn.onclick=()=>purgeOne(item);
   li.append(info,ops);
   ul.append(li);
  }
 }
 async function restore(p){
  if(!p||busy)return;
  busy=true;msg.textContent='Restaurando pedido…';
  try{
   const res=await restaurarPedido(db,p);
   busy=false;
   await load();
   msg.textContent=code(p)+' restaurado en «'+res.etapa+'».'+(res.tenia_sena_anulada?' Si habías anulado la seña al borrarlo, podés volver a registrarla en Pagos y señas.':'');
  }catch(err){busy=false;msg.textContent=err.message}
 }
 async function purgeOne(p){
  if(!p||busy||!confirm('¿Borrar definitivamente «'+code(p)+' · '+p.pedido+'»? Esta acción no se puede deshacer.'))return;
  busy=true;msg.textContent='Borrando definitivamente…';
  try{
   await purgarPapelera(db,p.id);
   busy=false;
   await load();
   msg.textContent=code(p)+' borrado definitivamente.';
  }catch(err){busy=false;msg.textContent=err.message}
 }
 $('form-eliminar').onsubmit=async e=>{
  e.preventDefault();
  if(!deleteTarget||busy)return;
  let devolvioSena=null;
  if(deleteCobrado>0){
   const choice=$('form-eliminar').querySelector('input[name="sena"]:checked')?.value;
   if(!choice){$('elim-error').textContent='Elegí si la seña se devolvió o se retuvo.';return}
   devolvioSena=choice==='devuelta';
  }
  busy=true;$('elim-confirmar').disabled=true;$('elim-error').textContent='Enviando a la papelera…';
  try{
   const target=deleteTarget;
   await eliminarPedido(db,target,devolvioSena);
   $('modal-eliminar').close();
   busy=false;
   await load();
   msg.textContent=code(target)+' enviado a la papelera por 48 h (quitado de Calendario, Resumen e Inicio).'
    +(deleteCobrado>0?(devolvioSena?' La seña fue anulada.':' La seña retenida sigue contabilizada en Pagos y señas.'):'');
  }catch(err){busy=false;$('elim-error').textContent=err.message}
  finally{$('elim-confirmar').disabled=false}
 };
 async function load(){
  if(busy)return;
  busy=true;msg.textContent='Cargando pedidos…';
  try{
   await Promise.resolve(purgarPapelera(db)).catch(()=>0);
   const [rows,map,moves]=await Promise.all([leer(db),estados(db),movimientos(db).catch(()=>null)]);payments=moves;
   const result=separar(rows,map);
   orders=result.pedidos;available=result.pendientes;
   trash=obtenerPapelera(rows,map);
   render();renderPapelera();msg.textContent='';
  }catch{msg.textContent='No se pudieron cargar los pedidos. Revisá la conexión y que Pedidos.sql esté aplicado.'}
  finally{busy=false;populate()}
 }
 $('alta').onsubmit=e=>{
  e.preventDefault();
  const mins=Number($('duracion-inicial').value)||0;
  change(available.find(p=>p.id===picker.value),$('inicial').value,mins?mins:undefined);
 };
 $('buscar-pedido').oninput=render;$('filtrar').onchange=render;$('actualizar').onclick=load;
 for(const b of document.querySelectorAll('[data-vista]'))b.onclick=()=>{mode=b.dataset.vista;localStorage.setItem('dc2-vista',mode);render()};
 window.addEventListener('pageshow',e=>{if(e.persisted)load()});
 await load();
},{once:true});
