// Motor puro de Dulce IA: parseo estructurado, emparejamiento de ingredientes, conversión de unidades y resumen operativo del taller.
import {convertirMedidaCocina} from './cocina.js';
import {hoyAR} from './stock.js';

export function normIA(s){
 return String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9\s]+/g,' ').replace(/\s+/g,' ').trim();
}

export function parsearJsonIA(raw){
 if(raw&&typeof raw==='object')return raw;
 const txt=String(raw||'').replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
 if(!txt)return null;
 try{return JSON.parse(txt)}catch{}
 const ini=txt.indexOf('{'),fin=txt.lastIndexOf('}');
 if(ini>=0&&fin>ini){
  try{return JSON.parse(txt.slice(ini,fin+1))}catch{}
 }
 return null;
}

export function normalizarUnidadCompra(u){
 const c=normIA(u);
 if(c==='kg'||c==='kilo'||c==='kilos'||c==='kilogramo'||c==='kilogramos')return 'kg';
 if(c==='g'||c==='gr'||c==='grs'||c==='gramo'||c==='gramos')return 'g';
 if(c==='l'||c==='lt'||c==='lts'||c==='litro'||c==='litros')return 'l';
 if(c==='ml'||c==='cc'||c==='mililitro'||c==='mililitros')return 'ml';
 return 'u';
}

export function presentacionABase(cantidad,unidad){
 const u=normalizarUnidadCompra(unidad);
 const q=Math.max(0.0001,Number(cantidad)||0);
 if(u==='kg')return {unidad_base:'g',cantidad_presentacion:Number((q*1000).toFixed(4))};
 if(u==='l')return {unidad_base:'ml',cantidad_presentacion:Number((q*1000).toFixed(4))};
 return {unidad_base:u,cantidad_presentacion:Number(q.toFixed(4))};
}

export function emparejarIngrediente(nombre,coincidencia,catalogo){
 const lista=catalogo||[];
 if(!lista.length)return null;
 const byNorm=new Map(lista.map(i=>[normIA(i.nombre),i]));
 const cNorm=normIA(coincidencia);
 if(cNorm&&byNorm.has(cNorm))return byNorm.get(cNorm);
 const nNorm=normIA(nombre);
 if(!nNorm)return null;
 if(byNorm.has(nNorm))return byNorm.get(nNorm);
 // Coincidencia por inclusión (ej. "Harina 0000 Blancaflor" <-> "Harina 0000")
 let best=null,bestScore=0;
 const nTokens=new Set(nNorm.split(' ').filter(w=>w.length>=3));
 for(const item of lista){
  const iNorm=normIA(item.nombre);
  if(iNorm.includes(nNorm)||nNorm.includes(iNorm)){
   const score=Math.min(iNorm.length,nNorm.length)+10;
   if(score>bestScore){best=item;bestScore=score}
   continue;
  }
  const iTokens=iNorm.split(' ').filter(w=>w.length>=3);
  const hits=iTokens.filter(w=>nTokens.has(w)).length;
  if(hits>=1&&hits/Math.max(iTokens.length,nTokens.size)>=0.5){
   const score=hits*4;
   if(score>bestScore){best=item;bestScore=score}
  }
 }
 return best;
}

function inferirIngredienteCocina(nombre){
 const n=normIA(nombre);
 if(n.includes('impalpable'))return 'impalpable';
 if(n.includes('azucar'))return 'azucar';
 if(n.includes('manteca')||n.includes('margarina'))return 'manteca';
 if(n.includes('cacao')||n.includes('chocolate'))return 'cacao';
 if(n.includes('dulce de leche')||n.includes('ddl'))return 'ddl';
 if(n.includes('crema'))return 'crema';
 if(n.includes('leche')||n.includes('agua'))return 'leche';
 if(n.includes('aceite'))return 'aceite';
 if(n.includes('miel')||n.includes('glucosa'))return 'miel';
 if(n.includes('maicena')||n.includes('fecula'))return 'maicena';
 return 'harina';
}

export function cantidadEnUnidadBase(cantidad,unidadOrigen,unidadBaseDestino='g',nombreIngrediente=''){
 const q=Number(cantidad);
 if(!Number.isFinite(q)||q<=0)return 0;
 const u=normIA(unidadOrigen);
 const dest=unidadBaseDestino||'g';
 if(u==='kg'||u==='kilo'||u==='kilos')return dest==='g'?Number((q*1000).toFixed(2)):Number(q.toFixed(3));
 if(u==='g'||u==='gr'||u==='grs'||u==='gramo'||u==='gramos')return Number(q.toFixed(2));
 if(u==='l'||u==='lt'||u==='lts'||u==='litro'||u==='litros')return dest==='ml'?Number((q*1000).toFixed(2)):Number(q.toFixed(3));
 if(u==='ml'||u==='cc'||u==='mililitro'||u==='mililitros')return Number(q.toFixed(2));
 if(u==='u'||u==='un'||u==='unidad'||u==='unidades'||u==='huevo'||u==='huevos'||u==='pizca')return Number(q.toFixed(2));
 // Tazas, cucharadas y cucharaditas -> convertir a g o ml aproximado
 const mapCocina=u.startsWith('taza')?'taza':u.startsWith('cdita')||u.includes('cucharadita')?'cdita':u.startsWith('cda')||u.includes('cucharada')?'cda':null;
 if(mapCocina){
  if(dest==='ml'){
   const ml=mapCocina==='taza'?q*240:mapCocina==='cda'?q*15:q*5;
   return Number(ml.toFixed(2));
  }
  const conv=convertirMedidaCocina(q,mapCocina,'g',inferirIngredienteCocina(nombreIngrediente));
  if(conv!==null)return Number(conv.toFixed(2));
 }
 return Number(q.toFixed(2));
}

export function normalizarFacturaEscaneada(raw,catalogo,hoy=hoyAR()){
 const data=parsearJsonIA(raw);
 if(!data||!Array.isArray(data.items))return null;
 const fecha=/^\d{4}-\d{2}-\d{2}$/.test(String(data.fecha||''))&&data.fecha<=hoy?data.fecha:hoy;
 const items=data.items.map(it=>{
  const nombre=String(it?.nombre||'').trim();
  const match=emparejarIngrediente(nombre,it?.coincidencia,catalogo);
  const unidad=normalizarUnidadCompra(it?.unidad||(match?.unidad_base||'u'));
  const cantidad=Math.max(0.01,Number(it?.cantidad)||1);
  const precio=Math.max(0,Number(it?.precio_total??it?.precio??0)||0);
  return {
   incluir:Boolean(nombre&&precio>0),
   nombre:nombre||'Insumo sin nombre',
   ingredienteId:match?.id||'',
   cantidad:Number(cantidad.toFixed(3)),
   unidad,
   precio:Number(precio.toFixed(2))
  };
 }).filter(x=>x.nombre);
 const totalCalculado=items.reduce((s,i)=>s+i.precio,0);
 const total=Number(data.total)>0?Number(Number(data.total).toFixed(2)):Number(totalCalculado.toFixed(2));
 return {
  proveedor:String(data.proveedor||'').trim(),
  fecha,
  total,
  notas:String(data.notas||'').trim(),
  items
 };
}

export function normalizarRecetaEscaneada(raw,catalogo){
 const data=parsearJsonIA(raw);
 if(!data||!Array.isArray(data.ingredientes))return null;
 const ingredientes=data.ingredientes.map(it=>{
  const nombre=String(it?.nombre||'').trim();
  const match=emparejarIngrediente(nombre,it?.coincidencia,catalogo);
  const unidadRaw=String(it?.unidad||'g').trim();
  const unidadBase=match?.unidad_base||(normIA(unidadRaw).startsWith('l')||normIA(unidadRaw)==='ml'||normIA(unidadRaw)==='cc'?'ml':normIA(unidadRaw)==='u'||normIA(unidadRaw).startsWith('unid')?'u':'g');
  const cantidad=cantidadEnUnidadBase(it?.cantidad||1,unidadRaw,unidadBase,nombre);
  return {
   incluir:Boolean(nombre&&cantidad>0),
   nombre:nombre||'Ingrediente',
   ingredienteId:match?.id||'',
   cantidad:cantidad||1,
   unidadBase,
   notaOriginal:unidadRaw&&normIA(unidadRaw)!==unidadBase?`${it?.cantidad??''} ${unidadRaw}`.trim():''
  };
 }).filter(x=>x.nombre);
 return {
  nombre:String(data.nombre||'Receta escaneada').trim(),
  categoria:String(data.categoria||'Pastelería').trim()||'Pastelería',
  porciones:Number(data.porciones)>0?Math.round(Number(data.porciones)):12,
  minutos:Number(data.minutos)>0?Math.round(Number(data.minutos)):60,
  molde:String(data.molde||'').trim(),
  procedimiento:String(data.procedimiento||'').trim(),
  ingredientes
 };
}

export function armarContextoTaller({resumenCaja,cuentasPedidos=[],recetas=[],ingredientes=[],compras=[],proveedores=[],invActivo=false,stockFilas=[],mes}){
 const hoy=hoyAR();
 const activos=(cuentasPedidos||[]).filter(p=>p.etapa!=='Entregado'&&p.etapa!=='Cancelado'&&!p.eliminado_en);
 const proximasEntregas=[...activos]
  .sort((a,b)=>String(a.fecha_entrega||'9999').localeCompare(String(b.fecha_entrega||'9999')))
  .slice(0,15)
  .map(p=>({
   fecha:p.fecha_entrega||'',
   pedido:String(p.pedido||p.titulo||'Pedido').slice(0,80),
   etapa:p.etapa||'Confirmado',
   total:Number((Number(p.total||0)).toFixed(2)),
   resta:Number(((Number(p.resta||0))/100).toFixed(2))
  }));

 const deudaProveedores=Number(((proveedores||[]).reduce((s,p)=>s+Math.max(0,Number(p.saldo_adeudado||0)),0)).toFixed(2));
 const pendienteCobro=Number((activos.reduce((s,p)=>s+Math.max(0,Number(p.resta||0)),0)/100).toFixed(2));
 const comprasPendientes=(compras||[]).slice(0,25).map(c=>({
  nombre:String(c.nombre||'').slice(0,60),
  cantidad:Number((c.faltante??c.requerido??0).toFixed(2)),
  unidad:c.unidad||'',
  costoEstimado:Number(((c.costoCents||0)/100).toFixed(2))
 }));

 return {
  mes:mes||hoy.slice(0,7),
  cobradoMes:Number(((resumenCaja?.cobradoCents||0)/100).toFixed(2)),
  gastosMes:Number(((resumenCaja?.egresosTallerCents||0)/100).toFixed(2)),
  resultadoTaller:Number(((resumenCaja?.resultadoTallerCents||0)/100).toFixed(2)),
  flujoNeto:Number(((resumenCaja?.flujoNetoCents||0)/100).toFixed(2)),
  pendienteCobro,
  deudaProveedores,
  pedidosActivos:activos.length,
  cantidadRecetas:(recetas||[]).filter(r=>!r.archivado&&!r.eliminada).length,
  cantidadIngredientes:(ingredientes||[]).length,
  inventarioActivo:Boolean(invActivo),
  stockBajo:invActivo?(stockFilas||[]).filter(f=>f.estado==='bajo'||f.estado==='sin_stock').slice(0,20).map(f=>f.nombre):[],
  proximasEntregas,
  comprasPendientes,
  recetas:(recetas||[]).filter(r=>!r.archivado&&!r.eliminada).slice(0,30).map(r=>({
   nombre:String(r.nombre||'').slice(0,70),
   categoria:String(r.categoria||'').slice(0,40),
   porciones:Number(r.porciones_lote||0)||null
  })),
  ingredientes:(ingredientes||[]).slice(0,45).map(i=>({
   nombre:String(i.nombre||'').slice(0,60),
   unidad:i.unidad_base||'',
   presentacion:Number(i.cantidad_presentacion||0),
   precio:Number(i.precio_presentacion||0)
  }))
 };
}
