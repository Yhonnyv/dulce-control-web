// Motor puro compartido para Modo Cocina Manos Libres y Simulador "Armá tu Mesa Dulce" por Presupuesto.
import {recomendarTorta,factorMoldes} from './cocina.js';

// ==================== 1. MODO COCINA MANOS LIBRES ====================

export function parsearPasosProcedimiento(texto){
 const raw=String(texto||'').trim();
 if(!raw)return [];
 const lineas=raw.split(/\r?\n+/).map(l=>l.replace(/^\s*(?:\d+[\.\)\-]|[\-\*•])\s*/,'').trim()).filter(Boolean);
 const base=lineas.length>1?lineas:raw.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ0-9])/).map(s=>s.trim()).filter(Boolean);
 return base.map((textoPaso,idx)=>({
  numero:idx+1,
  texto:textoPaso,
  minutosSugeridos:detectarMinutosEnTexto(textoPaso)
 }));
}

export function detectarMinutosEnTexto(texto){
 const s=String(texto||'').toLowerCase();
 // Rango tipo "35 a 40 minutos" o "35 y 40 min" -> promedio entero
 const mRange=s.match(/(\d+(?:[.,]\d+)?)\s*(?:a|y|-|–)\s*(\d+(?:[.,]\d+)?)\s*(?:min(?:utos?)?|m\b)/i);
 if(mRange){
  const a=Number(mRange[1].replace(',','.')),b=Number(mRange[2].replace(',','.'));
  if(a>0&&b>0)return Math.round((a+b)/2);
 }
 const mMin=s.match(/(\d+(?:[.,]\d+)?)\s*(?:minutos?|mins?\b)/i);
 if(mMin){
  const v=Number(mMin[1].replace(',','.'));
  if(v>0&&v<=600)return Math.round(v);
 }
 const mHora=s.match(/(\d+(?:[.,]\d+)?)\s*(?:horas?|hs?\b)/i);
 if(mHora){
  const v=Number(mHora[1].replace(',','.'));
  if(v>0&&v<=24)return Math.round(v*60);
 }
 return null;
}

export function escalarListaIngredientes(componentes,factor=1){
 const f=Math.max(0.1,Number(factor)||1);
 return (componentes||[]).map(c=>{
  const base=Number(c.cantidad||0);
  const esc=base*f;
  const cant=esc>=100?Math.round(esc):esc>=10?Number(esc.toFixed(1)):Number(esc.toFixed(2));
  return {
   id:c.id||c.nombre,
   nombre:c.nombre||'Ingrediente',
   unidad:c.unidad||'',
   cantidadBase:base,
   cantidad:cant,
   subreceta:c.subreceta||''
  };
 });
}

export function formatearReloj(segundos){
 const s=Math.max(0,Math.ceil(Number(segundos)||0));
 const h=Math.floor(s/3600);
 const m=Math.floor((s%3600)/60);
 const r=s%60;
 const pad=n=>String(n).padStart(2,'0');
 return h>0?`${h}:${pad(m)}:${pad(r)}`:`${pad(m)}:${pad(r)}`;
}

// ==================== 2. SIMULADOR "ARMÁ TU MESA DULCE" ====================

export const ESTILOS_MESA={
 clasica:{etiqueta:'Clásica (2-3 bocados/persona)',bocadosPorInvitado:2.5,tipoTorta:'fiesta'},
 completa:{etiqueta:'Completa (3-4 bocados/persona)',bocadosPorInvitado:3.5,tipoTorta:'generosa'},
 abundante:{etiqueta:'Premium / Abundante (5 bocados/persona)',bocadosPorInvitado:5,tipoTorta:'generosa'}
};

// Catálogo base editable de pastelería argentina (se complementa con productos/plantillas reales del taller)
export const CATALOGO_MESA_BASE=[
 {id:'alfajores',nombre:'Alfajorcitos de maicena',tipo:'bocado',paquete:12,precioPaquete:13500,costoPaquete:5200,destacado:true},
 {id:'brownies',nombre:'Cuadraditos de brownie con nuez',tipo:'bocado',paquete:12,precioPaquete:16800,costoPaquete:6800,destacado:true},
 {id:'shots',nombre:'Shots dulces (chocotorta / oreo / lemon)',tipo:'bocado',paquete:12,precioPaquete:22000,costoPaquete:9200,destacado:true},
 {id:'cupcakes',nombre:'Cupcakes decorados con buttercream',tipo:'bocado',paquete:12,precioPaquete:24000,costoPaquete:9600,destacado:false},
 {id:'cookies',nombre:'Cookies temáticas decoradas',tipo:'bocado',paquete:12,precioPaquete:26000,costoPaquete:10200,destacado:false},
 {id:'lemon',nombre:'Mini lemon pie / tartaletas frutales',tipo:'bocado',paquete:12,precioPaquete:21500,costoPaquete:8800,destacado:true},
 {id:'cakepops',nombre:'Cakepops bañados en chocolate',tipo:'bocado',paquete:12,precioPaquete:19000,costoPaquete:7400,destacado:false},
 {id:'macarons',nombre:'Macarons rellenos de ganache',tipo:'bocado',paquete:12,precioPaquete:28000,costoPaquete:12500,destacado:false}
];

export function estimarTortaMesa(invitados,tipo='generosa',precioKg=26000,costoKg=10500){
 const rec=recomendarTorta(invitados,tipo);
 const kg=Math.max(1,rec.pesoKg);
 const precio=Math.round(kg*Math.max(1000,Number(precioKg)||26000)/100)*100;
 const costo=Math.round(kg*Math.max(500,Number(costoKg)||10500)/100)*100;
 return {
  id:'torta-principal',
  nombre:`Torta principal (${rec.pesoKg} kg · ${rec.estructura})`,
  tipo:'torta',
  cantidad:1,
  unidadesPorItem:rec.invitados,
  precioUnitario:precio,
  costoUnitario:costo,
  pesoKg:rec.pesoKg,
  estructura:rec.estructura
 };
}

export function evaluarCombinacionMesa(items,invitados,presupuestoTope){
 let totalPrecio=0,totalCosto=0,totalBocados=0,tieneTorta=false;
 for(const it of items||[]){
  const q=Math.max(0,Number(it.cantidad)||0);
  if(!q)continue;
  totalPrecio+=q*(Number(it.precioUnitario)||0);
  totalCosto+=q*(Number(it.costoUnitario)||0);
  if(it.tipo==='torta')tieneTorta=true;
  else totalBocados+=q*(Number(it.paquete||it.unidadesPorItem||1));
 }
 const ganancia=totalPrecio-totalCosto;
 const margenPct=totalPrecio>0?Number(((ganancia/totalPrecio)*100).toFixed(1)):0;
 const diferenciaTope=(Number(presupuestoTope)||0)-totalPrecio;
 const bocadosPorInvitado=invitados>0?Number((totalBocados/invitados).toFixed(1)):0;
 return {
  totalPrecio:Math.round(totalPrecio),
  totalCosto:Math.round(totalCosto),
  ganancia:Math.round(ganancia),
  margenPct,
  diferenciaTope:Math.round(diferenciaTope),
  dentroDeTope:totalPrecio<=(Number(presupuestoTope)||0),
  totalBocados,
  bocadosPorInvitado,
  tieneTorta,
  porInvitado:invitados>0?Math.round(totalPrecio/invitados):0
 };
}

function construirPropuesta({titulo,subtitulo,bocadosOrdenados,torta,invitados,presupuestoTope,bocadosObjetivo,priorizarVariedad=false}){
 const items=[];
 let disponible=Number(presupuestoTope)||0;
 if(torta){
  items.push({...torta,cantidad:1});
  disponible-=torta.precioUnitario;
 }
 const elegidos=new Map();
 let bocadosActuales=0;

 const sumarPaquete=b=>{
  const cur=elegidos.get(b.id);
  if(cur)cur.cantidad+=1;
  else elegidos.set(b.id,{id:b.id,nombre:b.nombre,tipo:'bocado',paquete:b.paquete,precioUnitario:b.precioPaquete,costoUnitario:b.costoPaquete,cantidad:1});
  disponible-=b.precioPaquete;
  bocadosActuales+=b.paquete;
 };

 // Primera pasada: variedad dentro del presupuesto
 const limiteTipos=priorizarVariedad?Math.min(5,bocadosOrdenados.length):Math.min(3,bocadosOrdenados.length);
 const candidatos=bocadosOrdenados.slice(0,Math.max(limiteTipos,1));

 if(disponible>0){
  // 1 paquete de cada tipo preferido si entra
  for(const b of candidatos){
   if(b.precioPaquete<=disponible&&bocadosActuales<bocadosObjetivo*1.25){
    sumarPaquete(b);
   }
  }
  // Relleno iterativo hasta acercarse al objetivo de bocados sin pasarse del tope
  let progreso=true;
  let guard=0;
  while(progreso&&disponible>0&&bocadosActuales<bocadosObjetivo&&guard<40){
   progreso=false;guard++;
   for(const b of bocadosOrdenados){
    if(b.precioPaquete<=disponible&&bocadosActuales<bocadosObjetivo){
     sumarPaquete(b);
     progreso=true;
     if(bocadosActuales>=bocadosObjetivo)break;
    }
   }
  }
 }

 const listaFinal=[...items,...elegidos.values()];
 const metricas=evaluarCombinacionMesa(listaFinal,invitados,presupuestoTope);
 return {titulo,subtitulo,items:listaFinal,metricas};
}

export function generarPropuestasMesaDulce({
 invitados=30,
 presupuestoTope=180000,
 estilo='completa',
 incluirTorta=true,
 margenMinimo=45,
 precioKgTorta=26000,
 costoKgTorta=10500,
 catalogo=CATALOGO_MESA_BASE
}){
 const nInv=Math.max(5,Math.round(Number(invitados)||30));
 const tope=Math.max(10000,Math.round(Number(presupuestoTope)||100000));
 const conf=ESTILOS_MESA[estilo]||ESTILOS_MESA.completa;
 const bocadosObjetivo=Math.max(12,Math.round(nInv*conf.bocadosPorInvitado));
 const torta=incluirTorta?estimarTortaMesa(nInv,conf.tipoTorta,precioKgTorta,costoKgTorta):null;

 const activos=(catalogo||CATALOGO_MESA_BASE)
  .filter(b=>b.precioPaquete>0&&b.paquete>0)
  .map(b=>({
   ...b,
   margenPct:((b.precioPaquete-(b.costoPaquete||0))/b.precioPaquete)*100,
   precioPorBocado:b.precioPaquete/b.paquete
  }));

 const rentables=activos.filter(b=>b.margenPct>=Number(margenMinimo||0));
 const pool=rentables.length>=2?rentables:activos;

 // 1) Equilibrada: destacados primero, relación precio/bocado amigable
 const ordEquilibrada=[...pool].sort((a,b)=>(b.destacado?1:0)-(a.destacado?1:0)||a.precioPorBocado-b.precioPorBocado);
 // 2) Mayor variedad: paquetes más accesibles primero para meter más sabores distintos
 const ordVariedad=[...pool].sort((a,b)=>a.precioPaquete-b.precioPaquete||b.margenPct-a.margenPct);
 // 3) Máxima rentabilidad: mayor margen % para el taller
 const ordRentable=[...pool].sort((a,b)=>b.margenPct-a.margenPct||a.precioPorBocado-b.precioPorBocado);

 const propuestas=[
  construirPropuesta({
   titulo:'Equilibrada (Recomendada)',
   subtitulo:'Balance ideal entre presencia visual, variedad y margen saludable.',
   bocadosOrdenados:ordEquilibrada,torta,invitados:nInv,presupuestoTope:tope,bocadosObjetivo,priorizarVariedad:false
  }),
  construirPropuesta({
   titulo:'Mayor Variedad de Mesa',
   subtitulo:'Prioriza más sabores distintos para una mesa dulce bien surtida.',
   bocadosOrdenados:ordVariedad,torta,invitados:nInv,presupuestoTope:tope,bocadosObjetivo:Math.round(bocadosObjetivo*1.1),priorizarVariedad:true
  }),
  construirPropuesta({
   titulo:'Máxima Rentabilidad',
   subtitulo:'Prioriza los bocados con mejor margen para tu taller dentro del mismo tope.',
   bocadosOrdenados:ordRentable,torta,invitados:nInv,presupuestoTope:tope,bocadosObjetivo,priorizarVariedad:false
  })
 ];

 const alertaTopeBajo=Boolean(torta&&torta.precioUnitario>tope);
 return {
  invitados:nInv,
  presupuestoTope:tope,
  bocadosObjetivo,
  alertaTopeBajo,
  tortaBase:torta,
  propuestas
 };
}

export function mensajeWhatsAppMesa({titulo,items,metricas,invitados,negocio=''}){
 const money=n=>'$'+Math.round(Number(n)||0).toLocaleString('es-AR');
 const lineas=(items||[]).filter(i=>i.cantidad>0).map(i=>{
  if(i.tipo==='torta')return `• ${i.nombre}: ${money(i.precioUnitario)}`;
  const u=i.cantidad*(i.paquete||1);
  return `• ${u} ${i.nombre} (${i.cantidad} doc/pack): ${money(i.cantidad*i.precioUnitario)}`;
 });
 return [
  `Hola! Te paso una propuesta de Mesa Dulce para ${invitados} personas`+(negocio?` de ${negocio}`:'')+':',
  '',
  `*${titulo}*`,
  ...lineas,
  '',
  `Total estimado: *${money(metricas.totalPrecio)}* (${money(metricas.porInvitado)} por invitado · ${metricas.totalBocados} bocados`+(metricas.tieneTorta?' + torta principal':'')+').',
  'Si te gusta esta combinación, la reservamos con seña o la ajustamos a tus sabores favoritos.'
 ].join('\n');
}

export {factorMoldes,recomendarTorta};
