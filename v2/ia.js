document.addEventListener('dulce:sesion',async({detail:db})=>{
 const $=id=>document.getElementById(id),mode=$('modo'),msg=$('mensaje'),text=$('texto'),file=$('foto');
 const hints={asesor:'Consultá sobre costos, precios o planificación. Podés hacer preguntas de seguimiento.',whatsapp:'Pegá el mensaje del cliente sin nombre ni teléfono.',receta:'Pegá los ingredientes, cantidades y pasos que tengas.',imagen:'Indicá si querés extraer una receta o los precios de una compra.',redes:'Indicá el producto, la ocasión y la red donde querés publicar.'};
 let history='';
 async function actualizar(){
  $('enviar').disabled=true;
  try{
   const {data:p,error}=await db.rpc('dc_mi_plan');
   if(error?.code==='PGRST202'){$('cuota').textContent='Falta activar SaaS.sql en Supabase para habilitar Dulce IA.';return}
   if(error||!p)throw Error();
   $('cuota').textContent=p.plan+' · '+(p.limite?Math.max(0,p.limite-p.uso)+' de '+p.limite+' consultas disponibles este mes':'IA inactiva');
   $('enviar').disabled=p.uso>=p.limite;
  }catch{$('cuota').textContent='No se pudo consultar el plan. Recargá la página.'}
 }
 actualizar();
 function configure(){
  history='';msg.textContent='';$('respuesta').hidden=true;
  $('pista').textContent=hints[mode.value];$('contexto').hidden=mode.value!=='asesor';
  $('archivo').hidden=mode.value!=='imagen';file.required=mode.value==='imagen';text.required=!file.required;
 }
 $('totales').onchange=()=>{history=''};
 mode.onchange=()=>{text.value='';file.value='';configure()};configure();
 $('copiar').onclick=async()=>{
  try{await navigator.clipboard.writeText($('resultado').value);msg.textContent='Texto copiado.'}
  catch{$('resultado').select();msg.textContent='Copiá el texto seleccionado.'}
 };
 $('consulta').onsubmit=async e=>{
  e.preventDefault();
  if($('enviar').disabled)return;
  const task=mode.value;
  $('enviar').disabled=mode.disabled=true;msg.textContent='Preparando respuesta…';$('respuesta').hidden=true;
  try{
   const body={task,text:text.value.trim(),history};
   if(task==='imagen'){
    const image=file.files[0];
    if(!image||image.size>4194304||!['image/jpeg','image/png','image/webp'].includes(image.type))throw Error('Elegí una foto JPG, PNG o WebP de hasta 4 MB.');
    body.mime=image.type;
    body.photo=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('No se pudo leer la foto.'));r.readAsDataURL(image)});
   }
   if(task==='asesor'&&$('totales').checked){
    const {cuentas,resumen}=await import('./cobros.js');
    try{body.totals=resumen(await cuentas(db))}catch{throw Error('No se pudieron consultar los cobros. Probá sin incluir los totales.')}
   }
   const {data,error}=await db.functions.invoke('dulce-ia',{body});
   if(error||!data?.answer){
    let reason;
    try{reason=(await error.context.json()).error}catch{}
    throw Error(reason||'Dulce IA no está disponible. Revisá la conexión y la configuración de la función.');
   }
   if(task==='asesor'){history=('Pregunta: '+body.text+' Respuesta: '+data.answer).slice(-3000);text.value=''}
   const result=$('resultado'),open=$('abrir');
   result.value=data.answer;
   open.hidden=!['receta','whatsapp'].includes(task);
   open.textContent=task==='receta'?'Abrir en Recetas':'Abrir en Presupuestos';
   open.href=task==='receta'?'catalogos.html?ia=receta#receta':'nuevo-presupuesto.html?ia=whatsapp';
   open.onclick=async ev=>{
    ev.preventDefault();
    const {data:{user}}=await db.auth.getUser();
    if(!user){msg.textContent='Volvé a iniciar sesión.';return}
    sessionStorage.setItem('dc-borrador-'+user.id,JSON.stringify({task,text:result.value,expires:Date.now()+300000}));
    location.assign(open.href);
   };
   $('respuesta').hidden=false;msg.textContent='Revisá cantidades, fechas e importes antes de usar el resultado.';
   result.scrollIntoView({block:'nearest'});
  }catch(err){msg.textContent=err.message}
  finally{mode.disabled=false;await actualizar()}
 };
},{once:true});
