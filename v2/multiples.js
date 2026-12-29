export const ESTADOS_UNIFICABLES=new Set(['Borrador','Pendiente','Aprobado']);

export function esUnificable(item){
 if(!item||typeof item!=='object')return false;
 if(!ESTADOS_UNIFICABLES.has(item.estado))return false;
 if(item.eliminado||item.etapa==='Cancelado')return false;
 return true;
}

export function claveCliente(item){
 if(item?.cliente_id)return 'id:'+String(item.cliente_id);
 const nombre=String(item?.cliente||'').trim().toLowerCase();
 return nombre?'nombre:'+nombre:'';
}

export function extraerItemsMultiples(p){
 const raw=p?.items_multiples;
 if(!Array.isArray(raw)||raw.length<2)return [];
 return raw.filter(it=>it&&typeof it==='object'&&String(it.pedido||'').trim()).map(it=>({
  origen_id:it.origen_id||null,
  pedido:String(it.pedido).trim(),
  porciones:Math.max(0,Math.round(Number(it.porciones)||0)),
  tamano:String(it.tamano||'').trim(),
  decoracion:String(it.decoracion||'').trim(),
  entrega:it.entrega||'',
  total:Number.isFinite(Number(it.total))?Math.round(Number(it.total)*100)/100:null
 }));
}

export function sugerirTituloUnificado(items){
 const nombres=[];
 for(const it of items||[]){
  const n=String(it?.pedido||'').trim();
  if(n)nombres.push(n);
 }
 if(!nombres.length)return 'Pedido múltiple';
 const texto=nombres.length<=3
  ?nombres.join(' + ')
  :nombres.slice(0,2).join(' + ')+' + '+(nombres.length-2)+' más';
 return texto.slice(0,180);
}

export function resumirUnificacion(seleccionados,pagos=[]){
 const list=(seleccionados||[]).filter(Boolean);
 if(list.length<2)throw Error('Elegí al menos 2 presupuestos para unificar.');
 const key=claveCliente(list[0]);
 if(!key)throw Error('Falta identificar el cliente de los presupuestos.');
 for(const item of list){
  if(!esUnificable(item))throw Error('Solo podés unificar presupuestos en borrador, pendientes o aprobados.');
  if(claveCliente(item)!==key)throw Error('Solo podés unificar presupuestos del mismo cliente.');
 }

 const ids=new Set(list.map(x=>x.id));
 let cobradoCents=0;
 for(const m of pagos||[]){
  if(m.anulado||!ids.has(m.pedido_id))continue;
  const c=Math.round(Number(m.importe)*100+1e-8);
  if(Number.isFinite(c)&&c>0)cobradoCents+=c;
 }

 const items=[];
 let totalCents=0,porcionesTotal=0,duracionTotal=0,hayAprobado=false;
 let fechaSugerida='';
 for(const p of list){
  if(p.estado==='Aprobado')hayAprobado=true;
  const c=Math.round(Number(p.total||0)*100+1e-8);
  if(Number.isFinite(c))totalCents+=c;
  porcionesTotal+=Math.max(0,Math.round(Number(p.porciones)||0));
  const dur=Number(p.duracion_minutos)||0;
  if(dur>0)duracionTotal+=dur;
  if(p.entrega&&(!fechaSugerida||p.entrega<fechaSugerida))fechaSugerida=p.entrega;
  const multi=extraerItemsMultiples(p);
  if(multi.length>=2){
   items.push(...multi);
  }else{
   items.push({
    origen_id:p.id,
    pedido:String(p.pedido||'Producto').trim(),
    porciones:Math.max(0,Math.round(Number(p.porciones)||0)),
    tamano:String(p.tamano||'').trim(),
    decoracion:String(p.decoracion||'').trim(),
    entrega:p.entrega||'',
    total:Number.isFinite(c)?c/100:0
   });
  }
 }

 return {
  cliente:list[0].cliente||'',
  cliente_id:list[0].cliente_id||null,
  origenes:list.map(x=>x.id),
  cantidadOrigenes:list.length,
  items,
  tituloSugerido:sugerirTituloUnificado(items),
  fechaSugerida,
  porcionesTotal:Math.max(1,porcionesTotal),
  totalSugerido:totalCents/100,
  totalSugeridoCents:totalCents,
  cobradoCents,
  duracionSugerida:duracionTotal>0?Math.min(14400,Math.max(15,duracionTotal)):0,
  hayAprobado:hayAprobado||cobradoCents>0
 };
}

export function agruparUnificablesPorCliente(items){
 const grupos=new Map();
 for(const item of items||[]){
  if(!esUnificable(item))continue;
  const key=claveCliente(item);
  if(!key)continue;
  const entry=grupos.get(key)||{key,cliente:item.cliente||'Cliente',cliente_id:item.cliente_id||null,items:[]};
  entry.items.push(item);
  grupos.set(key,entry);
 }
 return [...grupos.values()]
  .filter(g=>g.items.length>=2)
  .sort((a,b)=>a.cliente.localeCompare(b.cliente,'es'));
}

export async function unificarPresupuestos(db,{
 operacion_id=crypto.randomUUID(),
 origenes,
 pedido,
 entrega,
 precio_final=null,
 aprobar=true,
 etapa_inicial='Confirmado',
 duracion_minutos=null
}){
 if(!Array.isArray(origenes)||origenes.length<2)throw Error('Elegí al menos 2 presupuestos para unificar.');
 const titulo=String(pedido||'').trim();
 if(!titulo)throw Error('Indicá un nombre para el pedido unificado.');
 if(!entrega)throw Error('Indicá una fecha de entrega.');
 const {data,error}=await db.rpc('unificar_presupuestos_dc',{
  operacion_id,
  origenes,
  pedido:titulo,
  entrega,
  precio_final,
  aprobar:Boolean(aprobar),
  etapa_inicial:aprobar?(etapa_inicial||'Confirmado'):null,
  duracion_minutos:duracion_minutos?Number(duracion_minutos):null
 });
 if(error)throw Error(error.message||'No se pudieron unificar los presupuestos.');
 return data;
}

export async function guardarItemsMultiples(db,origen,items){
 if(!origen)throw Error('Presupuesto inválido.');
 const {data,error}=await db.rpc('guardar_items_multiples_dc',{origen,items:Array.isArray(items)?items:[]});
 if(error)throw Error(error.message||'No se pudo guardar el detalle múltiple.');
 return data;
}
