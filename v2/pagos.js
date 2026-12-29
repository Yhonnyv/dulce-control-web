document.addEventListener('dulce:sesion',async({detail:db})=>{
 const [{cuentas,resumen,pesos,nuevoPago},{extraerItemsMultiples}]=await Promise.all([import('./cobros.js'),import('./multiples.js')]);
 const $=id=>document.getElementById(id),pick=$('orden'),form=$('cobro'),status=$('mensaje');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).format(new Date());
 $('fecha').max=$('fecha').value=today;
 let rows=[],id=new URLSearchParams(location.search).get('pedido'),op=crypto.randomUUID(),busy=false;
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 const selected=()=>rows.find(p=>p.id===pick.value);
 function draw(){
  const p=selected();
  $('historial').replaceChildren();
  form.hidden=!p||p.resta<=0||p.etapa==='Cancelado';
  const estadoLabel=p?.eliminado
   ?(p.sena_devuelta===false?'Eliminado · Seña retenida (contabilizada)':p.sena_devuelta===true?'Eliminado · Seña devuelta (anulada)':'Eliminado')
   :p?.etapa;
  const itemsMulti=p?extraerItemsMultiples(p):[];
  const multiTxt=itemsMulti.length>=2
   ?'Incluye ('+itemsMulti.length+'): '+itemsMulti.map(it=>it.pedido+(it.total!=null?' ('+pesos(Math.round(it.total*100))+')':'')).join(' + ')
   :'';
  $('detalle').textContent=p?[p.pedido,estadoLabel,'Total '+pesos(Math.round(p.total*100)),'Cobrado '+pesos(p.cobrado),p.etapa==='Cancelado'?(p.sena_devuelta===false?'La seña retenida suma en Cobros registrados y no genera deuda pendiente.':'Revisá los cobros si corresponde devolver dinero.'):'Resta '+pesos(p.resta),multiTxt].filter(Boolean).join(' · '):'Agregá un pedido en Pedidos y producción.';
  if(!p)return;
  $('importe').value='';$('importe').max=(p.resta/100).toFixed(2);
  $('tipo').value=p.cobrado?'Abono':'Seña';
  if(!p.pagos.length)$('historial').textContent='Sin cobros registrados.';
  for(const m of p.pagos){
   const li=document.createElement('li');
   li.textContent=[m.fecha.split('-').reverse().join('/'),m.tipo,m.medio,pesos(Math.round(m.importe*100))].join(' · ');
   if(m.anulado)li.append(' · Anulado');
   else{
    const b=document.createElement('button');b.textContent='Anular';
    b.onclick=()=>{if(confirm('¿Anular el registro de '+pesos(Math.round(m.importe*100))+' de '+p.cliente+'? Esto no devuelve dinero.'))save(()=>db.from('pagos_dc').update({anulado:true}).eq('id',m.id).eq('anulado',false).select('id').single(),'Registro anulado.')};
    li.append(b);
   }
   $('historial').append(li);
  }
 }
 async function load(){
  rows=await cuentas(db);
  const r=resumen(rows);
  $('cobrado').textContent=pesos(r.cobrado);$('pendiente').textContent=pesos(r.resta);
  pick.replaceChildren(...rows.map(p=>new Option([p.cliente,p.pedido,p.entrega?p.entrega.split('-').reverse().join('/'):'',p.eliminado?(p.sena_devuelta===false?'Seña retenida':'Eliminado'):p.id.slice(0,6)].filter(Boolean).join(' · '),p.id)));
  if(rows.some(p=>p.id===id))pick.value=id;
  pick.disabled=!rows.length;draw();
 }
 async function save(action,message){
  if(busy)return;
  busy=true;id=pick.value;$('panel').inert=true;status.textContent='Guardando…';
  let done=false;
  try{
   const {error}=await action();
   if(error)throw error;
   done=true;op=crypto.randomUUID();
   await load();status.textContent=message;
  }catch{
   status.textContent=done?'Guardado. Actualizá para ver el saldo.':'No se pudo confirmar el registro. Actualizá y revisá el historial antes de reintentar.';
   form.hidden=true;$('historial').replaceChildren();pick.disabled=true;
  }finally{busy=false;$('panel').inert=false}
 }
 $('tipo').onchange=()=>{$('importe').value=$('tipo').value==='Saldo'?$('importe').max:''};
 pick.onchange=()=>{op=crypto.randomUUID();status.textContent='';draw()};
 form.onsubmit=e=>{
  e.preventDefault();
  try{
   const p=selected(),record=nuevoPago(p,$('importe').value,$('tipo').value,$('medio').value,$('fecha').value,op);
   if(confirm('¿Registrar '+pesos(Math.round(record.importe*100))+' de '+p.cliente+' por '+record.medio+'?'))
    save(()=>db.from('pagos_dc').insert(record).select('id').single(),'Cobro registrado.');
  }catch(e){status.textContent=e.message}
 };
 try{await load();status.textContent=''}catch{status.textContent='No se pudo leer el historial. Revisá la conexión y la instalación de Pagos.sql.'}
},{once:true});
