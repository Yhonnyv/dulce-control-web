import {hoyAR,pesos} from './stock.js';

export const MEDIOS_VENTA=['Efectivo','Transferencia','Mercado Pago','Tarjeta','Otro'];

function aCents(v){
 const raw=String(v??'').trim().replace(',','.');
 if(!raw)return 0;
 if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return NaN;
 const c=Math.round(Number(raw)*100+1e-8);
 return Number.isSafeInteger(c)?c:NaN;
}

export function calcularResumenVenta({
 modo='receta',
 precioVenta='',
 costoRecetas=0,
 costoMateriales=0,
 costoManual='',
 packagingExtra='',
 completarDespues=false
}={}){
 const totalCents=aCents(precioVenta);
 const validTotal=Number.isFinite(totalCents)&&totalCents>0;
 const manualCents=aCents(costoManual);
 const extraCents=aCents(packagingExtra);
 const recCents=Math.round((Number(costoRecetas)||0)*100+1e-8);
 const matCents=Math.round((Number(costoMateriales)||0)*100+1e-8);

 if(completarDespues){
  return {
   costoTotalCents:0,
   totalCents:validTotal?totalCents:0,
   gananciaCents:null,
   gananciaTexto:'Costo pendiente',
   costoPendiente:true
  };
 }

 const baseRec=modo==='libre'
  ?(Number.isFinite(manualCents)?manualCents:0)
  :(recCents+(Number.isFinite(manualCents)?manualCents:0));
 const baseMat=matCents+(Number.isFinite(extraCents)?extraCents:0);
 const costoTotalCents=Math.max(0,baseRec+baseMat);

 if(!validTotal){
  return {
   costoTotalCents,
   totalCents:0,
   gananciaCents:null,
   gananciaTexto:costoTotalCents>0?'Ingresá el precio de venta':'Costo pendiente',
   costoPendiente:costoTotalCents===0
  };
 }

 const gananciaCents=totalCents-costoTotalCents;
 return {
  costoTotalCents,
  totalCents,
  gananciaCents,
  gananciaTexto:pesos(gananciaCents),
  costoPendiente:false
 };
}

export function validarVentaRapida({
 modo='receta',
 producto='',
 precioVenta='',
 fecha='',
 medio='Efectivo',
 clienteId=null,
 lineas=[],
 costoManual='',
 packagingExtra='',
 completarDespues=false,
 notas='',
 hoy=hoyAR()
}={}){
 if(modo!=='receta'&&modo!=='libre')throw Error('Modo de venta inválido.');
 const nombre=String(producto||'').trim();
 if(!nombre||nombre.length>200)throw Error('Indicá el nombre del producto vendido.');
 const precioCents=aCents(precioVenta);
 if(!Number.isFinite(precioCents)||precioCents<=0)throw Error('Ingresá un precio de venta mayor a cero (hasta dos decimales).');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha||''))||fecha>hoy)throw Error('Usá una fecha de venta válida que no sea futura.');
 if(!MEDIOS_VENTA.includes(medio))throw Error('Elegí un medio de pago válido.');

 let costoManualVal=null;
 if(!completarDespues&&String(costoManual??'').trim()!==''){
  const c=aCents(costoManual);
  if(!Number.isFinite(c)||c<0)throw Error('Ingresá un costo válido (hasta dos decimales).');
  costoManualVal=c/100;
 }
 let extraVal=0;
 if(!completarDespues&&String(packagingExtra??'').trim()!==''){
  const c=aCents(packagingExtra);
  if(!Number.isFinite(c)||c<0)throw Error('Ingresá un importe válido para packaging y extras.');
  extraVal=c/100;
 }

 const lineasLimpias=(Array.isArray(lineas)?lineas:[])
  .filter(l=>l&&(l.tipo==='receta'||l.tipo==='material')&&l.id&&Number(l.cantidad)>0)
  .map(l=>({tipo:l.tipo,id:l.id,cantidad:Number(l.cantidad)}));

 return {
  modo,
  producto:nombre,
  precio_venta:precioCents/100,
  fecha,
  medio,
  cliente_id:clienteId||null,
  lineas:lineasLimpias,
  costo_manual:costoManualVal,
  packaging_extra:extraVal,
  completar_despues:Boolean(completarDespues),
  notas:String(notas||'').trim().slice(0,240)
 };
}

export async function registrarVentaRapida(db,params,operacionId=crypto.randomUUID()){
 const clean=validarVentaRapida(params);
 const {data,error}=await db.rpc('registrar_venta_rapida_dc',{
  operacion_id:operacionId,
  ...clean
 });
 if(error)throw Error(error.message||'No se pudo guardar la venta rápida.');
 return data;
}

export async function completarCostoVentaRapida(db,origen,costoRecetas,costoMateriales=0){
 if(!origen)throw Error('Venta inválida.');
 const rCents=aCents(costoRecetas);
 const mCents=aCents(costoMateriales);
 if(!Number.isFinite(rCents)||rCents<0||!Number.isFinite(mCents)||mCents<0){
  throw Error('Ingresá costos válidos (hasta dos decimales).');
 }
 const {data,error}=await db.rpc('completar_costo_venta_rapida_dc',{
  origen,
  costo_recetas:rCents/100,
  costo_materiales:mCents/100
 });
 if(error)throw Error(error.message||'No se pudo guardar el costo.');
 return data;
}

const pesoReceta=item=>item?.tecnica?.por_gramo&&Number(item?.tecnica?.peso_total_g)>0?Number(item.tecnica.peso_total_g):0;

let cachedDialog=null;

export async function abrirVentaRapida(db,{onSaved}={}){
 if(typeof document==='undefined')return;
 let dialog=cachedDialog||document.getElementById('modal-venta-rapida');
 if(!dialog){
  dialog=document.createElement('dialog');
  dialog.id='modal-venta-rapida';
  dialog.className='vr-modal';
  dialog.setAttribute('aria-labelledby','vr-titulo');
  dialog.innerHTML=`
   <div class="vr-head">
    <h2 id="vr-titulo">Venta rápida</h2>
    <button type="button" id="vr-cerrar" class="vr-x" aria-label="Cerrar">×</button>
   </div>
   <p id="vr-sub" class="vr-sub">Sin cliente · Entregada y cobrada</p>
   <div class="vr-tabs" role="tablist" aria-label="Tipo de venta">
    <button type="button" role="tab" data-vr-modo="receta" aria-selected="true">Receta / preparación</button>
    <button type="button" role="tab" data-vr-modo="libre" aria-selected="false">Producto libre</button>
   </div>
   <form id="vr-form" class="vr-form">
    <div id="vr-bloque-receta" class="vr-bloque">
     <label>AGREGAR PREPARACIÓN
      <div class="vr-add-row">
       <select id="vr-sel-receta"></select>
       <button type="button" id="vr-add-receta" class="vr-btn-sec">+ Sumar</button>
      </div>
     </label>
     <ul id="vr-lista-recetas" class="vr-items" hidden></ul>
    </div>
    <label>PRODUCTO *
     <input id="vr-producto" required maxlength="200" placeholder="Ej: Torta Oreo 22 cm">
    </label>
    <div id="vr-bloque-costo-libre" hidden>
     <label>COSTO DEL PRODUCTO (ARS, opcional)
      <input id="vr-costo-libre" type="number" min="0" step="0.01" placeholder="Ej: 4500">
     </label>
    </div>
    <button type="button" id="vr-toggle-pack" class="vr-toggle-pack" aria-expanded="false">+ Packaging y extras</button>
    <div id="vr-bloque-pack" class="vr-pack-box" hidden>
     <label>MATERIAL DE TU CATÁLOGO
      <div class="vr-add-row">
       <select id="vr-sel-material"></select>
       <button type="button" id="vr-add-material" class="vr-btn-sec">+ Sumar</button>
      </div>
     </label>
     <ul id="vr-lista-materiales" class="vr-items" hidden></ul>
     <label>EXTRAS / PACKAGING LIBRE (ARS)
      <input id="vr-pack-extra" type="number" min="0" step="0.01" placeholder="0,00">
     </label>
     <label>CLIENTE (opcional)
      <select id="vr-cliente"><option value="">Sin cliente (Venta mostrador)</option></select>
     </label>
     <label>NOTA BREVE (opcional)
      <input id="vr-notas" maxlength="240" placeholder="Ej: Feria domingo, porción suelta">
     </label>
    </div>
    <label class="vr-check">
     <input type="checkbox" id="vr-completar-despues">
     <span>Completar costo después</span>
    </label>
    <div class="vr-grid-2">
     <label>PRECIO DE VENTA *
      <input id="vr-precio" type="number" min="0.01" step="0.01" required placeholder="0,00">
     </label>
     <label>MEDIO DE PAGO *
      <select id="vr-medio"></select>
     </label>
    </div>
    <label>FECHA DE VENTA *
     <input id="vr-fecha" type="date" required>
    </label>
    <div class="vr-resumen" aria-live="polite">
     <div><span>Costo total</span><strong id="vr-out-costo">$ 0,00</strong></div>
     <div class="vr-res-total"><span>Total</span><strong id="vr-out-total">$ 0,00</strong></div>
     <div><span>Ganancia estimada</span><strong id="vr-out-ganancia" class="vr-pend">Costo pendiente</strong></div>
    </div>
    <p id="vr-error" class="vr-error" role="status"></p>
    <div class="vr-pie">
     <button type="button" id="vr-cancelar" class="vr-btn-cancel">Cancelar</button>
     <button type="submit" id="vr-guardar" class="vr-btn-save">⚡ Guardar venta</button>
    </div>
   </form>
  `;
  document.body.append(dialog);
  cachedDialog=dialog;
  import('./fechas.js').then(m=>m.mejorarFechas(dialog)).catch(()=>{});
 }

 const $=sel=>dialog.querySelector(sel);
 const today=hoyAR();
 let modo='receta',busy=false,opId=crypto.randomUUID(),calcRev=0;
 let recetas=[],materiales=[],clientes=[];
 let selRecetas=[],selMateriales=[];
 let calcRecetas=0,calcMateriales=0;

 $('#vr-medio').replaceChildren(...MEDIOS_VENTA.map(m=>new Option(m,m)));
 $('#vr-fecha').max=today;
 $('#vr-fecha').value=today;
 $('#vr-fecha').dispatchEvent(new Event('change',{bubbles:true}));
 $('#vr-form').reset();
 $('#vr-fecha').value=today;
 $('#vr-fecha').dispatchEvent(new Event('change',{bubbles:true}));
 $('#vr-medio').value='Efectivo';
 $('#vr-error').textContent='';
 $('#vr-bloque-pack').hidden=true;
 $('#vr-toggle-pack').setAttribute('aria-expanded','false');
 $('#vr-toggle-pack').textContent='+ Packaging y extras';
 $('#vr-guardar').disabled=false;

 function updateSubtitle(){
  const cli=clientes.find(c=>c.id===$('#vr-cliente').value);
  $('#vr-sub').textContent=(cli?cli.nombre:'Sin cliente')+' · Entregada y cobrada';
 }

 function paintSummary(){
  const r=calcularResumenVenta({
   modo,
   precioVenta:$('#vr-precio').value,
   costoRecetas:calcRecetas,
   costoMateriales:calcMateriales,
   costoManual:modo==='libre'?$('#vr-costo-libre').value:'',
   packagingExtra:$('#vr-pack-extra').value,
   completarDespues:$('#vr-completar-despues').checked
  });
  $('#vr-out-costo').textContent=pesos(r.costoTotalCents);
  $('#vr-out-total').textContent=pesos(r.totalCents);
  const gEl=$('#vr-out-ganancia');
  gEl.textContent=r.gananciaTexto;
  gEl.className=r.gananciaCents===null?'vr-pend':(r.gananciaCents>=0?'vr-pos':'vr-neg');
 }

 async function recalcLines(){
  const rev=++calcRev;
  const all=[
   ...(modo==='receta'?selRecetas.map(r=>({tipo:'receta',id:r.id,cantidad:r.cantidad})):[]),
   ...selMateriales.map(m=>({tipo:'material',id:m.id,cantidad:m.cantidad}))
  ];
  if(!all.length){
   calcRecetas=0;calcMateriales=0;paintSummary();return;
  }
  try{
   const {data,error}=await db.rpc('calcular_cotizacion',{lineas:all,factor:1,trabajo:0,porciones:1});
   if(rev!==calcRev)return;
   if(error)throw error;
   calcRecetas=Number(data?.recetas)||0;
   calcMateriales=Number(data?.materiales)||0;
  }catch{
   if(rev!==calcRev)return;
   calcRecetas=0;calcMateriales=0;
  }
  paintSummary();
 }

 function renderItems(ul,list,onChange){
  ul.replaceChildren();
  ul.hidden=!list.length;
  list.forEach((item,idx)=>{
   const li=document.createElement('li');
   const name=document.createElement('span');
   name.textContent=item.nombre+(item.perGram?' (g)':'');
   const qty=document.createElement('input');
   qty.type='number';qty.min='0.000001';qty.step='any';qty.value=String(item.cantidad);
   qty.setAttribute('aria-label','Cantidad de '+item.nombre);
   qty.oninput=()=>{
    const n=Number(qty.value);
    if(Number.isFinite(n)&&n>0){item.cantidad=n;onChange()}
   };
   const rm=document.createElement('button');
   rm.type='button';rm.className='vr-rm';rm.textContent='×';
   rm.setAttribute('aria-label','Quitar '+item.nombre);
   rm.onclick=()=>{list.splice(idx,1);renderItems(ul,list,onChange);onChange()};
   li.append(name,qty,rm);
   ul.append(li);
  });
 }

 function setModo(next){
  modo=next;
  for(const b of dialog.querySelectorAll('[data-vr-modo]')){
   b.setAttribute('aria-selected',String(b.dataset.vrModo===modo));
  }
  $('#vr-bloque-receta').hidden=modo!=='receta';
  $('#vr-bloque-costo-libre').hidden=modo!=='libre'||$('#vr-completar-despues').checked;
  recalcLines();
 }

 for(const b of dialog.querySelectorAll('[data-vr-modo]')){
  b.onclick=()=>setModo(b.dataset.vrModo);
 }

 $('#vr-toggle-pack').onclick=()=>{
  const box=$('#vr-bloque-pack');
  const open=box.hidden;
  box.hidden=!open;
  $('#vr-toggle-pack').setAttribute('aria-expanded',String(open));
  $('#vr-toggle-pack').textContent=open?'− Ocultar packaging y extras':'+ Packaging y extras';
 };

 $('#vr-completar-despues').onchange=()=>{
  $('#vr-bloque-costo-libre').hidden=modo!=='libre'||$('#vr-completar-despues').checked;
  paintSummary();
 };

 $('#vr-cliente').onchange=updateSubtitle;
 $('#vr-precio').oninput=paintSummary;
 $('#vr-costo-libre').oninput=paintSummary;
 $('#vr-pack-extra').oninput=paintSummary;

 function addSelectedRecipe(){
  const id=$('#vr-sel-receta').value;
  const r=recetas.find(x=>x.id===id);
  if(!r)return;
  const peso=pesoReceta(r);
  const existing=selRecetas.find(x=>x.id===id);
  const defQty=peso>0?Math.min(100,peso):1;
  if(existing){
   existing.cantidad=Math.round((existing.cantidad+defQty)*1e6)/1e6;
  }else{
   selRecetas.push({id:r.id,nombre:r.nombre,cantidad:defQty,perGram:peso>0});
  }
  if(!$('#vr-producto').value.trim())$('#vr-producto').value=r.nombre;
  $('#vr-sel-receta').value='';
  renderItems($('#vr-lista-recetas'),selRecetas,recalcLines);
  recalcLines();
 }

 $('#vr-add-receta').onclick=addSelectedRecipe;
 $('#vr-sel-receta').onchange=()=>{if($('#vr-sel-receta').value)addSelectedRecipe()};

 $('#vr-add-material').onclick=()=>{
  const id=$('#vr-sel-material').value;
  const m=materiales.find(x=>x.id===id);
  if(!m)return;
  const existing=selMateriales.find(x=>x.id===id);
  if(existing)existing.cantidad=Math.round((existing.cantidad+1)*1e6)/1e6;
  else selMateriales.push({id:m.id,nombre:m.nombre,cantidad:1,perGram:false});
  $('#vr-sel-material').value='';
  renderItems($('#vr-lista-materiales'),selMateriales,recalcLines);
  recalcLines();
 };

 $('#vr-cerrar').onclick=()=>dialog.close();
 $('#vr-cancelar').onclick=()=>dialog.close();

 $('#vr-form').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  busy=true;
  $('#vr-guardar').disabled=true;
  $('#vr-error').textContent='Guardando venta…';
  try{
   const lineas=[
    ...(modo==='receta'?selRecetas.map(r=>({tipo:'receta',id:r.id,cantidad:r.cantidad})):[]),
    ...selMateriales.map(m=>({tipo:'material',id:m.id,cantidad:m.cantidad}))
   ];
   const res=await registrarVentaRapida(db,{
    modo,
    producto:$('#vr-producto').value,
    precioVenta:$('#vr-precio').value,
    fecha:$('#vr-fecha').value,
    medio:$('#vr-medio').value,
    clienteId:$('#vr-cliente').value||null,
    lineas,
    costoManual:modo==='libre'?$('#vr-costo-libre').value:'',
    packagingExtra:$('#vr-pack-extra').value,
    completarDespues:$('#vr-completar-despues').checked,
    notas:$('#vr-notas').value,
    hoy:today
   },opId);
   dialog.close();
   if(typeof onSaved==='function')await onSaved(res);
  }catch(err){
   $('#vr-error').textContent=err.message||'No se pudo guardar la venta rápida.';
   $('#vr-guardar').disabled=false;
  }finally{busy=false}
 };

 setModo('receta');
 renderItems($('#vr-lista-recetas'),selRecetas,recalcLines);
 renderItems($('#vr-lista-materiales'),selMateriales,recalcLines);
 updateSubtitle();
 paintSummary();
 if(!dialog.open)dialog.showModal();

 // Carga catálogos en segundo plano al abrir
 try{
  const [recRes,matRes,cliRes]=await Promise.all([
   db.from('recetas').select('id,nombre,tecnica').eq('archivado',false).order('nombre'),
   db.from('materiales').select('id,nombre,unidad,precio_unitario').eq('archivado',false).order('nombre'),
   db.from('clientes').select('id,nombre').eq('archivado',false).order('nombre')
  ]);
  recetas=recRes.data||[];
  materiales=matRes.data||[];
  clientes=cliRes.data||[];
  $('#vr-sel-receta').replaceChildren(
   new Option(recetas.length?'Elegí una preparación':'Sin recetas cargadas',''),
   ...recetas.map(r=>{
    const p=pesoReceta(r);
    return new Option(p>0?r.nombre+' (por g · lote '+p.toLocaleString('es-AR',{maximumFractionDigits:2})+' g)':r.nombre,r.id);
   })
  );
  $('#vr-sel-material').replaceChildren(
   new Option(materiales.length?'Elegí un material / envase':'Sin materiales cargados',''),
   ...materiales.map(m=>new Option(m.nombre,m.id))
  );
  $('#vr-cliente').replaceChildren(
   new Option('Sin cliente (Venta mostrador)',''),
   ...clientes.map(c=>new Option(c.nombre,c.id))
  );
 }catch{
  $('#vr-error').textContent='No se pudieron cargar los catálogos; podés usar «Producto libre».';
 }
}
