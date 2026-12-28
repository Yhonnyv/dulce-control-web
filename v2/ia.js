document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {
  presentacionABase,normalizarFacturaEscaneada,normalizarRecetaEscaneada,armarContextoTaller,emparejarIngrediente,cantidadEnUnidadBase
 }=await import('./asistente.js');
 const {hoyAR,pesos,construirFilas}=await import('./stock.js');
 const {resumenCajaMes,mesActualAR}=await import('./caja.js');
 const {cuentas,resumen}=await import('./cobros.js');
 const {construirListaCompras}=await import('./abastecimiento.js');

 const $=id=>document.getElementById(id);
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));
 const today=hoyAR();

 let planOk=false,busy=false;
 let activeTab='escaner',scanMode='factura',txtMode='receta';
 let fotoData=null,fotoMime='';
 let ingredientes=[],recetas=[],invActivo=false,ctxTaller=null,totalesCobros=null;
 let chatHistory='';
 let facturaActual=null,recetaActual=null;

 function setButtonsEnabled(){
  const ok=planOk&&!busy;
  $('btn-analizar-foto').disabled=!ok||!fotoData;
  $('btn-chat-enviar').disabled=!ok;
  $('btn-wa-enviar').disabled=!ok;
  $('btn-txt-enviar').disabled=!ok;
 }

 async function actualizarPlan(){
  planOk=false;setButtonsEnabled();
  try{
   const {data:p,error}=await db.rpc('dc_mi_plan');
   if(error?.code==='PGRST202'){$('cuota').textContent='Falta activar SaaS.sql en Supabase';return}
   if(error||!p)throw Error();
   const disp=p.limite?Math.max(0,p.limite-p.uso):0;
   $('cuota').textContent=p.plan+' · '+(p.limite?disp+' de '+p.limite+' consultas este mes':'IA inactiva');
   planOk=p.uso<p.limite;
  }catch{$('cuota').textContent='No se pudo consultar el plan'}
  finally{setButtonsEnabled()}
 }

 async function cargarDatosTaller(){
  $('ctx-resumen').textContent='Conectando datos del taller…';
  try{
   const [ingRes,recRes,riRes,matRes,cfgRes,stockRes,gasRes,provRes,presRes,pagRes]=await Promise.all([
    safe(db.from('ingredientes').select('id,nombre,unidad_base,cantidad_presentacion,precio_presentacion').eq('archivado',false).order('nombre')),
    safe(db.from('recetas').select('id,nombre,categoria,porciones_lote,archivado,eliminada,subrecetas').order('nombre')),
    safe(db.from('receta_ingredientes').select('receta_id,ingrediente_id,cantidad_base').eq('activo',true)),
    safe(db.from('materiales').select('id,nombre,unidad,precio_unitario')),
    safe(db.from('inventario_config_dc').select('activo').maybeSingle()),
    safe(db.from('inventario_stock_dc').select('ingrediente_id,stock_actual,stock_minimo')),
    safe(db.from('gastos_dc').select('fecha,categoria,importe,eliminado').eq('eliminado',false)),
    safe(db.from('proveedores_dc').select('nombre,saldo_adeudado').eq('archivado',false)),
    safe(db.from('presupuestos').select('id,pedido,estado,fecha_entrega,total,lineas').eq('estado','aprobado')),
    safe(db.from('pagos_dc').select('fecha,importe,anulado'))
   ]);

   ingredientes=ingRes.data||[];
   recetas=recRes.data||[];
   invActivo=Boolean(cfgRes.data?.activo);
   $('fac-opt-stock-wrap').hidden=!invActivo;

   let cuentasPedidos=[];
   try{
    cuentasPedidos=await cuentas(db);
    totalesCobros=resumen(cuentasPedidos);
   }catch{
    cuentasPedidos=[];totalesCobros=null;
   }

   const mes=mesActualAR();
   const resumenCaja=resumenCajaMes({pagos:pagRes.data||[],gastos:gasRes.data||[],mes});
   const stockFilas=invActivo?construirFilas(ingredientes,stockRes.data||[]):[];

   let compras=[];
   try{
    const pedidosActivosIds=new Set(cuentasPedidos.filter(p=>p.etapa!=='Entregado'&&p.etapa!=='Cancelado'&&!p.eliminado_en).map(p=>p.presupuesto_id));
    const presupuestosActivos=(presRes.data||[]).filter(pr=>pedidosActivosIds.size?pedidosActivosIds.has(pr.id):true);
    const lista=construirListaCompras({
     presupuestos:presupuestosActivos,
     recetas,
     recetaIngredientes:riRes.data||[],
     ingredientes,
     materiales:matRes.data||[],
     stockFilas,
     usarStock:invActivo
    });
    compras=[...(lista?.ingredientes||[]),...(lista?.materiales||[])];
   }catch{compras=[]}

   ctxTaller=armarContextoTaller({
    resumenCaja,cuentasPedidos,recetas,ingredientes,compras,
    proveedores:provRes.data||[],invActivo,stockFilas,mes
   });

   $('ctx-resumen').textContent=
    `Conectado: ${ctxTaller.pedidosActivos} pedido${ctxTaller.pedidosActivos===1?'':'s'} activo${ctxTaller.pedidosActivos===1?'':'s'} · `
    +`${ctxTaller.cantidadRecetas} recetas · ${ctxTaller.cantidadIngredientes} insumos · Finanzas ${mes}`;
  }catch{
   $('ctx-resumen').textContent='No se pudieron leer algunos datos; podés consultar igual.';
  }
 }

 async function llamarIA(body){
  const {data,error}=await db.functions.invoke('dulce-ia',{body});
  if(error||!data?.answer){
   let reason;
   try{reason=(await error.context.json()).error}catch{}
   throw Error(reason||'Dulce IA no respondió. Revisá tu conexión y el plan.');
  }
  return data;
 }

 // Comprimir foto en el navegador para evitar fotos pesadas de celular
 async function prepararFoto(file){
  if(!file||!file.type.startsWith('image/'))throw Error('Elegí una imagen válida (JPG, PNG o WebP).');
  const url=URL.createObjectURL(file);
  try{
   const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(Error('No se pudo leer la imagen.'));i.src=url});
   const max=1600;
   const scale=Math.min(1,max/Math.max(img.width,img.height));
   const w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale));
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
   canvas.getContext('2d').drawImage(img,0,0,w,h);
   const dataUrl=canvas.toDataURL('image/jpeg',0.86);
   return {dataUrl,base64:dataUrl.split(',')[1],mime:'image/jpeg'};
  }finally{URL.revokeObjectURL(url)}
 }

 // Navegación por pestañas
 function switchTab(tab){
  activeTab=tab;
  for(const b of document.querySelectorAll('.ia-tab'))b.setAttribute('aria-selected',String(b.dataset.tab===tab));
  for(const t of ['escaner','asesor','whatsapp','textos'])$('panel-'+t).hidden=t!==tab;
 }
 for(const b of document.querySelectorAll('.ia-tab'))b.onclick=()=>switchTab(b.dataset.tab);

 // ---- PESTAÑA 1: ESCÁNER ----
 function setScanMode(m){
  scanMode=m;
  $('btn-scan-factura').setAttribute('aria-pressed',String(m==='factura'));
  $('btn-scan-receta').setAttribute('aria-pressed',String(m==='receta'));
  $('scan-nota').placeholder=m==='factura'
   ?'Ej: Solo insumos de pastelería / Ignorar artículos de limpieza'
   :'Ej: Molde de 22 cm / Rinde 12 porciones';
  $('box-factura').hidden=true;$('box-receta').hidden=true;
  $('scan-estado').textContent='';
 }
 $('btn-scan-factura').onclick=()=>setScanMode('factura');
 $('btn-scan-receta').onclick=()=>setScanMode('receta');

 $('scan-foto').onchange=async()=>{
  const file=$('scan-foto').files[0];
  if(!file)return;
  $('scan-estado').className='ia-status';
  $('scan-estado').textContent='Preparando foto…';
  try{
   const p=await prepararFoto(file);
   fotoData=p.base64;fotoMime=p.mime;
   $('scan-preview').src=p.dataUrl;$('scan-preview').hidden=false;
   $('scan-drop-titulo').textContent='Foto lista · Tocá acá si querés cambiarla';
   $('btn-limpiar-foto').hidden=false;
   $('scan-estado').textContent='';
  }catch(err){
   fotoData=null;$('scan-estado').className='ia-status err';$('scan-estado').textContent=err.message;
  }finally{setButtonsEnabled()}
 };

 $('btn-limpiar-foto').onclick=()=>{
  fotoData=null;fotoMime='';$('scan-foto').value='';
  $('scan-preview').hidden=true;$('scan-preview').src='';
  $('scan-drop-titulo').textContent='Tocá acá para elegir o sacar una foto';
  $('btn-limpiar-foto').hidden=true;$('box-factura').hidden=true;$('box-receta').hidden=true;
  $('scan-estado').textContent='';setButtonsEnabled();
 };

 function optionCatalogo(selectedId){
  const sel=document.createElement('select');
  sel.append(new Option('✨ Crear ingrediente nuevo',''));
  for(const i of ingredientes)sel.append(new Option(`${i.nombre} (${i.unidad_base})`,i.id));
  sel.value=selectedId||'';
  return sel;
 }

 function recalcularTotalFactura(){
  let sum=0;
  for(const tr of $('fac-tbody').children){
   if(!tr.querySelector('.f-use').checked)continue;
   sum+=Number(tr.querySelector('.f-precio').value)||0;
  }
  $('fac-total').value=sum.toFixed(2);
 }

 function agregarFilaFactura(item={incluir:true,nombre:'',ingredienteId:'',cantidad:1,unidad:'u',precio:0}){
  const tr=document.createElement('tr');
  const tdUse=document.createElement('td');
  const chk=document.createElement('input');chk.type='checkbox';chk.className='f-use';chk.checked=item.incluir!==false;
  chk.onchange=recalcularTotalFactura;
  tdUse.append(chk);

  const tdNom=document.createElement('td');
  const inpNom=document.createElement('input');inpNom.type='text';inpNom.className='f-nom';inpNom.value=item.nombre||'';inpNom.placeholder='Nombre del insumo';
  const badge=document.createElement('span');badge.className='ia-badge '+(item.ingredienteId?'match':'nuevo');
  badge.textContent=item.ingredienteId?'Coincide en catálogo':'Nuevo ingrediente';
  tdNom.append(inpNom,badge);

  const tdCat=document.createElement('td');
  const selCat=optionCatalogo(item.ingredienteId);selCat.className='f-cat';
  selCat.onchange=()=>{
   const matched=ingredientes.find(i=>i.id===selCat.value);
   badge.className='ia-badge '+(matched?'match':'nuevo');
   badge.textContent=matched?'Actualiza precio':'Nuevo ingrediente';
  };
  tdCat.append(selCat);

  const tdQty=document.createElement('td');
  const inpQty=document.createElement('input');inpQty.type='number';inpQty.className='f-qty';inpQty.step='0.01';inpQty.min='0.01';inpQty.value=item.cantidad||1;
  tdQty.append(inpQty);

  const tdUni=document.createElement('td');
  const selUni=document.createElement('select');selUni.className='f-uni';
  for(const u of ['kg','g','l','ml','u'])selUni.append(new Option(u,u));
  selUni.value=['kg','g','l','ml','u'].includes(item.unidad)?item.unidad:'u';
  tdUni.append(selUni);

  const tdPre=document.createElement('td');
  const inpPre=document.createElement('input');inpPre.type='number';inpPre.className='f-precio';inpPre.step='0.01';inpPre.min='0';inpPre.value=item.precio||0;
  inpPre.oninput=recalcularTotalFactura;
  tdPre.append(inpPre);

  const tdDel=document.createElement('td');
  const btnDel=document.createElement('button');btnDel.type='button';btnDel.className='ia-btn chico';btnDel.textContent='✕';
  btnDel.onclick=()=>{tr.remove();recalcularTotalFactura()};
  tdDel.append(btnDel);

  tr.append(tdUse,tdNom,tdCat,tdQty,tdUni,tdPre,tdDel);
  $('fac-tbody').append(tr);
 }

 function mostrarFactura(fac){
  facturaActual=fac;
  $('box-receta').hidden=true;
  $('box-factura').hidden=false;
  $('fac-links').hidden=true;
  $('fac-resultado').textContent='';
  $('fac-proveedor').value=fac.proveedor||'';
  $('fac-fecha').max=today;
  $('fac-fecha').value=fac.fecha||today;
  $('fac-total').value=Number(fac.total||0).toFixed(2);
  if(fac.notas){$('fac-notas-ia').textContent='Nota de la IA: '+fac.notas;$('fac-notas-ia').hidden=false}
  else{$('fac-notas-ia').hidden=true}
  $('fac-tbody').replaceChildren();
  for(const it of fac.items)agregarFilaFactura(it);
  if(!fac.items.length)agregarFilaFactura();
  $('box-factura').scrollIntoView({behavior:'smooth',block:'nearest'});
 }

 $('fac-add-row').onclick=()=>agregarFilaFactura();
 $('fac-opt-gasto').onchange=()=>{$('fac-medio-wrap').hidden=!$('fac-opt-gasto').checked};

 function agregarFilaReceta(item={incluir:true,nombre:'',ingredienteId:'',cantidad:100,unidadBase:'g',notaOriginal:''}){
  const tr=document.createElement('tr');
  const tdUse=document.createElement('td');
  const chk=document.createElement('input');chk.type='checkbox';chk.className='r-use';chk.checked=item.incluir!==false;
  tdUse.append(chk);

  const tdNom=document.createElement('td');
  const inpNom=document.createElement('input');inpNom.type='text';inpNom.className='r-nom';inpNom.value=item.nombre||'';inpNom.placeholder='Ingrediente';
  const badge=document.createElement('span');badge.className='ia-badge '+(item.ingredienteId?'match':'nuevo');
  badge.textContent=item.ingredienteId?'En tu catálogo':'Se creará nuevo';
  tdNom.append(inpNom,badge);
  if(item.notaOriginal){
   const bConv=document.createElement('span');bConv.className='ia-badge conv';bConv.style.marginLeft='4px';
   bConv.textContent='Original: '+item.notaOriginal;
   tdNom.append(bConv);
  }

  const tdCat=document.createElement('td');
  const selCat=optionCatalogo(item.ingredienteId);selCat.className='r-cat';
  tdCat.append(selCat);

  const tdQty=document.createElement('td');
  const inpQty=document.createElement('input');inpQty.type='number';inpQty.className='r-qty';inpQty.step='0.01';inpQty.min='0.01';inpQty.value=item.cantidad||1;
  tdQty.append(inpQty);

  const tdUni=document.createElement('td');
  const selUni=document.createElement('select');selUni.className='r-uni';
  for(const u of ['g','ml','u'])selUni.append(new Option(u,u));
  selUni.value=['g','ml','u'].includes(item.unidadBase)?item.unidadBase:'g';
  selUni.disabled=Boolean(item.ingredienteId);
  tdUni.append(selUni);

  selCat.onchange=()=>{
   const matched=ingredientes.find(i=>i.id===selCat.value);
   badge.className='ia-badge '+(matched?'match':'nuevo');
   badge.textContent=matched?'En tu catálogo':'Se creará nuevo';
   if(matched){selUni.value=matched.unidad_base;selUni.disabled=true}
   else{selUni.disabled=false}
  };

  const tdDel=document.createElement('td');
  const btnDel=document.createElement('button');btnDel.type='button';btnDel.className='ia-btn chico';btnDel.textContent='✕';
  btnDel.onclick=()=>tr.remove();
  tdDel.append(btnDel);

  tr.append(tdUse,tdNom,tdCat,tdQty,tdUni,tdDel);
  $('rec-tbody').append(tr);
 }

 function mostrarReceta(rec,desdePestanaTextos=false){
  recetaActual=rec;
  if(desdePestanaTextos)switchTab('escaner');
  $('box-factura').hidden=true;
  $('box-receta').hidden=false;
  $('rec-links').hidden=true;
  $('rec-resultado').textContent='';
  $('rec-nombre').value=rec.nombre||'';
  $('rec-categoria').value=rec.categoria||'Pastelería';
  $('rec-porciones').value=rec.porciones||12;
  $('rec-minutos').value=rec.minutos||60;
  $('rec-molde').value=rec.molde||'';
  $('rec-procedimiento').value=rec.procedimiento||'';
  $('rec-tbody').replaceChildren();
  for(const it of rec.ingredientes)agregarFilaReceta(it);
  if(!rec.ingredientes.length)agregarFilaReceta();
  $('box-receta').scrollIntoView({behavior:'smooth',block:'nearest'});
 }

 $('rec-add-row').onclick=()=>agregarFilaReceta();

 $('btn-analizar-foto').onclick=async()=>{
  if(!fotoData||busy||!planOk)return;
  busy=true;setButtonsEnabled();
  $('scan-estado').className='ia-status';
  $('scan-estado').textContent=scanMode==='factura'?'Leyendo factura y comparando con tus ingredientes…':'Leyendo receta y convirtiendo medidas…';
  $('box-factura').hidden=true;$('box-receta').hidden=true;
  try{
   const data=await llamarIA({
    task:'imagen',
    scanMode,
    text:$('scan-nota').value.trim(),
    mime:fotoMime,
    photo:fotoData,
    existingIngredients:ingredientes.map(i=>i.nombre)
   });
   if(scanMode==='factura'){
    const fac=normalizarFacturaEscaneada(data.structured||data.answer,ingredientes,today);
    if(!fac)throw Error('La IA no pudo reconocer productos claros en la imagen. Probá con una foto más nítida o iluminada.');
    mostrarFactura(fac);
    $('scan-estado').className='ia-status ok';
    $('scan-estado').textContent=`Se detectaron ${fac.items.length} producto${fac.items.length===1?'':'s'}. Revisalos y tocá «Guardar en mi taller».`;
   }else{
    const rec=normalizarRecetaEscaneada(data.structured||data.answer,ingredientes);
    if(!rec)throw Error('No se pudo leer la receta con claridad. Probá acercando un poco más la foto.');
    mostrarReceta(rec,false);
    $('scan-estado').className='ia-status ok';
    $('scan-estado').textContent=`Receta leída (${rec.ingredientes.length} ingredientes). Revisala y tocá «Guardar directo en Recetario».`;
   }
  }catch(err){
   $('scan-estado').className='ia-status err';
   $('scan-estado').textContent=err.message;
  }finally{busy=false;await actualizarPlan()}
 };

 // Guardar factura revisada -> Ingredientes + Finanzas + (opcional) Stock
 $('btn-aplicar-factura').onclick=async()=>{
  if(busy)return;
  const aplicarInsumos=$('fac-opt-insumos').checked;
  const aplicarGasto=$('fac-opt-gasto').checked;
  const aplicarStock=invActivo&&$('fac-opt-stock').checked;
  if(!aplicarInsumos&&!aplicarGasto&&!aplicarStock){
   $('fac-resultado').className='ia-status err';
   $('fac-resultado').textContent='Marcá al menos una acción para guardar.';return;
  }
  const filas=[];
  for(const tr of $('fac-tbody').children){
   if(!tr.querySelector('.f-use').checked)continue;
   const nombre=tr.querySelector('.f-nom').value.trim();
   const ingredienteId=tr.querySelector('.f-cat').value;
   const cantidad=Number(tr.querySelector('.f-qty').value);
   const unidad=tr.querySelector('.f-uni').value;
   const precio=Number(tr.querySelector('.f-precio').value);
   if(!nombre||!(cantidad>0)||!(precio>=0))continue;
   filas.push({nombre,ingredienteId,cantidad,unidad,precio});
  }
  const proveedor=$('fac-proveedor').value.trim();
  const fecha=$('fac-fecha').value||today;
  const total=Number($('fac-total').value)||filas.reduce((s,f)=>s+f.precio,0);
  if(aplicarInsumos&&!filas.length){
   $('fac-resultado').className='ia-status err';
   $('fac-resultado').textContent='Marcá al menos una fila válida para cargar en Ingredientes.';return;
  }
  busy=true;$('btn-aplicar-factura').disabled=true;
  $('fac-resultado').className='ia-status';
  $('fac-resultado').textContent='Guardando en tu taller…';
  try{
   let actualizados=0,creados=0,stockSumado=0;
   if(aplicarInsumos||aplicarStock){
    for(const f of filas){
     const base=presentacionABase(f.cantidad,f.unidad);
     let targetId=f.ingredienteId;
     if(aplicarInsumos){
      const fields={
       nombre:f.nombre,
       unidad_base:base.unidad_base,
       cantidad_presentacion:base.cantidad_presentacion.toFixed(6),
       precio_presentacion:f.precio.toFixed(2)
      };
      if(targetId){
       const {error}=await db.from('ingredientes').update(fields).eq('id',targetId).select('id').single();
       if(error)throw error;
       actualizados++;
      }else{
       const {data:ins,error}=await db.from('ingredientes').insert({...fields,clave:crypto.randomUUID()}).select('id').single();
       if(error)throw error;
       targetId=ins.id;creados++;
      }
     }
     if(aplicarStock&&targetId){
      const {error}=await safe(db.rpc('inventario_registrar_dc',{
       operacion:crypto.randomUUID(),
       insumo:targetId,
       tipo_mov:'entrada',
       qty:base.cantidad_presentacion,
       fecha_mov:fecha,
       detalle:'Factura IA'+(proveedor?' · '+proveedor:''),
       nuevo_precio:f.precio>0?Number(f.precio.toFixed(2)):null
      }));
      if(!error)stockSumado++;
     }
    }
   }
   let gastoOk=false;
   if(aplicarGasto&&total>0){
    const desc=('Compra factura'+(proveedor?' · '+proveedor:'')).slice(0,200);
    const {error}=await db.from('gastos_dc').insert({
     id:crypto.randomUUID(),
     fecha:fecha>today?today:fecha,
     descripcion:desc,
     categoria:'compra_insumos',
     importe:total.toFixed(2),
     medio:$('fac-medio').value||'Transferencia',
     notas:filas.slice(0,8).map(x=>x.nombre).join(', ').slice(0,290)
    });
    if(error)throw error;
    gastoOk=true;
   }
   const partes=[];
   if(actualizados)partes.push(`${actualizados} precio${actualizados===1?'':'s'} actualizado${actualizados===1?'':'s'}`);
   if(creados)partes.push(`${creados} ingrediente${creados===1?'':'s'} nuevo${creados===1?'':'s'}`);
   if(gastoOk)partes.push(`gasto de ${pesos(Math.round(total*100))} registrado en Finanzas`);
   if(stockSumado)partes.push(`${stockSumado} entrada${stockSumado===1?'':'s'} en Inventario`);
   $('fac-resultado').className='ia-status ok';
   $('fac-resultado').textContent='¡Listo! '+partes.join(' · ')+'.';
   $('fac-links').hidden=false;
   await cargarDatosTaller();
  }catch(err){
   $('fac-resultado').className='ia-status err';
   $('fac-resultado').textContent='No se pudo guardar completo: '+(err?.message||'revisá la conexión.');
  }finally{busy=false;$('btn-aplicar-factura').disabled=false;setButtonsEnabled()}
 };

 // Guardar receta revisada -> Crea ingredientes faltantes + guardar_ficha_studio
 $('btn-guardar-receta').onclick=async()=>{
  if(busy)return;
  const titulo=$('rec-nombre').value.trim();
  if(!titulo){$('rec-resultado').className='ia-status err';$('rec-resultado').textContent='Ingresá el nombre de la receta.';return}
  const filas=[];
  for(const tr of $('rec-tbody').children){
   if(!tr.querySelector('.r-use').checked)continue;
   const nombre=tr.querySelector('.r-nom').value.trim();
   const ingredienteId=tr.querySelector('.r-cat').value;
   const cantidad=Number(tr.querySelector('.r-qty').value);
   const unidadBase=tr.querySelector('.r-uni').value||'g';
   if(!nombre||!(cantidad>0))continue;
   filas.push({nombre,ingredienteId,cantidad,unidadBase});
  }
  if(!filas.length){$('rec-resultado').className='ia-status err';$('rec-resultado').textContent='Dejá al menos un ingrediente marcado con cantidad mayor a 0.';return}

  const sinPrecio=filas.filter(f=>{
   const ex=f.ingredienteId?ingredientes.find(i=>i.id===f.ingredienteId):null;
   return !(Number(ex?.precio_presentacion||0)>0);
  }).length;
  if(sinPrecio&&!confirm(`Estás cargando recetas sin agregarles precio (${sinPrecio} ingrediente${sinPrecio===1?'':'s'} sin precio). ¿Querés confirmar?`))return;

  busy=true;$('btn-guardar-receta').disabled=true;
  $('rec-resultado').className='ia-status';
  $('rec-resultado').textContent='Guardando receta en tu Recetario…';
  try{
   const byId=new Map();
   let nuevosIng=0;
   for(const f of filas){
    let id=f.ingredienteId;
    if(!id){
     // Evitar duplicar si el mismo ingrediente aparece dos veces en la receta
     const matchLocal=emparejarIngrediente(f.nombre,'',ingredientes);
     if(matchLocal&&matchLocal.unidad_base===f.unidadBase){
      id=matchLocal.id;
     }else{
      const pres=f.unidadBase==='u'?1:1000;
      const {data:ins,error}=await db.from('ingredientes').insert({
       nombre:f.nombre,
       unidad_base:f.unidadBase,
       cantidad_presentacion:pres.toFixed(6),
       precio_presentacion:'0.00',
       clave:crypto.randomUUID()
      }).select('id,nombre,unidad_base,cantidad_presentacion,precio_presentacion').single();
      if(error)throw error;
      id=ins.id;ingredientes.push(ins);nuevosIng++;
     }
    }
    byId.set(id,(byId.get(id)||0)+f.cantidad);
   }
   const componentes=Array.from(byId.entries()).map(([id,cantidad])=>({id,cantidad:Number(cantidad.toFixed(4))}));
   const datos={
    categoria:$('rec-categoria').value.trim()||'Pastelería',
    procedimiento:$('rec-procedimiento').value.trim(),
    minutos:Number($('rec-minutos').value)||null,
    porciones_lote:Number($('rec-porciones').value)||null,
    merma:0,
    tecnica:{
     molde:$('rec-molde').value.trim(),
     horneado:'',hora:0,labor:0,indirectos:0,envase:0,margen:60
    }
   };
   const {error}=await db.rpc('guardar_ficha_studio',{ficha:null,titulo,componentes,partes:[],datos});
   if(error)throw error;
   $('rec-resultado').className='ia-status ok';
   $('rec-resultado').textContent=`¡Receta «${titulo}» guardada en tu Recetario!`+(nuevosIng?` Se crearon ${nuevosIng} ingrediente${nuevosIng===1?'':'s'} nuevo${nuevosIng===1?'':'s'} (acordate de ponerles precio).`:'');
   $('rec-links').hidden=false;
   await cargarDatosTaller();
  }catch(err){
   $('rec-resultado').className='ia-status err';
   $('rec-resultado').textContent='No se pudo guardar la receta: '+(err?.message||'revisá la conexión.');
  }finally{busy=false;$('btn-guardar-receta').disabled=false;setButtonsEnabled()}
 };

 $('btn-copiar-receta').onclick=async()=>{
  const lines=[
   $('rec-nombre').value.trim(),
   'Porciones: '+($('rec-porciones').value||'—')+' · Tiempo: '+($('rec-minutos').value||'—')+' min',
   '',
   'Ingredientes:',
   ...Array.from($('rec-tbody').children).map(tr=>`- ${tr.querySelector('.r-qty').value} ${tr.querySelector('.r-uni').value} ${tr.querySelector('.r-nom').value}`),
   '',
   'Procedimiento:',
   $('rec-procedimiento').value.trim()
  ].join('\n');
  try{await navigator.clipboard.writeText(lines);$('rec-resultado').className='ia-status ok';$('rec-resultado').textContent='Receta copiada.'}
  catch{$('rec-resultado').textContent='No se pudo copiar automáticamente.'}
 };

 // ---- PESTAÑA 2: ASESOR CONECTADO ----
 function addBubble(text,role){
  const div=document.createElement('div');
  div.className='ia-bubble '+role;
  div.textContent=text;
  $('chat-log').append(div);
  $('chat-log').scrollTop=$('chat-log').scrollHeight;
 }

 async function enviarChat(texto){
  const q=texto.trim();
  if(!q||busy||!planOk)return;
  busy=true;setButtonsEnabled();
  addBubble(q,'user');
  $('chat-input').value='';
  $('chat-estado').className='ia-status';
  $('chat-estado').textContent='Pensando con tus datos…';
  try{
   const body={task:'asesor',text:q,history:chatHistory};
   if($('chk-contexto').checked){
    if(totalesCobros)body.totals=totalesCobros;
    if(ctxTaller)body.contexto=ctxTaller;
   }
   const data=await llamarIA(body);
   addBubble(data.answer,'bot');
   chatHistory=(chatHistory+'\nUsuario: '+q+'\nAsesor: '+data.answer).slice(-3500);
   $('chat-estado').textContent='';
  }catch(err){
   addBubble('No pude responder: '+err.message,'bot');
   $('chat-estado').className='ia-status err';
   $('chat-estado').textContent=err.message;
  }finally{busy=false;await actualizarPlan()}
 }

 $('chat-form').onsubmit=e=>{e.preventDefault();enviarChat($('chat-input').value)};
 $('chat-input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();enviarChat($('chat-input').value)}};
 for(const chip of document.querySelectorAll('.ia-chip'))chip.onclick=()=>enviarChat(chip.dataset.q);
 $('btn-chat-limpiar').onclick=()=>{
  chatHistory='';
  $('chat-log').replaceChildren();
  addBubble('Charla reiniciada. Preguntame sobre tus pedidos, cobros, gastos o compras del taller.','bot');
 };

 // ---- PESTAÑA 3: WHATSAPP A PRESUPUESTO ----
 $('form-wa').onsubmit=async e=>{
  e.preventDefault();
  const txt=$('wa-texto').value.trim();
  if(!txt||busy||!planOk)return;
  busy=true;setButtonsEnabled();
  $('wa-estado').className='ia-status';$('wa-estado').textContent='Extrayendo borrador…';
  $('wa-box').hidden=true;
  try{
   const data=await llamarIA({task:'whatsapp',text:txt});
   $('wa-resultado').value=data.answer;
   $('wa-box').hidden=false;
   $('wa-estado').className='ia-status ok';
   $('wa-estado').textContent='Borrador listo. Revisalo y abrilo en Nuevo presupuesto.';
  }catch(err){$('wa-estado').className='ia-status err';$('wa-estado').textContent=err.message}
  finally{busy=false;await actualizarPlan()}
 };

 $('btn-wa-abrir').onclick=async()=>{
  const {data:{user}}=await db.auth.getUser();
  if(!user){$('wa-estado').textContent='Volvé a iniciar sesión.';return}
  sessionStorage.setItem('dc-borrador-'+user.id,JSON.stringify({task:'whatsapp',text:$('wa-resultado').value,expires:Date.now()+300000}));
  location.assign('nuevo-presupuesto.html?ia=whatsapp');
 };

 $('btn-wa-copiar').onclick=async()=>{
  try{await navigator.clipboard.writeText($('wa-resultado').value);$('wa-estado').textContent='Borrador copiado.'}
  catch{$('wa-resultado').select()}
 };

 // ---- PESTAÑA 4: TEXTO A RECETA Y REDES ----
 function setTxtMode(m){
  txtMode=m;
  $('btn-txt-receta').setAttribute('aria-pressed',String(m==='receta'));
  $('btn-txt-redes').setAttribute('aria-pressed',String(m==='redes'));
  $('txt-label').textContent=m==='receta'?'Pegá los ingredientes y pasos de la receta':'Indicá producto, ocasión y red (Instagram o WhatsApp)';
  $('txt-input').placeholder=m==='receta'
   ?'Ej: Bizcochuelo 20cm: 4 huevos, 120g azúcar, 120g harina 0000…'
   :'Ej: Chocotorta artesanal para el Día de la Madre, publicación para Instagram con tono cercano';
  $('txt-redes-box').hidden=true;$('txt-estado').textContent='';
 }
 $('btn-txt-receta').onclick=()=>setTxtMode('receta');
 $('btn-txt-redes').onclick=()=>setTxtMode('redes');

 $('form-txt').onsubmit=async e=>{
  e.preventDefault();
  const txt=$('txt-input').value.trim();
  if(!txt||busy||!planOk)return;
  busy=true;setButtonsEnabled();
  $('txt-estado').className='ia-status';
  $('txt-estado').textContent=txtMode==='receta'?'Estructurando receta…':'Redactando texto comercial…';
  $('txt-redes-box').hidden=true;
  try{
   if(txtMode==='receta'){
    const data=await llamarIA({task:'receta',scanMode:'receta',text:txt,existingIngredients:ingredientes.map(i=>i.nombre)});
    const rec=normalizarRecetaEscaneada(data.structured||data.answer,ingredientes);
    if(!rec)throw Error('No se pudo estructurar la receta. Probá pegando ingredientes y cantidades.');
    $('txt-estado').textContent='';
    mostrarReceta(rec,true);
    $('scan-estado').className='ia-status ok';
    $('scan-estado').textContent='Receta estructurada desde tu texto. Revisala y guardala en el Recetario.';
   }else{
    const data=await llamarIA({task:'redes',text:txt});
    $('txt-redes-out').value=data.answer;
    $('txt-redes-box').hidden=false;
    $('txt-estado').className='ia-status ok';$('txt-estado').textContent='Texto generado.';
   }
  }catch(err){$('txt-estado').className='ia-status err';$('txt-estado').textContent=err.message}
  finally{busy=false;await actualizarPlan()}
 };

 $('btn-txt-copiar').onclick=async()=>{
  try{await navigator.clipboard.writeText($('txt-redes-out').value);$('txt-estado').textContent='Texto copiado.'}
  catch{$('txt-redes-out').select()}
 };

 await Promise.all([actualizarPlan(),cargarDatosTaller()]);
},{once:true});
