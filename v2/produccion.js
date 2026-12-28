export const etapas=['Pendiente de seña','Confirmado','Por preparar','En producción','En decoración','Listo para entregar','Entregado','Cancelado'];
export async function estados(db){
 const map=new Map();
 for(let i=0;;i+=250){
  const {data,error}=await db.from('produccion_dc').select('presupuesto_id,etapa,version').order('presupuesto_id').range(i,i+249);
  if(error)throw error;
  for(const row of data)map.set(row.presupuesto_id,row);
  if(data.length<250)return map;
 }
}
export function separar(rows,map){
 const pendientes=[],pedidos=[];
 for(const p of rows){
  if(p.estado!=='Aprobado')continue;
  const saved=map.get(p.id);
  if(saved)pedidos.push({...p,etapa:saved.etapa,version:saved.version});
  else pendientes.push(p);
 }
 return {pendientes,pedidos};
}
export async function guardar(db,p,etapa){
 if(!etapas.includes(etapa)||p.estado!=='Aprobado')throw Error('Pedido inválido');
 const table=db.from('produccion_dc');
 const query=p.version?table.update({etapa,version:crypto.randomUUID()}).eq('presupuesto_id',p.id).eq('version',p.version)
  :table.insert({presupuesto_id:p.id,etapa});
 const {data,error}=await query.select('etapa,version').maybeSingle();
 if(error?.code==='23505'||(!error&&!data))throw Error('Otro dispositivo modificó este pedido. Actualizá el tablero.');
 if(error)throw Error('No se guardó el cambio. Revisá la conexión y actualizá el tablero.');
 return data;
}
