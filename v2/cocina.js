// Motor puro de Herramientas Pasteleras: moldes, porciones, medidas de cocina, valor hora y energía.

export function areaMolde(forma,medida1,medida2=medida1){
 const a=Math.max(1,Number(medida1)||0),b=Math.max(1,Number(medida2)||0);
 if(forma==='redondo')return Math.PI*(a/2)*(a/2);
 if(forma==='rectangular')return a*b;
 return a*a;
}

export function factorMoldes(origen,destino){
 const a1=areaMolde(origen.forma,origen.a,origen.b);
 const a2=areaMolde(destino.forma,destino.a,destino.b);
 return Number((a2/a1).toFixed(2));
}

export function recomendarTorta(invitados,tipo='generosa'){
 const n=Math.max(1,Math.round(Number(invitados)||1));
 const gramos=tipo==='fiesta'?90:120;
 const pesoKg=Number(((n*gramos)/1000).toFixed(1));
 let estructura;
 if(n<=14)estructura='1 piso · Molde redondo 18 cm (alto)';
 else if(n<=24)estructura='1 piso · Molde redondo 22 cm (alto)';
 else if(n<=40)estructura='2 pisos · 22 cm + 16 cm';
 else if(n<=65)estructura='2 pisos · 26 cm + 18 cm';
 else if(n<=90)estructura='3 pisos · 28 cm + 22 cm + 16 cm';
 else estructura='3 pisos · 30 cm + 24 cm + 18 cm (o mesa dulce complementaria)';
 return {invitados:n,pesoKg,estructura,gramosPorPorcion:gramos};
}

export const INGREDIENTES_COCINA=[
 {id:'harina',nombre:'Harina 0000 / leudante',gPorTaza:120},
 {id:'azucar',nombre:'Azúcar común',gPorTaza:200},
 {id:'impalpable',nombre:'Azúcar impalpable',gPorTaza:120},
 {id:'manteca',nombre:'Manteca',gPorTaza:225},
 {id:'cacao',nombre:'Cacao amargo',gPorTaza:100},
 {id:'ddl',nombre:'Dulce de leche repostero',gPorTaza:300},
 {id:'crema',nombre:'Crema de leche',gPorTaza:240},
 {id:'leche',nombre:'Leche / agua',gPorTaza:240},
 {id:'aceite',nombre:'Aceite',gPorTaza:220},
 {id:'miel',nombre:'Miel / glucosa',gPorTaza:340},
 {id:'maicena',nombre:'Fécula de maíz (Maicena)',gPorTaza:125}
];

export const UNIDADES_COCINA={
 g:{etiqueta:'Gramos (g)',factorTaza:null},
 kg:{etiqueta:'Kilogramos (kg)',factorTaza:null},
 taza:{etiqueta:'Tazas (240 ml)',factorTaza:1},
 cda:{etiqueta:'Cucharadas (cda)',factorTaza:1/16},
 cdita:{etiqueta:'Cucharaditas (cdita)',factorTaza:1/48}
};

export function convertirMedidaCocina(cantidad,desde,hacia,ingredienteId='harina'){
 const q=Number(cantidad);
 if(!Number.isFinite(q)||q<0)return null;
 const ing=INGREDIENTES_COCINA.find(i=>i.id===ingredienteId)||INGREDIENTES_COCINA[0];
 const aGramos=(val,u)=>{
  if(u==='g')return val;
  if(u==='kg')return val*1000;
  const f=UNIDADES_COCINA[u]?.factorTaza;
  return f?val*f*ing.gPorTaza:null;
 };
 const desdeGramos=(g,u)=>{
  if(u==='g')return g;
  if(u==='kg')return g/1000;
  const f=UNIDADES_COCINA[u]?.factorTaza;
  return f?g/(f*ing.gPorTaza):null;
 };
 const gramos=aGramos(q,desde);
 if(gramos===null)return null;
 const res=desdeGramos(gramos,hacia);
 return res===null?null:Number(res.toFixed(2));
}

export function calcularValorHora({sueldoObjetivo,gastosFijos,horasSemanales}){
 const hrs=Math.max(1,Number(horasSemanales)||1)*4.33;
 const tot=Math.max(0,Number(sueldoObjetivo)||0)+Math.max(0,Number(gastosFijos)||0);
 return Math.round(tot/hrs);
}

export function calcularEnergiaTanda({tipoHorno='electrico',minutosHorno=45,horasFrio=12,precioKwh=150}){
 const min=Math.max(0,Number(minutosHorno)||0);
 const frio=Math.max(0,Number(horasFrio)||0);
 const kwh=Math.max(0,Number(precioKwh)||0);
 const horno=tipoHorno==='electrico'?Math.round(2.4*(min/60)*kwh):Math.round((min/60)*260);
 const heladera=Math.round(0.18*frio*kwh);
 const desgaste=450;
 return {horno,heladera,desgaste,total:horno+heladera+desgaste};
}
