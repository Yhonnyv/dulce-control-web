import {hoyAR,fechaAR,pesos} from './stock.js';

export const CATEGORIAS_GASTO={
 gasto_fijo:'Gasto fijo (luz, gas, alquiler)',
 gasto_variable:'Gasto variable (envíos, publicidad, otros)',
 compra_insumos:'Compra de insumos / packaging',
 inversion:'Inversión / equipamiento',
 retiro_personal:'Retiro personal'
};

export const MEDIOS_PAGO=['Transferencia','Mercado Pago','Efectivo','Tarjeta','Otro'];

export function mesActualAR(now=new Date()){
 return hoyAR(now).slice(0,7);
}

export function sumarMeses(ym,delta){
 const [y,m]=ym.split('-').map(Number);
 const dt=new Date(Date.UTC(y,m-1+delta,1));
 return dt.toISOString().slice(0,7);
}

export function etiquetaMes(ym){
 const [y,m]=ym.split('-').map(Number);
 return new Date(Date.UTC(y,m-1,15)).toLocaleDateString('es-AR',{month:'short',year:'2-digit',timeZone:'UTC'});
}

function aCents(v){
 const c=Math.round(Number(v||0)*100+1e-8);
 return Number.isFinite(c)?c:0;
}

export function resumenCajaMes({pagos=[],gastos=[],mes=mesActualAR()}){
 let cobradoCents=0,fijosCents=0,variablesCents=0,insumosCents=0,inversionCents=0,retirosCents=0;
 const gastosMes=[];

 for(const p of pagos||[]){
  if(p.anulado||!String(p.fecha||'').startsWith(mes+'-'))continue;
  cobradoCents+=aCents(p.importe);
 }
 for(const g of gastos||[]){
  if(g.eliminado||!String(g.fecha||'').startsWith(mes+'-'))continue;
  const c=aCents(g.importe);
  gastosMes.push(g);
  if(g.categoria==='gasto_fijo')fijosCents+=c;
  else if(g.categoria==='gasto_variable')variablesCents+=c;
  else if(g.categoria==='compra_insumos')insumosCents+=c;
  else if(g.categoria==='inversion')inversionCents+=c;
  else if(g.categoria==='retiro_personal')retirosCents+=c;
 }

 const egresosTallerCents=fijosCents+variablesCents+insumosCents+inversionCents;
 const egresosTotalesCents=egresosTallerCents+retirosCents;
 const resultadoTallerCents=cobradoCents-egresosTallerCents;
 const flujoNetoCents=cobradoCents-egresosTotalesCents;

 return {
  mes,
  cobradoCents,
  fijosCents,
  variablesCents,
  insumosCents,
  inversionCents,
  retirosCents,
  egresosTallerCents,
  egresosTotalesCents,
  resultadoTallerCents,
  flujoNetoCents,
  gastosMes:gastosMes.sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||'')||(b.creado||'').localeCompare(a.creado||''))
 };
}

export function serieCaja6Meses({pagos=[],gastos=[],mes=mesActualAR()}){
 const out=[];
 for(let i=-5;i<=0;i++){
  const key=sumarMeses(mes,i);
  const r=resumenCajaMes({pagos,gastos,mes:key});
  out.push({mes:key,etiqueta:etiquetaMes(key),cobradoCents:r.cobradoCents,egresosCents:r.egresosTotalesCents,netoCents:r.flujoNetoCents});
 }
 return out;
}

export function validarGasto({descripcion,categoria,importe,medio,fecha,hoy=hoyAR()}){
 const desc=String(descripcion||'').trim();
 if(!desc||desc.length>200)throw Error('Ingresá una descripción de hasta 200 caracteres.');
 if(!CATEGORIAS_GASTO[categoria])throw Error('Elegí una categoría válida.');
 if(!MEDIOS_PAGO.includes(medio))throw Error('Elegí un medio de pago válido.');
 const raw=String(importe??'').trim().replace(',','.');
 if(!/^\d+(?:\.\d{1,2})?$/.test(raw)||!(Number(raw)>0))throw Error('Ingresá un importe mayor a cero (hasta dos decimales).');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha||''))||fecha>hoy)throw Error('Usá una fecha válida que no sea futura.');
 return {descripcion:desc,categoria,importe:Number(raw).toFixed(2),medio,fecha};
}

export function generarCsvCaja(resumen){
 const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const lines=[
  ['Concepto','Importe ARS'],
  ['Mes analizado',resumen.mes],
  ['Cobros efectivos recibidos (Pagos y señas)',(resumen.cobradoCents/100).toFixed(2)],
  ['Gastos fijos',(resumen.fijosCents/100).toFixed(2)],
  ['Gastos variables',(resumen.variablesCents/100).toFixed(2)],
  ['Compras de insumos y packaging',(resumen.insumosCents/100).toFixed(2)],
  ['Inversiones / equipamiento',(resumen.inversionCents/100).toFixed(2)],
  ['Resultado neto del taller (sin retiros)',(resumen.resultadoTallerCents/100).toFixed(2)],
  ['Retiros personales',(resumen.retirosCents/100).toFixed(2)],
  ['Flujo de caja neto en mano',(resumen.flujoNetoCents/100).toFixed(2)],
  [],
  ['Fecha','Descripción','Categoría','Medio','Importe ARS'],
  ...resumen.gastosMes.map(g=>[fechaAR(g.fecha),g.descripcion,CATEGORIAS_GASTO[g.categoria]||g.categoria,g.medio,Number(g.importe).toFixed(2)])
 ];
 return '\uFEFF'+lines.map(r=>r.map(esc).join(';')).join('\n');
}

export {hoyAR,fechaAR,pesos};
