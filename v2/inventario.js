document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {
  TIPOS_MOVIMIENTO,hoyAR,fechaAR,pesos,formatearCantidad,
  construirFilas,resumenInventario,validarMovimiento,parseNumero,esTablaFaltante
 }=await import('./stock.js');

 const $=id=>document.getElementById(id);
 const msg=$('mensaje');
 const today=hoyAR();
 $('mov-fecha').max=$('mov-fecha').value=today;

 let activo=false,ingredientes=[],filas=[],movimientos=[],tab='stock',busy=false;
 let opId=crypto.randomUUID(),minTarget=null;
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

 function td(tr,text,cls=''){
  const cell=document.createElement('td');
  if(cls)cell.className=cls;
  cell.textContent=text;
  tr.append(cell);
  return cell;
 }

 function badge(text,kind){
  const span=document.createElement('span');
  span.className='inv-badge '+kind;
  span.textContent=text;
  return span;
 }

 function renderStock(){
  const q=norm($('buscar').value.trim()),filtro=$('filtro-estado').value;
  const visibles=filas.filter(f=>(!filtro||f.estado===filtro)&&norm(f.nombre).includes(q));
  const tbody=$('tabla-stock');
  tbody.replaceChildren();
  $('vacio-stock').hidden=visibles.length>0;
  if(!visibles.length&&filas.length){
   $('vacio-stock').textContent='Sin coincidencias con los filtros actuales.';
  }else if(!filas.length){
   $('vacio-stock').innerHTML='Todavía no tenés ingredientes cargados. Agregalos desde <a href="catalogos.html#ingrediente">Ingredientes</a>.';
  }
  for(const f of visibles){
   const tr=document.createElement('tr');
   const nameTd=td(tr,'');
   const strong=document.createElement('strong');strong.textContent=f.nombre;
   const sub=document.createElement('div');sub.className='inv-nota-suave';
   sub.textContent='Presentación: '+formatearCantidad(f.presentacion,f.unidad)+' · '+pesos(Math.round(f.precioPresentacion*100));
   nameTd.append(strong,sub);
   td(tr,formatearCantidad(f.stockActual,f.unidad),'num');
   td(tr,f.stockMinimo>0?formatearCantidad(f.stockMinimo,f.unidad):'—','num');
   td(tr,pesos(f.valorCents),'num');
   const stCell=td(tr,'');
   stCell.append(
    f.estado==='sin_stock'?badge('Sin stock','sin'):
    f.estado==='bajo'?badge('Bajo mínimo','bajo'):
    badge('Disponible','ok')
   );
   const actCell=td(tr,'');
   const btn=document.createElement('button');
   btn.type='button';btn.className='inv-btn-chico';btn.textContent='Mínimo';
   btn.onclick=()=>abrirMinimo(f);
   actCell.append(btn);
   tbody.append(tr);
  }
 }

 function renderMovimientos(){
  const tbody=$('tabla-movimientos');
  tbody.replaceChildren();
  $('vacio-movimientos').hidden=movimientos.length>0;
  const nombres=new Map(ingredientes.map(i=>[i.id,i.nombre]));
  for(const m of movimientos){
   const tr=document.createElement('tr');
   td(tr,fechaAR(m.fecha));
   td(tr,nombres.get(m.ingrediente_id)||'Ingrediente');
   const typeTd=td(tr,'');
   const kind=m.tipo==='entrada'?'in':m.tipo==='ajuste'?'ajuste':'out';
   typeTd.append(badge(TIPOS_MOVIMIENTO[m.tipo]||m.tipo,kind));
   td(tr,formatearCantidad(m.cantidad,m.unidad),'num');
   td(tr,formatearCantidad(m.stock_resultante,m.unidad),'num');
   const detalle=[m.nota,m.precio_nuevo?'Nuevo precio: '+pesos(Math.round(Number(m.precio_nuevo)*100)):''].filter(Boolean).join(' · ');
   td(tr,detalle||'—');
   tbody.append(tr);
  }
 }

 function render(){
  $('panel-apagado').hidden=activo;
  $('panel-activo').hidden=!activo;
  $('acciones-activo').hidden=!activo;
  if(!activo){
   const saved=$('resumen-guardado');
   if(movimientos.length){
    saved.hidden=false;
    saved.textContent='Tenés '+movimientos.length+' movimiento'+(movimientos.length===1?'':'s')+' guardado'+(movimientos.length===1?'':'s')+'. Al reactivar el inventario volverán a mostrarse tal como los dejaste.';
   }else{saved.hidden=true}
   return;
  }
  const kpi=resumenInventario(filas);
  $('kpi-valor').textContent=pesos(kpi.valorTotalCents);
  $('kpi-cargados').textContent=kpi.conStock+' de '+kpi.totalInsumos;
  $('kpi-bajo').textContent=kpi.bajoMinimo+' insumo'+(kpi.bajoMinimo===1?'':'s');
  $('vista-stock').hidden=tab!=='stock';
  $('vista-movimientos').hidden=tab!=='movimientos';
  $('filtros-stock').hidden=tab!=='stock';
  for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  if(tab==='stock')renderStock();else renderMovimientos();
 }

 function populateSelect(){
  const sel=$('mov-ingrediente');
  const prev=sel.value;
  sel.replaceChildren(...filas.map(f=>new Option(f.nombre+' (actual: '+formatearCantidad(f.stockActual,f.unidad)+')',f.id)));
  if(filas.some(f=>f.id===prev))sel.value=prev;
  $('abrir-movimiento').disabled=!filas.length;
 }

 function syncTipoModal(){
  const tipo=$('mov-tipo').value;
  $('wrap-precio').hidden=tipo!=='entrada';
  if(tipo!=='entrada')$('mov-precio').value='';
  $('mov-cantidad').min=tipo==='ajuste'?'0':'0.0001';
  $('lbl-cantidad').firstChild.textContent=tipo==='ajuste'?'Nuevo stock exacto':'Cantidad';
 }

 function abrirMinimo(f){
  minTarget=f;
  $('minimo-insumo').textContent=f.nombre+' · unidad base: '+f.unidad+' (stock actual: '+formatearCantidad(f.stockActual,f.unidad)+')';
  $('minimo-valor').value=f.stockMinimo;
  $('error-minimo').textContent='';
  $('modal-minimo').showModal();
 }

 async function load(){
  busy=true;msg.textContent='Cargando inventario…';
  try{
   const [cfgRes,ingRes,stockRes,movRes]=await Promise.all([
    db.from('inventario_config_dc').select('activo').maybeSingle(),
    db.from('ingredientes').select('id,nombre,unidad_base,cantidad_presentacion,precio_presentacion').eq('archivado',false).order('nombre'),
    db.from('inventario_stock_dc').select('ingrediente_id,stock_actual,stock_minimo'),
    db.from('inventario_movimientos_dc').select('id,ingrediente_id,tipo,cantidad,stock_resultante,unidad,precio_nuevo,nota,fecha').order('fecha',{ascending:false}).order('creado',{ascending:false}).limit(200)
   ]);
   const err=cfgRes.error||ingRes.error||stockRes.error||movRes.error;
   if(err)throw err;
   activo=Boolean(cfgRes.data?.activo);
   ingredientes=ingRes.data||[];
   filas=construirFilas(ingredientes,stockRes.data||[]);
   movimientos=movRes.data||[];
   populateSelect();
   render();
   msg.textContent='';
  }catch(err){
   $('panel-apagado').hidden=$('panel-activo').hidden=$('acciones-activo').hidden=true;
   msg.textContent=esTablaFaltante(err)
    ?'El módulo de inventario opcional todavía no fue activado en Supabase (falta ejecutar Inventario.sql). El resto del taller funciona normalmente.'
    :'No se pudo cargar el inventario. Revisá la conexión e intentá nuevamente.';
  }finally{busy=false}
 }

 async function setActivo(habilitar){
  if(busy)return;
  if(!habilitar&&!confirm('¿Desactivar el inventario opcional? No se borrarán tus movimientos ni el stock guardado, y podrás reactivarlo cuando quieras.'))return;
  busy=true;msg.textContent=habilitar?'Activando inventario…':'Desactivando inventario…';
  try{
   const {error}=await db.rpc('inventario_configurar_dc',{habilitar});
   if(error)throw error;
   await load();
   msg.textContent=habilitar?'Inventario opcional activado.':'Inventario desactivado. Tu historial se conservó intacto.';
  }catch(err){
   msg.textContent=esTablaFaltante(err)
    ?'Falta ejecutar Inventario.sql en Supabase.'
    :'No se pudo actualizar la configuración del inventario.';
  }finally{busy=false}
 }

 $('activar').onclick=()=>setActivo(true);
 $('desactivar').onclick=()=>setActivo(false);
 $('buscar').oninput=renderStock;
 $('filtro-estado').onchange=renderStock;
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{tab=b.dataset.tab;render()};

 $('abrir-movimiento').onclick=()=>{
  if(!filas.length)return;
  opId=crypto.randomUUID();
  $('form-movimiento').reset();
  $('mov-fecha').value=today;
  $('error-modal').textContent='';
  populateSelect();
  syncTipoModal();
  $('modal-movimiento').showModal();
 };
 $('mov-tipo').onchange=syncTipoModal;
 $('cancelar-mov').onclick=()=>$('modal-movimiento').close();
 $('cancelar-minimo').onclick=()=>$('modal-minimo').close();

 $('form-movimiento').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  $('error-modal').textContent='';
  const fila=filas.find(f=>f.id===$('mov-ingrediente').value);
  let datos;
  try{
   datos=validarMovimiento({
    insumo:fila?.id,
    tipo:$('mov-tipo').value,
    cantidad:$('mov-cantidad').value,
    fecha:$('mov-fecha').value,
    hoy:today,
    nuevoPrecio:$('mov-precio').value,
    stockActual:fila?.stockActual??0
   });
  }catch(err){$('error-modal').textContent=err.message;return}
  busy=true;$('guardar-mov').disabled=true;
  try{
   const {error}=await db.rpc('inventario_registrar_dc',{
    operacion:opId,
    insumo:datos.insumo,
    tipo_mov:datos.tipo,
    qty:datos.qty,
    fecha_mov:datos.fecha,
    detalle:$('mov-nota').value.trim(),
    nuevo_precio:datos.precio
   });
   if(error)throw error;
   opId=crypto.randomUUID();
   $('modal-movimiento').close();
   await load();
   msg.textContent='Movimiento registrado en «'+fila.nombre+'».';
  }catch(err){
   $('error-modal').textContent=err?.message||'No se pudo guardar el movimiento. Revisá la conexión antes de reintentar.';
  }finally{busy=false;$('guardar-mov').disabled=false}
 };

 $('form-minimo').onsubmit=async e=>{
  e.preventDefault();
  if(busy||!minTarget)return;
  const val=parseNumero($('minimo-valor').value,4);
  if(val===null||val<0){$('error-minimo').textContent='Ingresá un valor válido (0 o mayor).';return}
  busy=true;$('guardar-minimo').disabled=true;
  try{
   const {error}=await db.rpc('inventario_minimo_dc',{insumo:minTarget.id,minimo:val});
   if(error)throw error;
   const nombre=minTarget.nombre;
   $('modal-minimo').close();
   await load();
   msg.textContent='Stock mínimo actualizado para «'+nombre+'».';
  }catch(err){
   $('error-minimo').textContent=err?.message||'No se pudo actualizar el stock mínimo.';
  }finally{busy=false;$('guardar-minimo').disabled=false}
 };

 await load();
},{once:true});
