import {hoyAR,fechaAR,pesos} from './stock.js';

export function normTexto(s){
 return String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
}

export function diasHastaCumpleanos(fechaISO,hoyISO=hoyAR()){
 if(!fechaISO||!/^\d{4}-\d{2}-\d{2}$/.test(fechaISO))return null;
 const [hy,hm,hd]=hoyISO.split('-').map(Number);
 const [,bm,bd]=fechaISO.split('-').map(Number);
 const hoyUtc=Date.UTC(hy,hm-1,hd);
 const fechaEnAnio=anio=>{
  const dt=new Date(Date.UTC(anio,bm-1,bd));
  // 29 de febrero en año no bisiesto -> 28 de febrero
  if(dt.getUTCMonth()!==bm-1)return Date.UTC(anio,bm-1,28);
  return dt.getTime();
 };
 let prox=fechaEnAnio(hy);
 if(prox<hoyUtc)prox=fechaEnAnio(hy+1);
 return Math.round((prox-hoyUtc)/86400000);
}

export function etiquetaCumpleanos(dias){
 if(dias===0)return '¡Hoy!';
 if(dias===1)return 'Mañana';
 return 'En '+dias+' días';
}

export function telefonoWhatsApp(tel){
 const digits=String(tel||'').replace(/\D+/g,'');
 if(!digits)return '';
 if(digits.length>=11)return digits;
 if(digits.startsWith('0'))return '549'+digits.slice(1);
 return '549'+digits;
}

export function mensajeCumpleanosWhatsApp(cliente,negocio=''){
 const primerNombre=String(cliente?.nombre||'').trim().split(/\s+/)[0]||'';
 const pref=cliente?.preferencias?.trim();
 return '¡Hola'+(primerNombre?' '+primerNombre:'')+'!'
  +(negocio?' Te escribo de '+negocio+'.':'')
  +' Vi que se acerca tu cumple y quería saludarte con tiempo.'
  +(pref?' Si querés celebrar con algo rico (sé que te encanta: '+pref+'), avisame y te reservo tu fecha.':' Si querés celebrar con algo rico, avisame con tiempo para reservarte tu fecha.');
}

export function enriquecerClientes({clientes=[],presupuestos=[],etapasMap=new Map(),pagos=[],hoyISO=hoyAR()}){
 const pagosPorPedido=new Map();
 for(const m of pagos||[]){
  if(m.anulado)continue;
  const c=Math.round(Number(m.importe)*100+1e-8);
  if(Number.isFinite(c)&&c>0)pagosPorPedido.set(m.pedido_id,(pagosPorPedido.get(m.pedido_id)||0)+c);
 }

 const presPorCliente=new Map();
 for(const row of presupuestos||[]){
  const cid=row.cliente_id;
  if(!cid)continue;
  const p={...(row.propuesta||{}),id:row.id,cliente_id:cid};
  const saved=etapasMap.get(row.id);
  if(saved)p.etapa=saved.etapa;
  const arr=presPorCliente.get(cid)||[];
  arr.push(p);
  presPorCliente.set(cid,arr);
 }

 return (clientes||[]).map(c=>{
  const todos=(presPorCliente.get(c.id)||[]).slice().sort((a,b)=>(b.entrega||'').localeCompare(a.entrega||''));
  const aprobados=todos.filter(p=>p.estado==='Aprobado'&&p.etapa!=='Cancelado');
  let totalCents=0,saldoPendienteCents=0;
  for(const p of aprobados){
   const tot=Math.round(Number(p.total||0)*100+1e-8);
   totalCents+=tot;
   const pagado=pagosPorPedido.get(p.id)||0;
   saldoPendienteCents+=Math.max(0,tot-pagado);
  }
  const ultimaCompra=aprobados.map(p=>p.entrega).filter(Boolean).sort().pop()||'';
  const diasCumple=diasHastaCumpleanos(c.cumpleanos,hoyISO);
  return {
   cliente:c,
   compras:aprobados.length,
   totalCents,
   saldoPendienteCents,
   ultimaCompra,
   diasCumple,
   aprobados,
   presupuestos:todos
  };
 });
}

export function radarCumpleanos(enriquecidos,diasMax=15){
 return (enriquecidos||[])
  .filter(e=>e.diasCumple!==null&&e.diasCumple<=diasMax)
  .sort((a,b)=>a.diasCumple-b.diasCumple);
}

export function filtrarClientes(enriquecidos,{busqueda='',segmento='todos'}={}){
 const q=normTexto(busqueda.trim());
 let list=(enriquecidos||[]).filter(e=>{
  if(!q)return true;
  const c=e.cliente;
  return normTexto([c.nombre,c.telefono,c.email,c.direccion,c.preferencias,c.alergias,c.notas].join(' ')).includes(q);
 });
 if(segmento==='frecuentes')list=list.filter(e=>e.compras>=2);
 else if(segmento==='top')list=list.filter(e=>e.totalCents>0).slice().sort((a,b)=>b.totalCents-a.totalCents).slice(0,10);
 else if(segmento==='inactivos')list=list.filter(e=>e.compras===0);
 else if(segmento==='cumpleanos')list=radarCumpleanos(list,15);
 else if(segmento==='pendientes')list=list.filter(e=>e.saldoPendienteCents>0).sort((a,b)=>b.saldoPendienteCents-a.saldoPendienteCents);
 return list;
}

export {hoyAR,fechaAR,pesos};
