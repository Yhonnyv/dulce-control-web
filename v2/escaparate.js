export const CATEGORIAS_CATALOGO=[
 'Tortas Clásicas','Tortas de Evento','Tartas y Pies','Boxes y Mesa Dulce','Pastelería Seca','Cupcakes y Cookies'
];

export function limpiarSlug(raw){
 return String(raw||'')
  .normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase()
  .replace(/[^a-z0-9-]+/g,'-')
  .replace(/-+/g,'-')
  .replace(/^-+|-+$/g,'')
  .slice(0,50);
}

export function validarSlug(slug){
 return /^[a-z0-9][a-z0-9-]{2,49}$/.test(String(slug||''));
}

export function limpiarWhatsapp(raw){
 return String(raw||'').replace(/\D+/g,'').slice(0,20);
}

export function urlVidrieraPublica(slug,loc=globalThis.location){
 const base=loc?new URL(loc.pathname.includes('/secciones/')?'../vidriera.html':'vidriera.html',loc.href):new URL('https://yhonnyv.github.io/dulce-control-web/v2/vidriera.html');
 base.search='';base.hash='';
 base.searchParams.set('t',slug);
 return base.href;
}

export function urlFotoPublica(projectUrl,fotoPath){
 if(!projectUrl||!fotoPath)return '';
 const cleanBase=String(projectUrl).replace(/\/+$/,'');
 return cleanBase+'/storage/v1/object/public/catalogo-fotos/'+fotoPath.split('/').map(encodeURIComponent).join('/');
}

export function pesosCatalogo(valor){
 const n=Number(valor);
 if(!Number.isFinite(n))return '';
 return n.toLocaleString('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0});
}

export function calcularSugeridoReceta(costoLotePesos,t={}){
 const rawCents=Math.round(Number(costoLotePesos)*100+1e-8);
 if(!Number.isFinite(rawCents)||rawCents<0)return null;
 const labor=Math.round((Number(t?.hora)||0)*(Number(t?.labor)||0)*100/60);
 const total=Math.round(rawCents+labor+100*((Number(t?.indirectos)||0)+(Number(t?.envase)||0)));
 const margen=Math.min(95,Math.max(0,Number(t?.margen??30)||0));
 const suggested=Math.round(total/Math.max(.05,1-margen/100));
 return {costoTotal:total/100,sugerido:Math.round(suggested/100),margen};
}

export function parametrosPlantilla(comp){
 if(!comp||!Array.isArray(comp.lineas)||!comp.lineas.length)return null;
 const lineas=comp.lineas
  .filter(l=>l&&l.id&&(l.tipo==='receta'||l.tipo==='material')&&Number(l.cantidad)>0)
  .map(l=>({tipo:l.tipo,id:l.id,cantidad:Number(l.cantidad)}));
 if(!lineas.length)return null;
 return {
  lineas,
  factor:Math.max(1,Number(comp.factor)||1),
  trabajo:Math.max(0,Number(comp.trabajo)||0),
  porciones:Math.max(1,Math.round(Number(comp.porciones)||1))
 };
}

export function mensajeConsultaProducto({negocio,producto,cliente,fecha,porciones,notas}){
 const lines=[
  'Hola'+(negocio?' '+negocio:'')+'! Te consulto desde tu Catálogo Digital:',
  '• Producto: '+producto
 ];
 if(cliente)lines.push('• Nombre: '+cliente);
 if(fecha)lines.push('• Fecha estimada: '+fecha.split('-').reverse().join('/'));
 if(porciones)lines.push('• Porciones / invitados: '+porciones);
 if(notas)lines.push('• Detalles: '+notas);
 return lines.join('\n');
}
