export async function leer(db){
 const rows=[];
 for(let start=0;;start+=250){
  const {data,error}=await db.from("cotizaciones_vigentes").select("id,cliente_id,propuesta").order("id").range(start,start+249);
  if(error)throw error;
  for(const {id,cliente_id,propuesta} of data)rows.push(cliente_id?{...propuesta,id,cliente_id}:{...propuesta,id});
  if(data.length<250)return rows.sort((a,b)=>(a.entrega||'').localeCompare(b.entrega||''));
 }
}
export function totales(rows,month){
 const result={cantidad:0,total:0,ganancia:0};
 for(const p of rows){
  if(p.estado!=='Aprobado'||!p.entrega?.startsWith(month+'-'))continue;
  const [total,recetas,materiales,trabajo]=[p.total,p.recetas,p.materiales,p.trabajo].map(v=>{
   if(!Number.isFinite(v))throw Error('Importe incompleto');
   return Math.round(v*100);
  });
  result.cantidad++;
  result.total+=total;
  result.ganancia+=total-recetas-materiales-trabajo;
 }
 return result;
}

export function serie(rows,month){
 const [y,m]=month.split('-').map(Number);
 return Array.from({length:6},(_,i)=>{
  const d=new Date(y,m-6+i,1);
  const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  return {label:d.toLocaleString('es-AR',{month:'short',year:'2-digit'}),total:totales(rows,key).total};
 });
}
