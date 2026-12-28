export const PLANES=[
 {codigo:'Básico',cupo:0,resumen:'Gestión completa del taller, recetario, presupuestos, pedidos y pagos.'},
 {codigo:'Profesional',cupo:100,resumen:'Todo el taller más 100 consultas mensuales de Dulce IA.'},
 {codigo:'Premium',cupo:500,resumen:'Todo el taller más 500 consultas mensuales de Dulce IA.'}
];

export const ERRORES_VALIDACION=[
 'Revisá plan, vigencia y cobro',
 'Cambio simultáneo. Actualizá el panel.',
 'Solo administración',
 'Negocio inexistente'
];

export function hoyAR(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(now);
}

export function fechaAR(d){
 return d?d.split('-').reverse().join('/'):'';
}

export function estadoPlan(p,hoy=hoyAR()){
 if(!p)return 'Sin resultados';
 const vencido=Boolean(!p.cortesia&&!p.suspendida&&p.plan!=='Básico'&&p.vence&&p.vence<hoy);
 const vigencia=p.suspendida?'IA suspendida':p.cortesia?'Cortesía':p.vence?(vencido?'Venció el ':'Vence el ')+fechaAR(p.vence):'Sin vencimiento';
 const cupo=p.limite?p.uso+' de '+p.limite+' consultas usadas':'IA inactiva';
 return [p.plan,vigencia,cupo].join(' · ');
}

export function mensajeErrorPlan(error){
 if(error?.code==='PGRST202')return {seguro:true,texto:'Falta ejecutar SaaS.sql en Supabase para habilitar la administración de planes.'};
 const known=ERRORES_VALIDACION.find(m=>error?.message?.includes(m));
 if(known)return {seguro:true,texto:known};
 return {seguro:false,texto:'No se pudo verificar el resultado. Recargá y revisá el historial antes de repetir un cobro.'};
}
