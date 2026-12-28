export const etapas=['Pendiente de seña','Confirmado','Por preparar','En producción','En decoración','Listo para entregar','Entregado','Cancelado'];

export const duraciones=[
 {minutos:0,etiqueta:'Sin duración'},
 {minutos:30,etiqueta:'30 min'},
 {minutos:60,etiqueta:'1 hora'},
 {minutos:90,etiqueta:'1 h 30 min'},
 {minutos:120,etiqueta:'2 horas'},
 {minutos:180,etiqueta:'3 horas'},
 {minutos:240,etiqueta:'4 horas'},
 {minutos:360,etiqueta:'6 horas'},
 {minutos:480,etiqueta:'1 día (8 h)'},
 {minutos:960,etiqueta:'2 días (16 h)'},
 {minutos:1440,etiqueta:'3 días (24 h)'}
];

export function formatearDuracion(minutos){
 const n=Number(minutos);
 if(!Number.isFinite(n)||n<=0)return 'Sin duración';
 if(n%480===0){
  const dias=n/480;
  return dias+(dias===1?' día':' días')+' ('+(n/60)+' h)';
 }
 const h=Math.floor(n/60),m=n%60;
 if(!h)return m+' min';
 return m?h+' h '+m+' min':h+' h';
}

export function cargaTotalMinutos(pedidos){
 let total=0;
 for(const p of pedidos||[]){
  if(p.etapa==='Entregado'||p.etapa==='Cancelado')continue;
  const n=Number(p.duracion_minutos);
  if(Number.isFinite(n)&&n>0)total+=n;
 }
 return total;
}

export async function estados(db){
 const map=new Map();
 for(let i=0;;i+=250){
  const {data,error}=await db.from('produccion_dc').select('presupuesto_id,etapa,version,duracion_minutos,eliminado,eliminado_en,etapa_previa,purgado_papelera,sena_devuelta').order('presupuesto_id').range(i,i+249);
  if(error)throw error;
  for(const row of data)map.set(row.presupuesto_id,row);
  if(data.length<250)return map;
 }
}

export const HORAS_PAPELERA=48;

export function tiempoRestantePapelera(eliminadoEn,nowMs=Date.now()){
 const ts=Date.parse(eliminadoEn||'');
 if(!Number.isFinite(ts))return 'Hasta 48 h';
 const restMin=Math.ceil((ts+HORAS_PAPELERA*3600000-nowMs)/60000);
 if(restMin<=0)return 'Por borrarse';
 const h=Math.floor(restMin/60),m=restMin%60;
 if(!h)return 'Quedan '+m+' min';
 return m?'Quedan '+h+' h '+m+' min':'Quedan '+h+' h';
}

export function obtenerPapelera(rows,map,nowMs=Date.now()){
 const out=[];
 for(const p of rows||[]){
  const saved=map.get(p.id);
  if(!saved?.eliminado||saved.purgado_papelera)continue;
  const ts=Date.parse(saved.eliminado_en||'');
  if(Number.isFinite(ts)&&ts+HORAS_PAPELERA*3600000<=nowMs)continue;
  out.push({
   ...p,
   etapa_previa:saved.etapa_previa||'Confirmado',
   eliminado_en:saved.eliminado_en||null,
   sena_devuelta:saved.sena_devuelta??null
  });
 }
 return out.sort((a,b)=>(b.eliminado_en||'').localeCompare(a.eliminado_en||''));
}

export function separar(rows,map){
 const pendientes=[],pedidos=[];
 for(const p of rows){
  if(p.estado!=='Aprobado')continue;
  const saved=map.get(p.id);
  if(saved?.eliminado)continue;
  if(saved){
   const item={...p,etapa:saved.etapa,version:saved.version};
   if(saved.duracion_minutos!==undefined)item.duracion_minutos=saved.duracion_minutos;
   pedidos.push(item);
  }else pendientes.push(p);
 }
 return {pendientes,pedidos};
}

function validarDuracion(duracion){
 if(duracion===null)return null;
 const n=Number(duracion);
 if(!Number.isInteger(n)||n<15||n>14400)throw Error('Duración inválida.');
 return n;
}

export async function guardar(db,p,etapa,duracion){
 if(!etapas.includes(etapa)||p.estado!=='Aprobado')throw Error('Pedido inválido');
 const table=db.from('produccion_dc');
 const payload=p.version?{etapa,version:crypto.randomUUID()}:{presupuesto_id:p.id,etapa};
 if(duracion!==undefined)payload.duracion_minutos=validarDuracion(duracion);
 const query=p.version?table.update(payload).eq('presupuesto_id',p.id).eq('version',p.version)
  :table.insert(payload);
 const {data,error}=await query.select('etapa,version,duracion_minutos').maybeSingle();
 if(error?.code==='23505'||(!error&&!data))throw Error('Otro dispositivo modificó este pedido. Actualizá el tablero.');
 if(error)throw Error('No se guardó el cambio. Revisá la conexión y actualizá el tablero.');
 return data;
}

export async function guardarDuracion(db,p,duracion){
 if(!p?.version)throw Error('Pedido inválido');
 const minutos=validarDuracion(duracion);
 const {data,error}=await db.from('produccion_dc')
  .update({duracion_minutos:minutos,version:crypto.randomUUID()})
  .eq('presupuesto_id',p.id)
  .eq('version',p.version)
  .select('etapa,version,duracion_minutos')
  .maybeSingle();
 if(!error&&!data)throw Error('Otro dispositivo modificó este pedido. Actualizá el tablero.');
 if(error)throw Error('No se pudo guardar la duración. Revisá la conexión.');
 return data;
}

export async function eliminarPedido(db,p,devolvioSena=null){
 if(!p?.id)throw Error('Pedido inválido');
 const {data,error}=await db.rpc('eliminar_pedido_dc',{origen:p.id,devolvio_sena:devolvioSena});
 if(error)throw Error(error.message||'No se pudo eliminar el pedido.');
 return data??true;
}

export async function restaurarPedido(db,p){
 if(!p?.id)throw Error('Pedido inválido');
 const {data,error}=await db.rpc('restaurar_pedido_dc',{origen:p.id});
 if(error)throw Error(error.message||'No se pudo restaurar el pedido.');
 return data;
}

export async function purgarPapelera(db,id=null){
 const {data,error}=await db.rpc('purgar_papelera_pedidos_dc',{origen:id});
 if(error)throw Error(error.message||'No se pudo vaciar la papelera.');
 return Number(data)||0;
}
