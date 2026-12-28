export const TIPOS_MOVIMIENTO={
 entrada:'Entrada / Compra',
 salida:'Salida manual',
 merma:'Merma',
 perdida:'Pérdida',
 vencido:'Vencido',
 ajuste:'Ajuste de conteo'
};

export const SALIDAS=new Set(['salida','merma','perdida','vencido']);

export function hoyAR(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(now);
}

export function fechaAR(d){
 return d?d.split('-').reverse().join('/'):'';
}

export function pesos(cents){
 return (cents/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
}

export function formatearCantidad(valor,unidad=''){
 const n=Number(valor)||0;
 const texto=n.toLocaleString('es-AR',{maximumFractionDigits:2});
 return unidad?texto+' '+unidad:texto;
}

export function costoUnitario(ing){
 const precio=Number(ing?.precio_presentacion),cant=Number(ing?.cantidad_presentacion);
 if(!Number.isFinite(precio)||!Number.isFinite(cant)||precio<0||cant<=0)return 0;
 return precio/cant;
}

export function estadoInsumo(stockActual,stockMinimo){
 const actual=Number(stockActual)||0,min=Number(stockMinimo)||0;
 if(actual<=0)return 'sin_stock';
 if(min>0&&actual<=min)return 'bajo';
 return 'ok';
}

export function construirFilas(ingredientes,stockRows){
 const mapa=new Map((stockRows||[]).map(s=>[s.ingrediente_id,s]));
 return (ingredientes||[]).map(ing=>{
  const s=mapa.get(ing.id);
  const stockActual=Number(s?.stock_actual??0);
  const stockMinimo=Number(s?.stock_minimo??0);
  const unitario=costoUnitario(ing);
  const valorCents=Math.round(stockActual*unitario*100+1e-8);
  return {
   id:ing.id,
   nombre:ing.nombre,
   unidad:ing.unidad_base,
   presentacion:Number(ing.cantidad_presentacion)||0,
   precioPresentacion:Number(ing.precio_presentacion)||0,
   stockActual,
   stockMinimo,
   valorCents,
   estado:estadoInsumo(stockActual,stockMinimo)
  };
 });
}

export function resumenInventario(filas){
 let valorTotalCents=0,conStock=0,bajoMinimo=0;
 for(const f of filas||[]){
  valorTotalCents+=f.valorCents||0;
  if(f.stockActual>0)conStock++;
  if(f.estado==='bajo'||(f.stockMinimo>0&&f.stockActual<=f.stockMinimo))bajoMinimo++;
 }
 return {valorTotalCents,conStock,bajoMinimo,totalInsumos:(filas||[]).length};
}

export function parseNumero(raw,decimales=4){
 const text=String(raw??'').trim().replace(',','.');
 const re=new RegExp('^\\d+(?:\\.\\d{1,'+decimales+'})?$');
 if(!re.test(text))return null;
 const n=Number(text);
 return Number.isFinite(n)?n:null;
}

export function validarMovimiento({insumo,tipo,cantidad,fecha,hoy=hoyAR(),nuevoPrecio='',stockActual=0}){
 if(!insumo)throw Error('Elegí un ingrediente.');
 if(!TIPOS_MOVIMIENTO[tipo])throw Error('Elegí un tipo de movimiento válido.');
 const qty=parseNumero(cantidad,4);
 if(qty===null||(tipo==='ajuste'?qty<0:qty<=0))throw Error(tipo==='ajuste'?'Ingresá un stock válido (0 o mayor).':'Ingresá una cantidad mayor a cero.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha||''))||fecha>hoy)throw Error('Usá una fecha válida que no sea futura.');
 if(SALIDAS.has(tipo)&&qty>Number(stockActual||0)+1e-9){
  throw Error('Stock insuficiente para esa salida. Usá Ajuste de conteo si necesitás corregir el stock.');
 }
 let precio=null;
 const precioRaw=String(nuevoPrecio??'').trim();
 if(precioRaw!==''){
  if(tipo!=='entrada')throw Error('El precio solo puede actualizarse en entradas o compras.');
  precio=parseNumero(precioRaw,2);
  if(precio===null||precio<=0)throw Error('Ingresá un precio válido mayor a cero (hasta dos decimales).');
 }
 return {insumo,tipo,qty,fecha,precio};
}

export function esTablaFaltante(error){
 const code=String(error?.code||''),msg=String(error?.message||'');
 return ['PGRST202','PGRST205','42P01','42883'].includes(code)||/inventario_(config|stock|movimientos|registrar|configurar|minimo)_dc/i.test(msg);
}
