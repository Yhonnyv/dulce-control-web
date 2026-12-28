import {leer} from './resumen.js';
import {estados,separar} from './produccion.js';
export const pesos=c=>(c/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
export function centavos(n){
 const v=String(n).trim().replace(',','.');
 if(!/^\d+(\.\d{1,2})?$/.test(v))throw Error('Ingresá un importe con hasta dos decimales.');
 const c=Math.round(Number(v)*100);
 if(!Number.isSafeInteger(c))throw Error('Importe fuera de rango.');
 return c;
}
export function balance(p,movimientos){
 const total=centavos(p.total);
 const pagos=movimientos.filter(m=>m.pedido_id===p.id).sort((a,b)=>b.fecha.localeCompare(a.fecha)||b.creado.localeCompare(a.creado));
 const cobrado=pagos.reduce((s,m)=>m.anulado?s:s+centavos(m.importe),0);
 return {...p,pagos,cobrado,resta:total-cobrado};
}
export async function movimientos(db){
 const result=[];
 for(let i=0;;i+=250){
  const {data,error}=await db.from('pagos_dc').select('id,pedido_id,importe,tipo,medio,fecha,creado,anulado').order('id').range(i,i+249);
  if(error)throw error;
  result.push(...data);
  if(data.length<250)return result;
 }
}
export async function cuentas(db){
 const [rows,map,list]=await Promise.all([leer(db),estados(db),movimientos(db)]);
 return separar(rows,map).pedidos.map(p=>balance(p,list));
}
export function resumen(rows){
 return rows.reduce((r,p)=>({cobrado:r.cobrado+p.cobrado,resta:r.resta+(p.etapa==='Cancelado'?0:p.resta)}),{cobrado:0,resta:0});
}
export function nuevoPago(p,importe,tipo,medio,fecha,id){
 const c=centavos(importe);
 if(p.etapa==='Cancelado'||!c||c>p.resta||tipo==='Saldo'&&c!==p.resta)throw Error('Revisá el saldo y el importe.');
 return {id,pedido_id:p.id,importe:(c/100).toFixed(2),tipo,medio,fecha};
}
