document.addEventListener('dulce:sesion',async()=>{
 const {
  factorMoldes,recomendarTorta,INGREDIENTES_COCINA,UNIDADES_COCINA,
  convertirMedidaCocina,calcularValorHora,calcularEnergiaTanda
 }=await import('./cocina.js');

 const $=id=>document.getElementById(id);
 const ars=n=>Math.round(n).toLocaleString('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0});

 // 1. Moldes
 function calcMoldes(){
  $('wrap-b1').hidden=$('m-f1').value!=='rectangular';
  $('wrap-b2').hidden=$('m-f2').value!=='rectangular';
  const f=factorMoldes(
   {forma:$('m-f1').value,a:$('m-a1').value,b:$('m-b1').value},
   {forma:$('m-f2').value,a:$('m-a2').value,b:$('m-b2').value}
  );
  $('res-molde').textContent='× '+f.toLocaleString('es-AR');
  $('txt-molde').textContent='Multiplicá todos los ingredientes de tu receta por '+f.toLocaleString('es-AR')+'.';
 }
 for(const id of ['m-f1','m-a1','m-b1','m-f2','m-a2','m-b2'])$(id).oninput=calcMoldes;
 calcMoldes();

 // 2. Invitados
 let tipoPorcion='generosa';
 function calcTorta(){
  const r=recomendarTorta($('inv-rango').value,tipoPorcion);
  $('lbl-inv').textContent=r.invitados;
  $('res-torta').textContent=r.estructura;
  $('res-peso').textContent='Peso total estimado: '+r.pesoKg.toLocaleString('es-AR')+' kg ('+r.gramosPorPorcion+' g por persona)';
  $('porc-fiesta').setAttribute('aria-pressed',String(tipoPorcion==='fiesta'));
  $('porc-generosa').setAttribute('aria-pressed',String(tipoPorcion==='generosa'));
 }
 $('inv-rango').oninput=calcTorta;
 $('porc-fiesta').onclick=()=>{tipoPorcion='fiesta';calcTorta()};
 $('porc-generosa').onclick=()=>{tipoPorcion='generosa';calcTorta()};
 calcTorta();

 // 3. Unidades cocina
 for(const ing of INGREDIENTES_COCINA)$('u-ing').add(new Option(ing.nombre,ing.id));
 for(const [k,v] of Object.entries(UNIDADES_COCINA)){
  $('u-desde').add(new Option(v.etiqueta,k));
  $('u-hacia').add(new Option(v.etiqueta,k));
 }
 $('u-desde').value='taza';$('u-hacia').value='g';
 function calcUnidad(){
  const res=convertirMedidaCocina($('u-cant').value,$('u-desde').value,$('u-hacia').value,$('u-ing').value);
  const label=UNIDADES_COCINA[$('u-hacia').value]?.etiqueta||$('u-hacia').value;
  $('res-unidad').textContent=res===null?'—':res.toLocaleString('es-AR',{maximumFractionDigits:2})+' '+label;
 }
 for(const id of ['u-ing','u-cant','u-desde','u-hacia'])$(id).oninput=calcUnidad;
 calcUnidad();

 // 4. Valor hora
 function calcVh(){
  const v=calcularValorHora({sueldoObjetivo:$('vh-sueldo').value,gastosFijos:$('vh-fijos').value,horasSemanales:$('vh-horas').value});
  $('res-vh').textContent=ars(v)+' / hora';
 }
 for(const id of ['vh-sueldo','vh-fijos','vh-horas'])$(id).oninput=calcVh;
 calcVh();

 // 5. Energía horno y frío
 function calcEnergia(){
  const e=calcularEnergiaTanda({tipoHorno:$('en-horno').value,minutosHorno:$('en-min').value,horasFrio:$('en-frio').value,precioKwh:$('en-kwh').value});
  $('res-energia').textContent=ars(e.total);
  $('txt-energia').textContent='Horno '+ars(e.horno)+' · Heladera '+ars(e.heladera)+' · Desgaste de equipo '+ars(e.desgaste);
 }
 for(const id of ['en-horno','en-min','en-frio','en-kwh'])$(id).oninput=calcEnergia;
 calcEnergia();

 // 6. Temporizadores simultáneos
 let timers=[
  {id:'t1',label:'Bizcochuelo 20 cm',total:35*60,left:35*60,running:false,deadline:0},
  {id:'t2',label:'Reposo ganache en frío',total:20*60,left:20*60,running:false,deadline:0}
 ];
 function beep(){
  try{
   const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
   const ctx=new Ctx(),osc=ctx.createOscillator(),g=ctx.createGain();
   osc.frequency.value=880;g.gain.setValueAtTime(0.15,ctx.currentTime);
   g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.6);
   osc.connect(g);g.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.6);
  }catch{}
 }
 const reloj=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
 function renderTimers(){
  const box=$('lista-timers');box.replaceChildren();
  for(const t of timers){
   const row=document.createElement('div');row.className='hr-timer-row'+(t.left===0?' fin':'');
   const left=document.createElement('div');
   const name=document.createElement('strong');name.textContent=t.label;name.style.display='block';
   const clock=document.createElement('span');clock.className='hr-reloj';clock.textContent=t.left===0?'¡Listo!':reloj(t.left);
   left.append(name,clock);
   const ops=document.createElement('div');ops.className='hr-timer-ops';
   const toggle=document.createElement('button');toggle.type='button';
   toggle.textContent=t.running?'Pausar':t.left===0?'Finalizado':'Iniciar';
   toggle.disabled=t.left===0;
   toggle.onclick=()=>{
    if(t.running){t.left=Math.max(0,Math.ceil((t.deadline-Date.now())/1000));t.running=false}
    else{t.deadline=Date.now()+t.left*1000;t.running=true}
    renderTimers();
   };
   const reset=document.createElement('button');reset.type='button';reset.textContent='Reiniciar';
   reset.onclick=()=>{t.running=false;t.left=t.total;renderTimers()};
   const del=document.createElement('button');del.type='button';del.textContent='Quitar';
   del.onclick=()=>{timers=timers.filter(x=>x.id!==t.id);renderTimers()};
   ops.append(toggle,reset,del);
   row.append(left,ops);box.append(row);
  }
 }
 setInterval(()=>{
  let changed=false;
  for(const t of timers){
   if(!t.running)continue;
   const next=Math.max(0,Math.ceil((t.deadline-Date.now())/1000));
   if(next!==t.left){t.left=next;changed=true}
   if(next===0){t.running=false;beep();$('aviso-timer').textContent='Temporizador finalizado: '+t.label;changed=true}
  }
  if(changed)renderTimers();
 },500);
 $('form-timer').onsubmit=e=>{
  e.preventDefault();
  const label=$('t-label').value.trim(),mins=Math.max(1,Math.min(480,Math.round(Number($('t-min').value)||1)));
  if(!label)return;
  timers.unshift({id:crypto.randomUUID(),label,total:mins*60,left:mins*60,running:true,deadline:Date.now()+mins*60000});
  $('t-label').value='';renderTimers();
 };
 renderTimers();
},{once:true});
