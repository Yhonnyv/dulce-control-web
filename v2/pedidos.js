document.addEventListener('dulce:sesion',async({detail:db})=>{
 const $=id=>document.getElementById(id);
 const msg=$('mensaje'),board=$('tablero'),table=$('tabla'),picker=$('aprobados');
 const [{leer},{etapas,duraciones,formatearDuracion,cargaTotalMinutos,tiempoRestantePapelera,obtenerPapelera,estados,separar,guardar,guardarDuracion,eliminarPedido,restaurarPedido,purgarPapelera},{extraerItemsMultiples,agruparUnificablesPorCliente,resumirUnificacion,unificarPresupuestos},{abrirVentaRapida}]=await Promise.all([import('./resumen.js'),import('./produccion.js'),import('./multiples.js'),import('./venta-rapida.js')]);
 const {balance,movimientos,pesos}=await import('./cobros.js');
 let payments=null;
 function paymentLink(parent,p){
  const a=add(parent,'a');a.href='pagos.html?pedido='+encodeURIComponent(p.id);
  if(!payments){a.textContent='Consultar pagos';return}
  const {cobrado,resta}=balance(p,payments);
  a.textContent='Cobrado '+pesos(cobrado)+(p.etapa==='Cancelado'?'':resta?' · Resta '+pesos(resta):' · Saldado');
 }
 function renderMultiBadge(parent,p){
  const items=extraerItemsMultiples(p);
  if(items.length<2)return;
  const wrap=add(parent,'div');wrap.className='combo-badge-wrap';
  const badge=add(wrap,'span','Combo · '+items.length+' productos');badge.className='combo-badge';
  const det=add(wrap,'small',items.map(it=>it.pedido).join(' · '));det.className='combo-items';
 }
 let orders=[],available=[],trash=[],busy=false,dragged=null,deleteTarget=null,deleteCobrado=0,uniOp=crypto.randomUUID(),uniGroups=[],mode=localStorage.getItem('dc2-vista')==='tabla'?'tabla':'tablero';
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
    const detTd=add(row,'td',p.pedido);renderMultiBadge(detTd,p);
    for(const value of [date(p),money(p.total)])add(row,'td',value);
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
    link(card,p);add(card,'p',p.pedido);renderMultiBadge(card,p);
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
  uniGroups=agruparUnificablesPorCliente([...orders,...available]);
  const btnUni=$('abrir-unificar');
  if(btnUni){
   btnUni.disabled=!uniGroups.length||busy;
   btnUni.textContent=uniGroups.length?'Unificar pedidos ('+uniGroups.length+')':'Unificar pedidos';
   btnUni.title=uniGroups.length?'Combinar 2 o más pedidos del mismo cliente en uno solo':'Necesitás al menos 2 pedidos aprobados del mismo cliente';
  }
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

 // Modal unificar pedidos del mismo cliente
 for(const label of etapas)if(label!=='Cancelado')$('unip-etapa').add(new Option(label,label));
 $('unip-etapa').value='Confirmado';
 durationOptions($('unip-duracion'),0);
 $('unip-cancelar').onclick=()=>$('modal-unificar-pedidos').close();
 function syncUnipSummary(){
  const grp=uniGroups.find(g=>g.key===$('unip-cliente').value);
  const checkedIds=new Set(Array.from($('unip-lista').querySelectorAll('input[type="checkbox"]:checked'),el=>el.value));
  const sel=(grp?.items||[]).filter(it=>checkedIds.has(it.id));
  $('unip-error').textContent='';
  if(sel.length<2){
   $('unip-campos').hidden=true;
   $('unip-cobros').hidden=true;
   $('unip-confirmar').disabled=true;
   return;
  }
  const summary=resumirUnificacion(sel,payments||[]);
  $('unip-campos').hidden=false;
  $('unip-confirmar').disabled=false;
  $('unip-pedido').value=summary.tituloSugerido;
  $('unip-fecha').value=summary.fechaSugerida||'';
  $('unip-fecha').dispatchEvent(new Event('change',{bubbles:true}));
  $('unip-precio').value=summary.totalSugerido.toFixed(2);
  $('unip-precio').min=(summary.cobradoCents/100).toFixed(2);
  $('unip-precio-nota').textContent='Suma de los '+summary.cantidadOrigenes+' pedidos: '+money(summary.totalSugerido);
  const durSel=summary.duracionSugerida||0;
  if(durSel>0&&!Array.from($('unip-duracion').options).some(o=>Number(o.value)===durSel)){
   $('unip-duracion').add(new Option(formatearDuracion(durSel),String(durSel)));
  }
  $('unip-duracion').value=String(durSel);
  if(summary.cobradoCents>0){
   $('unip-cobros').hidden=false;
   $('unip-cobros').textContent='Ya hay '+pesos(summary.cobradoCents)+' cobrados entre estos pedidos: se transferirán automáticamente al pedido unificado.';
  }else{
   $('unip-cobros').hidden=true;
  }
 }
 function renderUnipGroup(){
  const grp=uniGroups.find(g=>g.key===$('unip-cliente').value);
  const box=$('unip-lista');
  box.replaceChildren();
  if(!grp)return;
  for(const p of grp.items){
   const lbl=document.createElement('label');lbl.className='unip-item';
   const chk=document.createElement('input');chk.type='checkbox';chk.value=p.id;chk.checked=true;
   chk.onchange=syncUnipSummary;
   const span=document.createElement('span');
   const cobrado=payments?balance(p,payments).cobrado:0;
   const title=add(span,'strong',code(p)+' · '+p.pedido);
   title.style.display='block';
   add(span,'small',[date(p),p.etapa||'Pendiente de incorporar',money(p.total),cobrado?'Cobrado '+pesos(cobrado):''].filter(Boolean).join(' · '));
   lbl.append(chk,span);
   box.append(lbl);
  }
  syncUnipSummary();
 }
 $('unip-cliente').onchange=renderUnipGroup;
 $('abrir-unificar').onclick=()=>{
  if(busy||!uniGroups.length)return;
  uniOp=crypto.randomUUID();
  const sel=$('unip-cliente');
  sel.replaceChildren(...uniGroups.map(g=>new Option(g.cliente+' ('+g.items.length+' pedidos)',g.key)));
  renderUnipGroup();
  $('modal-unificar-pedidos').showModal();
 };
 $('form-unificar-pedidos').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const grp=uniGroups.find(g=>g.key===$('unip-cliente').value);
  const checkedIds=Array.from($('unip-lista').querySelectorAll('input[type="checkbox"]:checked'),el=>el.value);
  if(!grp||checkedIds.length<2){$('unip-error').textContent='Elegí al menos 2 pedidos para unificar.';return}
  const precioVal=Number(String($('unip-precio').value).replace(',','.'));
  if(!Number.isFinite(precioVal)||precioVal<0||Math.round(precioVal*100)/100!==precioVal){
   $('unip-error').textContent='Ingresá un precio final válido (hasta dos decimales).';
   return;
  }
  const durVal=Number($('unip-duracion').value)||null;
  busy=true;$('unip-confirmar').disabled=true;$('unip-error').textContent='Unificando pedidos…';
  try{
   const res=await unificarPresupuestos(db,{
    operacion_id:uniOp,
    origenes:checkedIds,
    pedido:$('unip-pedido').value,
    entrega:$('unip-fecha').value,
    precio_final:precioVal,
    aprobar:true,
    etapa_inicial:$('unip-etapa').value,
    duracion_minutos:durVal
   });
   $('modal-unificar-pedidos').close();
   busy=false;
   await load();
   const cobTxt=Number(res?.cobrado_transferido)>0?' · Se transfirieron '+money(Number(res.cobrado_transferido))+' en cobros.':'';
   msg.textContent='PED-'+String(res.id).slice(0,6).toUpperCase()+' creado con '+res.cantidad_items+' productos'+cobTxt;
  }catch(err){
   busy=false;
   $('unip-error').textContent=err.message;
   $('unip-confirmar').disabled=false;
  }
 };

 if($('btn-venta-rapida')){
  $('btn-venta-rapida').onclick=()=>abrirVentaRapida(db,{
   onSaved:async res=>{
    await load();
    msg.textContent='⚡ Venta rápida guardada en Entregado y cobrada ('+money(Number(res.total)||0)+' · '+res.medio+').';
   }
  });
 }
 $('buscar-pedido').oninput=render;$('filtrar').onchange=render;$('actualizar').onclick=load;
 for(const b of document.querySelectorAll('[data-vista]'))b.onclick=()=>{mode=b.dataset.vista;localStorage.setItem('dc2-vista',mode);render()};
 window.addEventListener('pageshow',e=>{if(e.persisted)load()});
 await load();
},{once:true});
