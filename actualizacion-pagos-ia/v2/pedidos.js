document.addEventListener('dulce:sesion',async({detail:db})=>{
 const $=id=>document.getElementById(id);
 const msg=$('mensaje'),board=$('tablero'),table=$('tabla'),picker=$('aprobados');
 const [{leer},{etapas,estados,separar,guardar}]=await Promise.all([import('./resumen.js'),import('./produccion.js')]);
 const {balance,movimientos,pesos}=await import('./cobros.js');
 let payments=null;
 function paymentLink(parent,p){
  const a=add(parent,'a');a.href='pagos.html?pedido='+encodeURIComponent(p.id);
  if(!payments){a.textContent='Consultar pagos';return}
  const {cobrado,resta}=balance(p,payments);
  a.textContent='Cobrado '+pesos(cobrado)+(p.etapa==='Cancelado'?'':resta?' · Resta '+pesos(resta):' · Saldado');
 }
 let orders=[],available=[],busy=false,dragged=null,mode=localStorage.getItem('dc2-vista')==='tabla'?'tabla':'tablero';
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
 options($('inicial'));$('inicial').value='Confirmado';
 options($('filtrar'));
 function choose(parent,p){
  const select=add(parent,'select');options(select);select.value=p.etapa;
  select.setAttribute('aria-label','Estado de '+p.cliente+' · '+p.pedido);
  select.onchange=()=>{const next=select.value;select.value=p.etapa;change(p,next)};
 }
 function render(){
  const q=norm($('buscar-pedido').value.trim()),filter=$('filtrar').value;
  const shown=orders.filter(p=>(!filter||filter===p.etapa)&&norm([p.cliente,p.pedido,code(p)].join(' ')).includes(q));
  board.hidden=mode!=='tablero';table.hidden=!board.hidden;
  for(const b of document.querySelectorAll('[data-vista]'))b.setAttribute('aria-pressed',String(b.dataset.vista===mode));
  $('vacio').hidden=shown.length>0;
  $('vacio').textContent=orders.length?'Sin coincidencias. Revisá los filtros.':'Agregá un presupuesto aprobado para empezar.';
  board.replaceChildren();table.replaceChildren();
  if(mode==='tabla'){
   const t=add(table,'table'),head=add(add(t,'thead'),'tr'),body=add(t,'tbody');
   for(const h of ['Pedido','Cliente','Detalle','Entrega','Total','Pagos','Estado'])add(head,'th',h);
   for(const p of shown){
    const row=add(body,'tr');add(row,'td',code(p));link(add(row,'td'),p);
    for(const value of [p.pedido,date(p),money(p.total)])add(row,'td',value);
    paymentLink(add(row,'td'),p);choose(add(row,'td'),p);
   }
   return;
  }
  for(const stage of etapas){
   if(filter&&stage!==filter)continue;
   const col=add(board,'section'),items=shown.filter(p=>p.etapa===stage);
   col.className='columna';col.dataset.stage=stage;
   add(add(col,'h2',stage),'span',items.length);
   col.ondragover=e=>{if(dragged&&!busy){e.preventDefault();col.classList.add('destino')}};
   col.ondragleave=e=>{if(!col.contains(e.relatedTarget))col.classList.remove('destino')};
   col.ondrop=e=>{e.preventDefault();col.classList.remove('destino');if(dragged)change(dragged,stage);dragged=null};
   for(const p of items){
    const card=add(col,'article');card.draggable=true;
    card.ondragstart=e=>{if(busy||e.target.closest('select,a'))return e.preventDefault();dragged=p;e.dataTransfer.setData('text/plain',code(p));e.dataTransfer.effectAllowed='move'};
    card.ondragend=()=>{dragged=null;for(const c of board.children)c.classList.remove('destino')};
    add(add(card,'small',code(p)),'time',date(p));
    link(card,p);add(card,'p',p.pedido);
    add(add(card,'footer','Total presupuestado'),'strong',money(p.total));paymentLink(card,p);choose(card,p);
   }
  }
 }
 function populate(){
  picker.replaceChildren(new Option(available.length?'Elegí un presupuesto aprobado':'Sin aprobados por incorporar',''));
  for(const p of available)picker.add(new Option([date(p),p.cliente,p.pedido,code(p)].join(' · '),p.id));
  picker.disabled=!available.length;
  $('incorporar').disabled=!available.length||busy;
 }
 async function change(p,next){
  if(!p||busy||p.etapa===next)return;
  if(next==='Cancelado'&&!confirm('¿Cancelar la producción de «'+p.pedido+'»? El presupuesto seguirá aprobado.'))return;
  busy=true;msg.textContent='Guardando…';$('incorporar').disabled=true;
  try{
   const saved=await guardar(db,p,next);
   if(!p.version){
    available=available.filter(x=>x.id!==p.id);orders.push(p);
    orders.sort((a,b)=>(a.entrega||'').localeCompare(b.entrega||''));
    $('buscar-pedido').value='';
   }
   Object.assign(p,saved);$('filtrar').value='';
   render();
   if(!board.hidden)Array.from(board.children).find(c=>c.dataset.stage===next)?.scrollIntoView({inline:'nearest',block:'nearest'});
   msg.textContent=code(p)+' · '+next+' guardado.';
  }catch(e){msg.textContent=e.message}
  finally{busy=false;$('incorporar').disabled=!available.length}
 }
 async function load(){
  if(busy)return;
  busy=true;msg.textContent='Cargando pedidos…';
  try{
   const [rows,map,moves]=await Promise.all([leer(db),estados(db),movimientos(db).catch(()=>null)]);payments=moves;
   const result=separar(rows,map);
   orders=result.pedidos;available=result.pendientes;
   render();msg.textContent='';
  }catch{msg.textContent='No se pudieron cargar los pedidos. Revisá la conexión y que Pedidos.sql esté aplicado.'}
  finally{busy=false;populate()}
 }
 $('alta').onsubmit=e=>{e.preventDefault();change(available.find(p=>p.id===picker.value),$('inicial').value)};
 $('buscar-pedido').oninput=render;$('filtrar').onchange=render;$('actualizar').onclick=load;
 for(const b of document.querySelectorAll('[data-vista]'))b.onclick=()=>{mode=b.dataset.vista;localStorage.setItem('dc2-vista',mode);render()};
 window.addEventListener('pageshow',e=>{if(e.persisted)load()});
 await load();
},{once:true});
