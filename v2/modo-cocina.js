document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {
  parsearPasosProcedimiento,escalarListaIngredientes,formatearReloj,factorMoldes
 }=await import('./mesada.js');

 const $=id=>document.getElementById(id);
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));

 let recetas=[],ingMap=new Map(),riMap=new Map();
 let actual=null,factor=1,fontScale=1;
 let checkedIngs=new Set(),doneSteps=new Set(),activeStepIdx=0;
 let wakeLock=null;

 // ---- AUDIO ALARMA (Web Audio API sin dependencias) ----
 let audioCtx=null;
 function beep(){
  try{
   const AC=window.AudioContext||window.webkitAudioContext;
   if(!AC)return;
   if(!audioCtx)audioCtx=new AC();
   if(audioCtx.state==='suspended')audioCtx.resume();
   const now=audioCtx.currentTime;
   for(let i=0;i<3;i++){
    const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
    osc.type='sine';osc.frequency.value=i===2?1046:880;
    gain.gain.setValueAtTime(0.001,now+i*0.22);
    gain.gain.exponentialRampToValueAtTime(0.28,now+i*0.22+0.02);
    gain.gain.exponentialRampToValueAtTime(0.001,now+i*0.22+0.18);
    osc.connect(gain);gain.connect(audioCtx.destination);
    osc.start(now+i*0.22);osc.stop(now+i*0.22+0.2);
   }
  }catch{}
 }

 // ---- TEMPORIZADORES MÚLTIPLES ----
 let timers=[],alarmInterval=null;
 function syncAlarm(){
  const ringing=timers.some(t=>t.ringing);
  if(ringing&&!alarmInterval){beep();alarmInterval=setInterval(beep,2500)}
  if(!ringing&&alarmInterval){clearInterval(alarmInterval);alarmInterval=null}
 }

 function addTimer(label,minutes){
  const mins=Math.max(1,Math.min(600,Math.round(Number(minutes)||1)));
  const totalSec=mins*60;
  timers.push({
   id:crypto.randomUUID(),
   label:String(label||'Temporizador').trim()||'Temporizador',
   totalSec,
   remSec:totalSec,
   running:true,
   endAt:Date.now()+totalSec*1000,
   ringing:false
  });
  renderTimers();
 }

 function renderTimers(){
  const grid=$('mc-timer-grid');
  grid.replaceChildren();
  for(const t of timers){
   const card=document.createElement('div');
   card.className='mc-timer-card'+(t.ringing?' ringing':'');
   const head=document.createElement('div');head.className='mc-timer-label';
   const name=document.createElement('span');name.textContent=t.label;
   const del=document.createElement('button');del.type='button';del.className='mc-btn chico';del.textContent='✕';del.setAttribute('aria-label','Quitar temporizador');
   del.onclick=()=>{timers=timers.filter(x=>x.id!==t.id);syncAlarm();renderTimers()};
   head.append(name,del);

   const digits=document.createElement('div');digits.className='mc-timer-digits';
   digits.textContent=t.ringing?'¡LISTO! 00:00':formatearReloj(t.remSec);

   const ops=document.createElement('div');ops.className='mc-timer-ops';
   if(t.ringing){
    const stop=document.createElement('button');stop.type='button';stop.className='mc-btn primario chico';stop.textContent='🔕 Silenciar';
    stop.onclick=()=>{t.ringing=false;syncAlarm();renderTimers()};
    ops.append(stop);
   }else{
    const toggle=document.createElement('button');toggle.type='button';toggle.className='mc-btn chico';
    toggle.textContent=t.running?'⏸ Pausar':'▶ Seguir';
    toggle.onclick=()=>{
     if(t.running){t.remSec=Math.max(0,(t.endAt-Date.now())/1000);t.running=false}
     else{t.endAt=Date.now()+t.remSec*1000;t.running=true}
     renderTimers();
    };
    const plus1=document.createElement('button');plus1.type='button';plus1.className='mc-btn chico';plus1.textContent='+1 min';
    plus1.onclick=()=>{t.remSec+=60;if(t.running)t.endAt+=60000;renderTimers()};
    const reset=document.createElement('button');reset.type='button';reset.className='mc-btn chico';reset.textContent='↺';reset.title='Reiniciar';
    reset.onclick=()=>{t.remSec=t.totalSec;t.running=false;t.ringing=false;syncAlarm();renderTimers()};
    ops.append(toggle,plus1,reset);
   }
   card.append(head,digits,ops);
   grid.append(card);
  }
 }

 setInterval(()=>{
  if(!timers.length)return;
  let dirty=false;
  const now=Date.now();
  for(const t of timers){
   if(!t.running)continue;
   const rem=(t.endAt-now)/1000;
   if(rem<=0){
    t.remSec=0;t.running=false;t.ringing=true;dirty=true;syncAlarm();
   }else{
    t.remSec=rem;dirty=true;
   }
  }
  if(dirty)renderTimers();
 },500);

 for(const b of document.querySelectorAll('[data-preset]')){
  b.onclick=()=>addTimer(b.dataset.label,Number(b.dataset.preset));
 }
 $('mc-timer-form').onsubmit=e=>{
  e.preventDefault();
  addTimer($('mc-t-nombre').value||'Temporizador',Number($('mc-t-min').value)||10);
  $('mc-t-nombre').value='';
 };

 // ---- TAMAÑO DE LETRA, WAKE LOCK Y VOZ ----
 function applyFont(){
  $('mc-root').style.setProperty('--mc-scale',String(fontScale));
 }
 $('mc-font-dec').onclick=()=>{fontScale=Math.max(0.85,Number((fontScale-0.1).toFixed(2)));applyFont()};
 $('mc-font-inc').onclick=()=>{fontScale=Math.min(1.45,Number((fontScale+0.1).toFixed(2)));applyFont()};

 async function toggleWake(){
  const btn=$('mc-wake');
  if(!('wakeLock' in navigator)){
   $('mc-estado').textContent='Tu navegador no permite bloquear el apagado automático, pero podés usar Modo Cocina normalmente.';
   return;
  }
  if(wakeLock){
   try{await wakeLock.release()}catch{}
   wakeLock=null;btn.setAttribute('aria-pressed','false');btn.textContent='☀️ Pantalla encendida';
   return;
  }
  try{
   wakeLock=await navigator.wakeLock.request('screen');
   btn.setAttribute('aria-pressed','true');btn.textContent='☀️ Pantalla fija activa';
   wakeLock.addEventListener('release',()=>{wakeLock=null;btn.setAttribute('aria-pressed','false');btn.textContent='☀️ Pantalla encendida'});
  }catch{
   $('mc-estado').textContent='No se pudo activar pantalla fija en este dispositivo.';
  }
 }
 $('mc-wake').onclick=toggleWake;

 function hablar(texto){
  if(!('speechSynthesis' in window)){
   $('mc-estado').textContent='Tu navegador no tiene lectura por voz disponible.';return;
  }
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(texto);
  u.lang='es-AR';u.rate=0.98;
  window.speechSynthesis.speak(u);
 }

 // ---- EXPANSIÓN DE INGREDIENTES (INCLUYE SUBRECETAS) ----
 function recogerComponentes(receta,mult=1,grupo='',vis=new Set()){
  if(!receta||vis.has(receta.id))return [];
  const nextVis=new Set(vis);nextVis.add(receta.id);
  const out=[];
  for(const row of riMap.get(receta.id)||[]){
   const ing=ingMap.get(row.ingrediente_id);
   if(!ing)continue;
   out.push({
    id:(grupo?grupo+'::':'')+ing.id,
    nombre:ing.nombre,
    unidad:ing.unidad_base||'',
    cantidad:Number(row.cantidad_base||0)*mult,
    subreceta:grupo
   });
  }
  for(const sub of receta.subrecetas||[]){
   const sr=recetas.find(r=>r.id===sub.id);
   if(!sr)continue;
   let q=Number(sub.cantidad||0);
   if(sub.unidad==='g'){
    const peso=Number(sr.tecnica?.peso_total_g)||0;
    q=peso>0?q/peso:0;
   }
   if(!(q>0))continue;
   out.push(...recogerComponentes(sr,mult*q,sr.nombre,nextVis));
  }
  return out;
 }

 // ---- RENDERIZADO DE RECETA ----
 function renderFactorUI(){
  for(const b of document.querySelectorAll('.mc-mult')){
   b.setAttribute('aria-pressed',String(Math.abs(Number(b.dataset.mult)-factor)<0.01));
  }
  const basePorc=Number(actual?.porciones_lote||0);
  const pillParts=[`×${Number(factor.toFixed(2))}`];
  if(basePorc>0)pillParts.push(`${Math.max(1,Math.round(basePorc*factor))} porciones`);
  else pillParts.push(factor===1?'Receta base':'Escalada');
  $('mc-factor-pill').textContent=pillParts.join(' · ');
 }

 function renderIngredientes(){
  const raw=recogerComponentes(actual,1);
  const lista=escalarListaIngredientes(raw,factor);
  const wrap=$('mc-ing-list');
  wrap.replaceChildren();
  const grupos=new Map();
  for(const item of lista){
   const key=item.subreceta||'';
   if(!grupos.has(key))grupos.set(key,[]);
   grupos.get(key).push(item);
  }
  for(const [grp,items] of grupos.entries()){
   if(grp){
    const h=document.createElement('div');h.className='mc-group-title';h.textContent='Subreceta: '+grp;
    wrap.append(h);
   }
   for(const it of items){
    const btn=document.createElement('button');
    btn.type='button';btn.className='mc-item';btn.setAttribute('role','checkbox');
    const ok=checkedIngs.has(it.id);
    btn.setAttribute('aria-checked',String(ok));
    const box=document.createElement('span');box.className='mc-box';box.textContent=ok?'✓':'';
    const qty=document.createElement('span');qty.className='mc-qty';qty.textContent=`${it.cantidad} ${it.unidad}`.trim();
    const nom=document.createElement('span');nom.textContent=it.nombre;
    btn.append(box,qty,nom);
    btn.onclick=()=>{
     if(checkedIngs.has(it.id))checkedIngs.delete(it.id);else checkedIngs.add(it.id);
     renderIngredientes();
    };
    wrap.append(btn);
   }
  }
  const total=lista.length;
  const marcados=lista.filter(i=>checkedIngs.has(i.id)).length;
  $('mc-ing-prog').textContent=`${marcados} de ${total} pesados`;
 }

 function renderPasos(){
  const pasos=parsearPasosProcedimiento(actual?.procedimiento);
  const wrap=$('mc-pasos');
  wrap.replaceChildren();
  if(!pasos.length){
   const p=document.createElement('p');p.className='mc-sub';
   p.textContent='Esta receta todavía no tiene procedimiento escrito. Podés agregarlo desde Recetario → Editar.';
   wrap.append(p);
   $('mc-paso-prog').textContent='Sin pasos cargados';
   return;
  }
  if(activeStepIdx>=pasos.length)activeStepIdx=0;
  for(let i=0;i<pasos.length;i++){
   const st=pasos[i];
   const done=doneSteps.has(i);
   const card=document.createElement('article');
   card.className='mc-step'+(done?' done':'')+(i===activeStepIdx?' active':'');
   const head=document.createElement('div');head.className='mc-step-head';
   const num=document.createElement('span');num.className='mc-step-num';num.textContent=done?`✓ Paso ${st.numero}`:`Paso ${st.numero}`;
   const btnDone=document.createElement('button');btnDone.type='button';btnDone.className='mc-btn chico';
   btnDone.textContent=done?'Desmarcar':'Marcar hecho';
   btnDone.onclick=()=>{
    if(doneSteps.has(i))doneSteps.delete(i);
    else{doneSteps.add(i);if(i===activeStepIdx&&i+1<pasos.length)activeStepIdx=i+1}
    renderPasos();
   };
   head.append(num,btnDone);

   const txt=document.createElement('p');txt.className='mc-step-text';txt.textContent=st.texto;
   txt.onclick=()=>{activeStepIdx=i;renderPasos()};

   const acts=document.createElement('div');acts.className='mc-step-actions';
   if(st.minutosSugeridos){
    const tBtn=document.createElement('button');tBtn.type='button';tBtn.className='mc-btn primario chico';
    tBtn.textContent=`⏱️ Iniciar ${st.minutosSugeridos} min`;
    tBtn.onclick=()=>addTimer(`Paso ${st.numero} · ${actual.nombre.slice(0,22)}`,st.minutosSugeridos);
    acts.append(tBtn);
   }
   const sayBtn=document.createElement('button');sayBtn.type='button';sayBtn.className='mc-btn chico';
   sayBtn.textContent='🔊 Escuchar';
   sayBtn.onclick=()=>{activeStepIdx=i;hablar(`Paso ${st.numero}. ${st.texto}`);renderPasos()};
   acts.append(sayBtn);

   card.append(head,txt,acts);
   wrap.append(card);
  }
  $('mc-paso-prog').textContent=`${doneSteps.size} de ${pasos.length} hechos`;
 }

 function seleccionarReceta(id){
  actual=recetas.find(r=>r.id===id)||recetas[0]||null;
  if(!actual){
   $('mc-contenido').hidden=true;$('mc-scale-bar').hidden=true;$('mc-vacio').hidden=false;
   return;
  }
  $('mc-receta').value=actual.id;
  $('mc-vacio').hidden=true;$('mc-contenido').hidden=false;$('mc-scale-bar').hidden=false;
  factor=1;checkedIngs.clear();doneSteps.clear();activeStepIdx=0;

  const t=actual.tecnica||{};
  $('mc-titulo').textContent=actual.nombre;
  const metaParts=[
   actual.categoria||'',
   actual.porciones_lote?actual.porciones_lote+' porciones base':'',
   actual.minutos?actual.minutos+' min':'',
   t.molde?'Molde '+(t.forma||'Redondo')+' '+t.molde+' cm':''
  ].filter(Boolean);
  $('mc-meta').textContent=metaParts.join(' · ')||'Lista para cocinar en mesada';

  const basePorc=Number(actual.porciones_lote||0);
  $('mc-wrap-porc').hidden=!basePorc;
  if(basePorc)$('mc-porciones').value=basePorc;

  const baseMolde=Number(t.molde||0);
  $('mc-wrap-molde').hidden=!baseMolde;
  if(baseMolde)$('mc-molde').value=baseMolde;

  renderFactorUI();
  renderIngredientes();
  renderPasos();
 }

 $('mc-receta').onchange=()=>seleccionarReceta($('mc-receta').value);

 for(const b of document.querySelectorAll('.mc-mult')){
  b.onclick=()=>{
   factor=Number(b.dataset.mult)||1;
   if(actual?.porciones_lote)$('mc-porciones').value=Math.max(1,Math.round(actual.porciones_lote*factor));
   renderFactorUI();renderIngredientes();
  };
 }

 $('mc-porciones').oninput=()=>{
  const base=Number(actual?.porciones_lote||0);
  const target=Number($('mc-porciones').value);
  if(base>0&&target>0){factor=target/base;renderFactorUI();renderIngredientes()}
 };

 $('mc-molde').oninput=()=>{
  const t=actual?.tecnica||{};
  const base=Number(t.molde||0),target=Number($('mc-molde').value);
  if(base>0&&target>=8){
   const forma=(t.forma||'').toLowerCase().includes('cuad')?'cuadrado':'redondo';
   factor=factorMoldes({forma,a:base,b:base},{forma,a:target,b:target});
   if(actual?.porciones_lote)$('mc-porciones').value=Math.max(1,Math.round(actual.porciones_lote*factor));
   renderFactorUI();renderIngredientes();
  }
 };

 $('mc-ing-reset').onclick=()=>{checkedIngs.clear();renderIngredientes()};
 $('mc-paso-next').onclick=()=>{
  const pasos=parsearPasosProcedimiento(actual?.procedimiento);
  if(!pasos.length)return;
  doneSteps.add(activeStepIdx);
  if(activeStepIdx+1<pasos.length)activeStepIdx++;
  renderPasos();
  const next=pasos[activeStepIdx];
  if(next)hablar(`Paso ${next.numero}. ${next.texto}`);
 };
 $('mc-voz').onclick=()=>{
  const pasos=parsearPasosProcedimiento(actual?.procedimiento);
  if(!pasos.length){$('mc-estado').textContent='Esta receta no tiene pasos escritos.';return}
  const st=pasos[activeStepIdx]||pasos[0];
  hablar(`Paso ${st.numero}. ${st.texto}`);
 };

 // ---- CARGA INICIAL ----
 $('mc-estado').textContent='Cargando recetas…';
 const [recRes,ingRes,riRes]=await Promise.all([
  safe(db.from('recetas').select('*').eq('archivado',false).order('nombre')),
  safe(db.from('ingredientes').select('id,nombre,unidad_base').eq('archivado',false)),
  safe(db.from('receta_ingredientes').select('receta_id,ingrediente_id,cantidad_base').eq('activo',true).order('id'))
 ]);
 $('mc-estado').textContent='';
 recetas=(recRes.data||[]).filter(r=>!r.eliminada);
 ingMap=new Map((ingRes.data||[]).map(i=>[i.id,i]));
 riMap=new Map();
 for(const r of riRes.data||[]){
  if(!riMap.has(r.receta_id))riMap.set(r.receta_id,[]);
  riMap.get(r.receta_id).push(r);
 }
 $('mc-receta').replaceChildren(...recetas.map(r=>new Option(r.nombre+(r.porciones_lote?' ('+r.porciones_lote+' porc.)':''),r.id)));
 const wanted=new URLSearchParams(location.search).get('id');
 seleccionarReceta(wanted&&recetas.some(r=>r.id===wanted)?wanted:recetas[0]?.id);
},{once:true});
