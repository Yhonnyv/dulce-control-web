document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {
  CATALOGO_MESA_BASE,
  generarPropuestasMesaDulce,
  evaluarCombinacionMesa,
  mensajeWhatsAppMesa
 }=await import('./mesada.js');

 const $=id=>document.getElementById(id);
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));
 const money=n=>'$'+Math.round(Number(n)||0).toLocaleString('es-AR');
 const KEY='dc2-mesa-dulce-v1';

 let negocio='';
 let catalogo=CATALOGO_MESA_BASE.map(x=>({...x}));
 let ultimaSim=null;
 let customState=null;

 function cargarLocal(){
  try{
   const saved=JSON.parse(localStorage.getItem(KEY)||'null');
   if(saved?.precioKg)$('md-precio-kg').value=saved.precioKg;
   if(saved?.costoKg)$('md-costo-kg').value=saved.costoKg;
   if(Array.isArray(saved?.catalogo)&&saved.catalogo.length)catalogo=saved.catalogo;
  }catch{}
 }

 function guardarLocal(){
  try{
   localStorage.setItem(KEY,JSON.stringify({
    precioKg:Number($('md-precio-kg').value)||26000,
    costoKg:Number($('md-costo-kg').value)||10500,
    catalogo
   }));
  }catch{}
 }

 async function copiarWA(prop){
  const msg=mensajeWhatsAppMesa({
   titulo:prop.titulo,
   items:prop.items,
   metricas:prop.metricas,
   invitados:ultimaSim.invitados,
   negocio
  });
  try{
   await navigator.clipboard.writeText(msg);
   $('md-estado').textContent='Propuesta copiada lista para pegar en WhatsApp (sin costos internos).';
  }catch{
   window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank','noopener');
  }
 }

 async function pasarAPresupuesto(prop){
  const {data:{user}}=await db.auth.getUser();
  if(!user){$('md-estado').textContent='Volvé a iniciar sesión.';return}
  const detalle=prop.items.filter(i=>i.cantidad>0).map(i=>{
   if(i.tipo==='torta')return i.nombre;
   return `${i.cantidad*(i.paquete||1)} ${i.nombre}`;
  }).join(' + ');
  const texto=[
   `Pedido: Mesa Dulce (${prop.titulo})`,
   `Porciones: ${ultimaSim.invitados}`,
   `Tamaño: ${prop.metricas.tieneTorta?(ultimaSim.tortaBase?.estructura||'Torta principal'):'Solo bocados'}`,
   `Decoración: ${detalle}`,
   `Preguntas: Presupuesto objetivo ${money(prop.metricas.totalPrecio)}`
  ].join('\n');
  sessionStorage.setItem('dc-borrador-'+user.id,JSON.stringify({task:'whatsapp',text:texto,expires:Date.now()+300000}));
  location.assign('nuevo-presupuesto.html?ia=whatsapp');
 }

 function abrirPersonalizador(prop){
  const items=[];
  if(ultimaSim.tortaBase){
   const has=prop.items.find(i=>i.tipo==='torta');
   items.push({...ultimaSim.tortaBase,cantidad:has?has.cantidad:0});
  }
  for(const b of catalogo){
   const cur=prop.items.find(i=>i.id===b.id);
   items.push({
    id:b.id,nombre:b.nombre,tipo:'bocado',paquete:b.paquete,
    precioUnitario:b.precioPaquete,costoUnitario:b.costoPaquete,
    cantidad:cur?cur.cantidad:0
   });
  }
  customState={titulo:prop.titulo+' (Personalizada)',items};
  $('md-custom').hidden=false;
  renderPersonalizador();
  $('md-custom').scrollIntoView({behavior:'smooth',block:'nearest'});
 }

 function renderPersonalizador(){
  if(!customState)return;
  const inv=ultimaSim.invitados,tope=ultimaSim.presupuestoTope;
  const m=evaluarCombinacionMesa(customState.items,inv,tope);
  customState.metricas=m;
  $('md-custom-titulo').textContent=customState.titulo;
  $('md-custom-resumen').textContent=
   `Total ${money(m.totalPrecio)} / Tope ${money(tope)} · ${m.totalBocados} bocados (${m.bocadosPorInvitado}/pers.) · ${money(m.porInvitado)}/invitado`
   +(m.dentroDeTope?` · Sobran ${money(m.diferenciaTope)}`:` · Te pasás por ${money(Math.abs(m.diferenciaTope))}`);

  const pct=Math.min(100,Math.round((m.totalPrecio/Math.max(1,tope))*100));
  const bar=$('md-bar');
  bar.style.width=pct+'%';
  bar.className='md-bar'+(m.dentroDeTope?'':' over');

  $('md-c-costo').textContent=money(m.totalCosto);
  $('md-c-ganancia').textContent=money(m.ganancia);
  $('md-c-margen').textContent=m.margenPct+'%';

  const tbody=$('md-custom-tbody');
  tbody.replaceChildren();
  for(const it of customState.items){
   const tr=document.createElement('tr');
   const tdN=document.createElement('td');tdN.textContent=it.nombre;
   const tdU=document.createElement('td');tdU.textContent=it.tipo==='torta'?'1 torta':`${it.paquete} unid.`;
   const tdP=document.createElement('td');tdP.textContent=money(it.precioUnitario);
   const tdQ=document.createElement('td');
   const step=document.createElement('div');step.className='md-stepper';
   const bMin=document.createElement('button');bMin.type='button';bMin.textContent='−';
   bMin.onclick=()=>{if(it.cantidad>0){it.cantidad--;renderPersonalizador()}};
   const sp=document.createElement('span');sp.textContent=String(it.cantidad);
   const bPlus=document.createElement('button');bPlus.type='button';bPlus.textContent='+';
   bPlus.onclick=()=>{if(it.tipo==='torta'&&it.cantidad>=2)return;it.cantidad++;renderPersonalizador()};
   step.append(bMin,sp,bPlus);tdQ.append(step);
   const tdSub=document.createElement('td');tdSub.innerHTML=`<strong>${money(it.cantidad*it.precioUnitario)}</strong>`;
   tr.append(tdN,tdU,tdP,tdQ,tdSub);
   tbody.append(tr);
  }
 }

 function simular(){
  $('md-estado').textContent='';
  const incluirTorta=$('md-torta').checked;
  $('md-wrap-pkg').hidden=!incluirTorta;
  $('md-wrap-ckg').hidden=!incluirTorta;

  ultimaSim=generarPropuestasMesaDulce({
   invitados:$('md-invitados').value,
   presupuestoTope:$('md-tope').value,
   estilo:$('md-estilo').value,
   incluirTorta,
   margenMinimo:$('md-margen').value,
   precioKgTorta:$('md-precio-kg').value,
   costoKgTorta:$('md-costo-kg').value,
   catalogo
  });
  guardarLocal();

  if(ultimaSim.alertaTopeBajo){
   $('md-alerta').hidden=false;
   $('md-alerta').textContent=`Con ${ultimaSim.invitados} invitados, solo la torta principal sugerida (${ultimaSim.tortaBase.pesoKg} kg) cuesta aprox. ${money(ultimaSim.tortaBase.precioUnitario)}, por encima del tope de ${money(ultimaSim.presupuestoTope)}. Podés destildar la torta principal, bajar el precio por kg o sugerir un presupuesto más alto.`;
  }else{
   $('md-alerta').hidden=true;
  }

  const wrap=$('md-props');
  wrap.replaceChildren();
  ultimaSim.propuestas.forEach((prop,idx)=>{
   const m=prop.metricas;
   const card=document.createElement('article');
   card.className='md-prop'+(idx===0?' destacada':'');

   const head=document.createElement('div');head.className='md-prop-head';
   const left=document.createElement('div');
   const h3=document.createElement('h3');h3.textContent=prop.titulo;
   const sub=document.createElement('p');sub.className='md-prop-sub';sub.textContent=prop.subtitulo;
   left.append(h3,sub);
   const pill=document.createElement('span');
   pill.className='md-pill '+(m.dentroDeTope?'ok':'warn');
   pill.textContent=m.dentroDeTope?`Sobran ${money(m.diferenciaTope)}`:`+${money(Math.abs(m.diferenciaTope))} del tope`;
   head.append(left,pill);

   const price=document.createElement('div');
   price.innerHTML=`<div class="md-price">${money(m.totalPrecio)}</div><small style="color:var(--muted)">${money(m.porInvitado)} por invitado · ${m.totalBocados} bocados (${m.bocadosPorInvitado}/pers.)</small>`;

   const ul=document.createElement('ul');ul.className='md-items';
   for(const it of prop.items){
    const li=document.createElement('li');
    const lbl=it.tipo==='torta'?it.nombre:`${it.cantidad*(it.paquete||1)} × ${it.nombre}`;
    const s1=document.createElement('span');s1.textContent=lbl;
    const s2=document.createElement('strong');s2.textContent=money(it.cantidad*it.precioUnitario);
    li.append(s1,s2);ul.append(li);
   }

   const priv=document.createElement('div');priv.className='md-priv';
   priv.innerHTML=`<div class="md-priv-title">Rentabilidad estimada (privado)</div>
    <div class="md-priv-grid">
     <div>Costo<strong>${money(m.totalCosto)}</strong></div>
     <div class="gan">Ganancia<strong>${money(m.ganancia)}</strong></div>
     <div>Margen<strong>${m.margenPct}%</strong></div>
    </div>`;

   const acts=document.createElement('div');acts.className='md-actions';
   const bCust=document.createElement('button');bCust.type='button';bCust.className='md-btn';bCust.textContent='✏️ Personalizar';
   bCust.onclick=()=>abrirPersonalizador(prop);
   const bWa=document.createElement('button');bWa.type='button';bWa.className='md-btn primario';bWa.textContent='📲 WhatsApp';
   bWa.onclick=()=>copiarWA(prop);
   const bPres=document.createElement('button');bPres.type='button';bPres.className='md-btn';bPres.textContent='📄 Presupuesto';
   bPres.onclick=()=>pasarAPresupuesto(prop);
   acts.append(bWa,bCust,bPres);

   card.append(head,price,ul,priv,acts);
   wrap.append(card);
  });
 }

 function renderCatalogoEditor(){
  const tbody=$('md-cat-tbody');
  tbody.replaceChildren();
  catalogo.forEach((b,idx)=>{
   const tr=document.createElement('tr');
   const tdN=document.createElement('td');
   const iN=document.createElement('input');iN.type='text';iN.value=b.nombre;
   iN.oninput=()=>{b.nombre=iN.value;simular()};
   tdN.append(iN);

   const tdQ=document.createElement('td');
   const iQ=document.createElement('input');iQ.type='number';iQ.min='1';iQ.value=b.paquete;
   iQ.oninput=()=>{b.paquete=Math.max(1,Number(iQ.value)||1);simular()};
   tdQ.append(iQ);

   const tdP=document.createElement('td');
   const iP=document.createElement('input');iP.type='number';iP.min='100';iP.step='500';iP.value=b.precioPaquete;
   iP.oninput=()=>{b.precioPaquete=Math.max(0,Number(iP.value)||0);paintMargin();simular()};
   tdP.append(iP);

   const tdC=document.createElement('td');
   const iC=document.createElement('input');iC.type='number';iC.min='0';iC.step='500';iC.value=b.costoPaquete;
   iC.oninput=()=>{b.costoPaquete=Math.max(0,Number(iC.value)||0);paintMargin();simular()};
   tdC.append(iC);

   const tdM=document.createElement('td');
   const paintMargin=()=>{
    const pct=b.precioPaquete>0?Math.round(((b.precioPaquete-b.costoPaquete)/b.precioPaquete)*100):0;
    tdM.textContent=pct+'%';
   };
   paintMargin();

   const tdD=document.createElement('td');
   const del=document.createElement('button');del.type='button';del.className='md-btn chico';del.textContent='✕';
   del.onclick=()=>{catalogo.splice(idx,1);renderCatalogoEditor();simular()};
   tdD.append(del);

   tr.append(tdN,tdQ,tdP,tdC,tdM,tdD);
   tbody.append(tr);
  });
 }

 // Eventos
 for(const id of ['md-invitados','md-tope','md-estilo','md-margen','md-torta','md-precio-kg','md-costo-kg']){
  $(id).addEventListener('input',simular);
  $(id).addEventListener('change',simular);
 }
 for(const b of document.querySelectorAll('[data-inv]'))b.onclick=()=>{$('md-invitados').value=b.dataset.inv;simular()};
 for(const b of document.querySelectorAll('[data-tope]'))b.onclick=()=>{$('md-tope').value=b.dataset.tope;simular()};

 $('md-custom-cerrar').onclick=()=>{$('md-custom').hidden=true};
 $('md-c-wa').onclick=()=>customState&&copiarWA(customState);
 $('md-c-pres').onclick=()=>customState&&pasarAPresupuesto(customState);

 $('md-cat-add').onclick=()=>{
  catalogo.push({id:'b-'+Date.now(),nombre:'Nuevo bocado',tipo:'bocado',paquete:12,precioPaquete:18000,costoPaquete:7500,destacado:false});
  renderCatalogoEditor();simular();
 };
 $('md-cat-reset').onclick=()=>{
  catalogo=CATALOGO_MESA_BASE.map(x=>({...x}));
  localStorage.removeItem(KEY);
  renderCatalogoEditor();simular();
 };

 // Carga inicial: datos guardados + nombre de negocio + productos reales del catálogo digital
 cargarLocal();
 const [planRes,catRes]=await Promise.all([
  safe(db.rpc('dc_mi_plan')),
  safe(db.from('catalogo_productos_dc').select('id,nombre,precio_manual,activo').eq('activo',true))
 ]);
 if(planRes.data?.nombre)negocio=planRes.data.nombre;
 const yaNombres=new Set(catalogo.map(c=>c.nombre.toLowerCase()));
 for(const p of catRes.data||[]){
  const pre=Number(p.precio_manual||0);
  if(pre>0&&!yaNombres.has(String(p.nombre||'').toLowerCase())){
   catalogo.push({
    id:'cat-'+p.id,
    nombre:p.nombre,
    tipo:'bocado',
    paquete:12,
    precioPaquete:pre,
    costoPaquete:Math.round(pre*0.42),
    destacado:true
   });
   yaNombres.add(p.nombre.toLowerCase());
  }
 }

 renderCatalogoEditor();
 simular();
},{once:true});
