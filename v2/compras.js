document.addEventListener('dulce:sesion',async({detail:db})=>{
 const [{leer},{estados},{hoyAR,fechaAR,pesos,formatearCantidad},{sumarDias,construirListaCompras,textoWhatsApp}]=await Promise.all([
  import('./resumen.js'),import('./produccion.js'),import('./stock.js'),import('./abastecimiento.js')
 ]);

 const $=id=>document.getElementById(id);
 const msg=$('mensaje');
 const today=hoyAR();
 $('desde').value=today;
 $('hasta').value=sumarDias(today,14);

 let datos=null,inventarioActivo=false,listaActual=null,busy=false;
 const safe=q=>Promise.resolve(q).catch(()=>({data:null}));
 const marcados=new Set();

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

 async function cargar(){
  if(busy)return;
  busy=true;msg.textContent='Cargando pedidos, recetas e insumos…';
  try{
   const [presupuestos,etapasMap,recetas,recetaIngredientes,ingredientes,materiales,cfgRes,stockRes]=await Promise.all([
    leer(db),
    estados(db).catch(()=>new Map()),
    paginar('recetas','id,nombre,subrecetas,merma,tecnica',q=>q.eq('archivado',false)),
    paginar('receta_ingredientes','id,receta_id,ingrediente_id,cantidad_base,activo',q=>q.eq('activo',true)),
    paginar('ingredientes','id,nombre,unidad_base,cantidad_presentacion,precio_presentacion',q=>q.eq('archivado',false)),
    paginar('materiales','id,nombre,unidad,precio_unitario',q=>q.eq('archivado',false)),
    safe(db.from('inventario_config_dc').select('activo').maybeSingle()),
    safe(db.from('inventario_stock_dc').select('ingrediente_id,stock_actual'))
   ]);
   inventarioActivo=Boolean(!cfgRes?.error&&cfgRes?.data?.activo);
   const stockMap=new Map();
   if(inventarioActivo&&!stockRes?.error){
    for(const s of stockRes.data||[])stockMap.set(s.ingrediente_id,Number(s.stock_actual)||0);
   }
   datos={presupuestos,etapasMap,recetas,recetaIngredientes,ingredientes,materiales,stockMap};
   $('wrap-descontar').hidden=!inventarioActivo;
   $('nota-stock').textContent=inventarioActivo
    ?'Stock conectado desde tu Inventario opcional.'
    :'Inventario opcional desactivado: mostrando cantidades totales necesarias.';
   render();
   msg.textContent='';
  }catch{
   msg.textContent='No se pudo calcular la lista de compras. Revisá la conexión e intentá nuevamente.';
  }finally{busy=false}
 }

 async function ingresarAlStock(item,btn){
  if(!inventarioActivo||busy)return;
  if(!confirm('¿Registrar el ingreso de '+formatearCantidad(item.cantidadCompra,item.unidad)+' de «'+item.nombre+'» en tu inventario?'))return;
  btn.disabled=true;
  const op=crypto.randomUUID();
  try{
   const {error}=await db.rpc('inventario_registrar_dc',{
    operacion:op,
    insumo:item.id,
    tipo_mov:'entrada',
    qty:item.cantidadCompra,
    fecha_mov:today,
    detalle:'Compra desde lista inteligente ('+item.paquetes+' pres.)',
    nuevo_precio:null
   });
   if(error)throw error;
   marcados.add('ing:'+item.id);
   await cargar();
   msg.textContent='«'+item.nombre+'» ingresado al inventario.';
  }catch(err){
   btn.disabled=false;
   msg.textContent=err?.message||'No se pudo registrar la compra en el inventario.';
  }
 }

 function render(){
  if(!datos)return;
  const desde=$('desde').value||today,hasta=$('hasta').value||desde;
  if(hasta<desde){$('hasta').value=desde;return render()}
  const descontar=inventarioActivo&&$('descontar').checked;
  listaActual=construirListaCompras({...datos,desde,hasta,descontarStock:descontar});

  const totalItems=listaActual.ingredientes.length+listaActual.materiales.length;
  $('kpi-pedidos').textContent=listaActual.pedidosIncluidos.length;
  $('kpi-items').textContent=totalItems+(listaActual.cubiertosPorStock?' (+'+listaActual.cubiertosPorStock+' cubiertos)':'');
  $('kpi-total').textContent=pesos(listaActual.totalEstimadoCents);
  $('whatsapp').disabled=$('copiar').disabled=$('imprimir').disabled=totalItems===0;

  const adv=$('advertencias');
  adv.hidden=!listaActual.advertencias.length;
  adv.textContent=listaActual.advertencias.join(' · ');

  const bp=$('bloque-pedidos');
  bp.hidden=!listaActual.pedidosIncluidos.length;
  $('lista-pedidos').replaceChildren(...listaActual.pedidosIncluidos.map(p=>{
   const span=document.createElement('span');
   span.className='cmp-tag';
   span.textContent=fechaAR(p.entrega)+' · '+p.codigo+(p.cliente?' · '+p.cliente:'')+' ('+p.etapa+')';
   return span;
  }));

  const ulIng=$('lista-ingredientes');
  ulIng.replaceChildren();
  $('vacio-ingredientes').hidden=listaActual.ingredientes.length>0;
  if(!listaActual.ingredientes.length){
   $('vacio-ingredientes').textContent=listaActual.pedidosIncluidos.length&&listaActual.cubiertosPorStock
    ?'¡Tenés stock suficiente para los pedidos de este período!'
    :'No hay pedidos aprobados pendientes con entregas en este rango de fechas.';
  }
  for(const item of listaActual.ingredientes){
   const key='ing:'+item.id;
   const li=document.createElement('li');
   li.className='cmp-item'+(marcados.has(key)?' comprado':'');
   const info=document.createElement('div');info.className='cmp-info';
   const name=document.createElement('span');name.className='cmp-nombre';name.textContent=item.nombre;
   const det=document.createElement('div');det.className='cmp-detalle';
   det.append(
    'Necesitás '+formatearCantidad(item.requerido,item.unidad),
    descontar?' · Stock '+formatearCantidad(item.stockLibre,item.unidad)+' · Falta '+formatearCantidad(item.faltante,item.unidad):'',
    ' · '
   );
   const strong=document.createElement('strong');
   strong.textContent='Comprar '+item.paquetes+' × '+formatearCantidad(item.presentacion,item.unidad);
   det.append(strong);
   const peds=document.createElement('div');peds.className='cmp-pedidos';
   peds.textContent='Pedidos: '+item.pedidos.join(', ');
   info.append(name,det,peds);

   const lado=document.createElement('div');lado.className='cmp-lado';
   const price=document.createElement('span');price.className='cmp-precio';price.textContent=pesos(item.costoCents);
   const chk=document.createElement('button');chk.type='button';
   chk.textContent=marcados.has(key)?'Comprado ✓':'Marcar';
   chk.onclick=()=>{if(marcados.has(key))marcados.delete(key);else marcados.add(key);render()};
   lado.append(price,chk);
   if(inventarioActivo){
    const stockBtn=document.createElement('button');stockBtn.type='button';stockBtn.className='primario';
    stockBtn.textContent='+ Ingresar stock';
    stockBtn.onclick=()=>ingresarAlStock(item,stockBtn);
    lado.append(stockBtn);
   }
   li.append(info,lado);
   ulIng.append(li);
  }

  const bm=$('bloque-materiales');
  bm.hidden=!listaActual.materiales.length;
  const ulMat=$('lista-materiales');
  ulMat.replaceChildren();
  for(const m of listaActual.materiales){
   const key='mat:'+m.id;
   const li=document.createElement('li');
   li.className='cmp-item'+(marcados.has(key)?' comprado':'');
   const info=document.createElement('div');info.className='cmp-info';
   const name=document.createElement('span');name.className='cmp-nombre';name.textContent=m.nombre;
   const det=document.createElement('div');det.className='cmp-detalle';
   det.textContent='Cantidad total: '+formatearCantidad(m.requerido,m.unidad);
   const peds=document.createElement('div');peds.className='cmp-pedidos';
   peds.textContent='Pedidos: '+m.pedidos.join(', ');
   info.append(name,det,peds);
   const lado=document.createElement('div');lado.className='cmp-lado';
   const price=document.createElement('span');price.className='cmp-precio';price.textContent=pesos(m.costoCents);
   const chk=document.createElement('button');chk.type='button';
   chk.textContent=marcados.has(key)?'Comprado ✓':'Marcar';
   chk.onclick=()=>{if(marcados.has(key))marcados.delete(key);else marcados.add(key);render()};
   lado.append(price,chk);
   li.append(info,lado);
   ulMat.append(li);
  }
 }

 $('desde').onchange=$('hasta').onchange=$('descontar').onchange=render;
 $('actualizar').onclick=cargar;
 for(const btn of document.querySelectorAll('[data-rango]')){
  btn.onclick=()=>{
   $('desde').value=today;
   if(btn.dataset.rango==='mes'){
    const [y,m]=today.split('-').map(Number);
    const fin=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
    $('hasta').value=fin;
   }else{
    $('hasta').value=sumarDias(today,Number(btn.dataset.rango));
   }
   render();
  };
 }

 function generarTexto(){
  return textoWhatsApp(listaActual,{desde:$('desde').value,hasta:$('hasta').value,descontarStock:inventarioActivo&&$('descontar').checked});
 }

 $('copiar').onclick=async()=>{
  if(!listaActual)return;
  try{await navigator.clipboard.writeText(generarTexto());msg.textContent='Lista de compras copiada al portapapeles.'}
  catch{msg.textContent='No se pudo copiar automáticamente.'}
 };

 $('whatsapp').onclick=()=>{
  if(!listaActual)return;
  const text=generarTexto();
  navigator.clipboard?.writeText(text).catch(()=>{});
  const a=document.createElement('a');
  a.href='https://wa.me/?text='+encodeURIComponent(text);
  a.target='_blank';a.rel='noopener noreferrer';a.click();
  msg.textContent='Lista preparada para enviar por WhatsApp.';
 };

 $('imprimir').onclick=()=>window.print();
 await cargar();
},{once:true});
