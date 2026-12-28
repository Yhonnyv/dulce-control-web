document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {hoyAR,fechaAR,estadoPlan,mensajeErrorPlan}=await import('./planes.js');
 const $=id=>document.getElementById(id),show=(id,v)=>$(id).textContent=v;
 const money=n=>n.toLocaleString('es-AR',{style:'currency',currency:'ARS'});
 const today=hoyAR();
 let accounts=[],busy=false;
 function rules(){
  const basic=$('nivel').value==='Básico';
  $('gratis').disabled=$('extra').disabled=basic;
  if(basic){$('gratis').checked=false;$('extra').value=0}
  $('vence').disabled=basic||$('gratis').checked;
  $('vence').required=!$('vence').disabled&&!$('pausa').checked;
  $('vence').min=$('vence').required?today:'';
  $('monto').disabled=$('vence').disabled||$('pausa').checked;
  if($('monto').disabled)$('monto').value=0;
 }
 function select(){
  const p=accounts.find(a=>a.id===$('negocio').value);
  $('asignar').hidden=!p;
  show('estado',estadoPlan(p,today));
  if(!p)return;
  $('nivel').value=p.plan;$('gratis').checked=p.cortesia;$('pausa').checked=p.suspendida;
  $('extra').value=p.extra;$('vence').value=p.vence||'';$('monto').value=0;
  rules();
 }
 function filter(){
  const id=$('negocio').value,q=$('buscar').value.trim().toLowerCase();
  const options=accounts.map(a=>new Option([a.nombre,a.correo||a.id].filter(Boolean).join(' · '),a.id)).filter(o=>o.text.toLowerCase().includes(q));
  $('negocio').replaceChildren(...options);
  if(options.some(o=>o.value===id))$('negocio').value=id;
  select();
 }
 async function rpc(name,args={}){
  const {data,error}=await db.rpc(name,args);
  if(error)throw error;
  if(!data)throw Error('Sin respuesta');
  return data;
 }
 async function load(name){
  const p=await rpc('dc_mi_plan',name?{nombre_negocio:name}:{});
  $('cuenta').hidden=false;$('nombre').value=p.nombre;
  show('plan',p.plan);show('detalle',estadoPlan(p,today));
  $('consumo').max=p.limite||1;$('consumo').value=p.limite?p.uso:0;
  show('saldo',p.limite?'Te quedan '+Math.max(0,p.limite-p.uso)+' consultas. El contador se reinicia el '+fechaAR(p.renueva)+'.':'Podés seguir usando el taller.');
  $('admin').hidden=!p.admin;
  if(!p.admin)return;
  const panel=await rpc('dc_panel');
  accounts=panel.cuentas;
  show('cantidad',accounts.length);show('ingresos',money(panel.ingresos));
  $('historial').replaceChildren(...panel.historial.map(h=>{
   const li=document.createElement('li');
   li.textContent=[new Date(h.fecha).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}),accounts.find(a=>a.id===h.negocio)?.correo||h.negocio,estadoPlan(h.detalle,today),money(h.importe)].join(' · ');
   return li;
  }));
  filter();
 }
 async function run(action,message=''){
  if(busy)return;
  busy=true;$('admin').inert=$('cuenta').inert=true;
  show('aviso','Actualizando…');show('resultado','');
  try{await action();show('aviso',message);show('resultado',message)}
  catch(err){
   const info=mensajeErrorPlan(err);
   if(!info.seguro){$('asignar').hidden=true;accounts=[]}
   show('aviso',info.texto);show('resultado',info.texto);
  }finally{busy=false;$('admin').inert=$('cuenta').inert=false}
 }
 $('actualizar').onclick=()=>run(()=>load());
 $('perfil').onsubmit=e=>{e.preventDefault();run(()=>load($('nombre').value.trim()),'Perfil actualizado.')};
 $('buscar').oninput=filter;$('negocio').onchange=select;
 for(const id of ['nivel','gratis','pausa'])$(id).onchange=rules;
 $('asignar').onsubmit=e=>{
  e.preventDefault();
  const p=accounts.find(a=>a.id===$('negocio').value);
  if(!p||busy)return;
  const args={destino:p.id,version_actual:p.revision,operacion_id:crypto.randomUUID(),nuevo_plan:$('nivel').value,gratis:$('gratis').checked,pausa:$('pausa').checked,hasta:$('vence').value||null,adicional:Number($('extra').value),monto:Number($('monto').value)};
  if(confirm('¿Guardar '+args.nuevo_plan+' para '+(p.correo||p.id)+' y registrar '+money(args.monto)+'?'))
   run(async()=>{await rpc('dc_asignar',args);await load()},'Suscripción guardada.');
 };
 await run(()=>load());
},{once:true});
