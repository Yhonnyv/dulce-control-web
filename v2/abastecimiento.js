import {hoyAR,fechaAR,pesos,formatearCantidad} from './stock.js';

export const ETAPAS_EXCLUIDAS=new Set(['Entregado','Cancelado']);

export function sumarDias(iso,dias){
 const [y,m,d]=iso.split('-').map(Number);
 const dt=new Date(Date.UTC(y,m-1,d+dias));
 return dt.toISOString().slice(0,10);
}

export function expandirReceta(recetaId,multiplicador,recetasMap,lineasMap,ruta=new Set()){
 const acc=new Map();
 if(!recetaId||!(multiplicador>0)||ruta.has(recetaId)||ruta.size>=5)return acc;
 const receta=recetasMap.get(recetaId);
 if(!receta)return acc;
 const siguiente=new Set(ruta);
 siguiente.add(recetaId);
 for(const item of lineasMap.get(recetaId)||[]){
  const qty=Number(item.cantidad_base)*multiplicador;
  if(qty>0)acc.set(item.ingrediente_id,(acc.get(item.ingrediente_id)||0)+qty);
 }
 for(const sub of receta.subrecetas||[]){
  let subFactor=Number(sub.cantidad);
  if(sub.unidad==='g'){
   const sr=recetasMap.get(sub.id);
   const peso=Number(sr?.tecnica?.peso_total_g)||0;
   subFactor=peso>0?subFactor/peso:0;
  }
  const factor=subFactor*multiplicador;
  if(!(factor>0))continue;
  for(const [ingId,qty] of expandirReceta(sub.id,factor,recetasMap,lineasMap,siguiente)){
   acc.set(ingId,(acc.get(ingId)||0)+qty);
  }
 }
 return acc;
}

export function construirListaCompras({
 presupuestos=[],etapasMap=new Map(),recetas=[],recetaIngredientes=[],
 ingredientes=[],materiales=[],stockMap=new Map(),
 desde=hoyAR(),hasta=sumarDias(hoyAR(),14),descontarStock=false
}){
 const recetasMap=new Map(recetas.map(r=>[r.id,r]));
 const lineasMap=new Map();
 for(const l of recetaIngredientes){
  if(l.activo===false)continue;
  const list=lineasMap.get(l.receta_id)||[];
  list.push(l);
  lineasMap.set(l.receta_id,list);
 }
 const ingMap=new Map(ingredientes.map(i=>[i.id,i]));
 const matMap=new Map(materiales.map(m=>[m.id,m]));

 const incluidos=[];
 const reqIng=new Map();
 const reqMat=new Map();
 const pedidosPorIng=new Map();
 const pedidosPorMat=new Map();
 const advertencias=[];

 for(const p of presupuestos){
  if(p.estado!=='Aprobado')continue;
  if(!p.entrega||p.entrega<desde||p.entrega>hasta)continue;
  const etapa=etapasMap.get(p.id)?.etapa||'Aprobado';
  if(ETAPAS_EXCLUIDAS.has(etapa))continue;
  const etiqueta='PED-'+String(p.id).slice(0,6).toUpperCase()+(p.cliente?' · '+p.cliente:'');
  incluidos.push({id:p.id,codigo:'PED-'+String(p.id).slice(0,6).toUpperCase(),cliente:p.cliente||'',pedido:p.pedido||'',entrega:p.entrega,etapa});
  for(const l of p.lineas||[]){
   const cant=Number(l.cantidad);
   if(!(cant>0))continue;
   if(l.tipo==='receta'){
    const receta=recetasMap.get(l.id);
    if(!receta){
     advertencias.push('Receta sin ficha activa en '+etiqueta+': '+(l.nombre||l.id));
     continue;
    }
    let factorLotes=cant;
    if(l.unidad==='g'){
     const pesoLote=Number(l.peso_lote_g)||Number(receta.tecnica?.peso_total_g)||0;
     if(pesoLote>0)factorLotes=cant/pesoLote;
    }
    const expanded=expandirReceta(l.id,factorLotes,recetasMap,lineasMap);
    for(const [ingId,qty] of expanded){
     reqIng.set(ingId,(reqIng.get(ingId)||0)+qty);
     const set=pedidosPorIng.get(ingId)||new Set();
     set.add(etiqueta);
     pedidosPorIng.set(ingId,set);
    }
   }else if(l.tipo==='material'){
    reqMat.set(l.id,(reqMat.get(l.id)||0)+cant);
    const set=pedidosPorMat.get(l.id)||new Set();
    set.add(etiqueta);
    pedidosPorMat.set(l.id,set);
   }
  }
 }

 const items=[];
 let cubiertos=0;
 let totalCents=0;

 for(const [ingId,requerido] of reqIng){
  const ing=ingMap.get(ingId);
  if(!ing){
   advertencias.push('Ingrediente archivado o no encontrado en catálogo.');
   continue;
  }
  const stockLibre=descontarStock?Math.max(0,Number(stockMap.get(ingId)||0)):0;
  const faltante=Math.max(0,requerido-stockLibre);
  if(faltante<=1e-6){
   cubiertos++;
   continue;
  }
  const presentacion=Number(ing.cantidad_presentacion)>0?Number(ing.cantidad_presentacion):1;
  const precioPres=Number(ing.precio_presentacion)>0?Number(ing.precio_presentacion):0;
  const paquetes=Math.max(1,Math.ceil(faltante/presentacion-1e-9));
  const cantidadCompra=paquetes*presentacion;
  const costoCents=Math.round(paquetes*precioPres*100+1e-8);
  totalCents+=costoCents;
  items.push({
   id:ing.id,
   nombre:ing.nombre,
   unidad:ing.unidad_base,
   requerido,
   stockLibre,
   faltante,
   presentacion,
   precioPres,
   paquetes,
   cantidadCompra,
   costoCents,
   pedidos:[...(pedidosPorIng.get(ingId)||[])]
  });
 }
 items.sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));

 const materialesLista=[];
 for(const [matId,requerido] of reqMat){
  const mat=matMap.get(matId);
  const nombre=mat?.nombre||'Material';
  const unidad=mat?.unidad||'u';
  const precio=Number(mat?.precio_unitario)||0;
  const costoCents=Math.round(requerido*precio*100+1e-8);
  totalCents+=costoCents;
  materialesLista.push({
   id:matId,nombre,unidad,requerido,precio,costoCents,
   pedidos:[...(pedidosPorMat.get(matId)||[])]
  });
 }
 materialesLista.sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));

 return {
  pedidosIncluidos:incluidos,
  ingredientes:items,
  materiales:materialesLista,
  cubiertosPorStock:cubiertos,
  totalEstimadoCents:totalCents,
  advertencias:[...new Set(advertencias)]
 };
}

export function textoWhatsApp(lista,{desde,hasta,descontarStock=false}={}){
 const lines=[
  '*Lista de compras · Dulce Control*',
  'Entregas: '+fechaAR(desde)+' al '+fechaAR(hasta),
  'Pedidos incluidos: '+lista.pedidosIncluidos.length+(descontarStock?' (descontando stock)':''),
  ''
 ];
 if(lista.ingredientes.length){
  lines.push('*Ingredientes*');
  for(const i of lista.ingredientes){
   lines.push('• '+i.nombre+': comprar '+i.paquetes+' × '+formatearCantidad(i.presentacion,i.unidad)+' (faltan '+formatearCantidad(i.faltante,i.unidad)+') — est. '+pesos(i.costoCents));
  }
  lines.push('');
 }
 if(lista.materiales.length){
  lines.push('*Materiales y empaque*');
  for(const m of lista.materiales){
   lines.push('• '+m.nombre+': '+formatearCantidad(m.requerido,m.unidad)+' — est. '+pesos(m.costoCents));
  }
  lines.push('');
 }
 lines.push('*Presupuesto estimado:* '+pesos(lista.totalEstimadoCents));
 return lines.join('\n');
}
