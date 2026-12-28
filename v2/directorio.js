import {hoyAR,fechaAR,pesos} from './stock.js';

export function normProv(s){
 return String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
}

export function telefonoProveedorWA(tel){
 const digits=String(tel||'').replace(/\D+/g,'');
 if(!digits)return '';
 if(digits.startsWith('0'))return '549'+digits.slice(1);
 if(digits.length>=11)return digits;
 return '549'+digits;
}

export function filtrarProveedores(lista,q=''){
 const term=normProv(q.trim());
 if(!term)return lista||[];
 return (lista||[]).filter(p=>normProv([p.nombre,p.contacto,p.rubro,p.dias_entrega,p.notas].join(' ')).includes(term));
}

export function resumenDeudaProveedores(lista){
 let deudaCents=0,conDeuda=0;
 for(const p of lista||[]){
  const c=Math.round(Number(p.saldo_adeudado||0)*100+1e-8);
  if(c>0){deudaCents+=c;conDeuda++}
 }
 return {deudaCents,conDeuda,total:(lista||[]).length};
}

export function mensajePedidoWhatsApp({proveedor,negocio='',detalle=''}){
 const saludo='Hola'+(proveedor?.contacto?' '+proveedor.contacto:'')+'!'
  +(negocio?' Te escribo de '+negocio+'.':'');
 if(!detalle.trim())return saludo+' Quería consultar precios y disponibilidad para un pedido.';
 return saludo+'\nTe paso nuestro pedido:\n'+detalle.trim();
}

export {hoyAR,fechaAR,pesos};
