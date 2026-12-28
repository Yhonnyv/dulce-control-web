const RecetarioStudio=(()=>{
 const categories=['Tortas Clásicas','Tortas de Evento','Tartas y Pies','Boxes y Mesa Dulce','Pastelería Seca','Subrecetas y Bases','Rellenos y Coberturas'];
 const fmt=n=>n==null?'—':(n/100).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:2});
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const paths={heart:'M12 21 3 12C-3 5 6-1 12 6c6-7 15-1 9 6Z',copy:'M9 9h12v12H9ZM5 15H3V3h12v2',edit:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4M13 21h8',trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',cake:'M3 20h18V9L3 15ZM3 17q3 2 6 0t6 0t6 0M16 10V5m0-2v1'};
 const photos={roggel_argentino:/rog+el/,chocotorta_artisan:/chocotorta/,macarons_box:/macaron/,wedding_cake:/boda|casamiento/,lemon_pie:/lemon pie|pie de limon/};
 function scale(base,target,mold=false){return base>0&&target>0?Math.max(.25,Math.pow(target/base,mold?2:1)):1}
 function price(raw,t={},factor=1){
  if(raw==null)return {};
  const labor=Math.round((t.hora||0)*(t.labor||0)*100/60);
  const total=Math.round(raw*factor+labor*(.4+.6*factor)+100*((t.indirectos||0)+(t.envase||0)));
  return {total,labor,suggested:Math.round(total/Math.max(.1,1-(t.margen??30)/100))};
 }
 function amounts(rows,lines,ingredients){
  const costs=new Map(),recipes=new Map(rows.map(r=>[r.id,r])),stock=new Map(ingredients.map(i=>[i.id,i]));
  function compute(id,path=[]){
   if(costs.has(id))return costs.get(id);
   const r=recipes.get(id);
   if(!r||r.archivado||path.includes(id)||path.length>=5)return null;
   const components=[];
   let direct=0,subs=0;
   for(const d of lines.get(id)||[]){
    const item=stock.get(d.ingrediente_id);if(!item)return null;
    const cost=Math.round(100*item.precio_presentacion*d.cantidad_base/item.cantidad_presentacion+1e-8);
    direct+=cost;components.push({name:item.nombre,unit:item.unidad_base,qty:+d.cantidad_base,cost});
   }
   for(const d of r.subrecetas||[]){
    const part=compute(d.id,[...path,id]);if(!part)return null;
    const cost=Math.round(part.raw*d.cantidad+1e-8);
    subs+=cost;components.push({name:'Subreceta: '+recipes.get(d.id).nombre,unit:'lote',qty:+d.cantidad,cost});
   }
   if(!components.length)return null;
   const waste=Math.round((direct+subs)*(r.merma||0)/100+1e-8);
   const value={direct,subs,waste,raw:direct+subs+waste,components};
   costs.set(id,value);return value;
  }
  for(const r of rows)compute(r.id);
  return costs;
 }
 function start(db,filter){
  const $=id=>document.getElementById(id),grid=$('rejilla'),detail=$('detalle'),editor=$('editor');
  const add=(parent,tag,text='',cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el};
  function button(parent,label,fn,key){
   const b=add(parent,'button',key?'':label,key||'');b.type='button';b.onclick=fn;
   if(key){
    b.title=label;b.setAttribute('aria-label',label);
    b.innerHTML='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
   }
   return b;
  }
  const status=msg=>{$('estado').textContent=msg};
  let type='todas',costs=new Map(),version=0,timer=null;
  const keys=['molde','labor','hora','margen','indirectos','envase','horno','forma','alergenos','foto-ficha'];
  function meta(){
   const t={esBase:$('esBase').checked};
   for(const k of keys)t[k]=$(k).type==='number'?Number($(k).value)||0:$(k).value;
   return t;
  }
  function openEditor(r){
   $('error-editor').textContent='';
   const t=r?.tecnica||{};
   for(const k of keys)$(k).value=t[k]??$(k).defaultValue??'';
   $('forma').value=t.forma||'Redondo';
   $('esBase').checked=!!t.esBase;
   $('cancelar-ficha').hidden=false;
   if(!r){$('modo').textContent='Nueva receta / ficha técnica';$('nota').textContent='Podés combinar ingredientes y subrecetas existentes sin duplicar costos.'}
   if(!editor.open)editor.showModal();editor.scrollTop=0;
  }
  $('cerrar-editor').onclick=()=> $('cancelar-ficha').click();
  editor.oncancel=e=>{e.preventDefault();$('cancelar-ficha').click()};
  detail.onclose=()=>clearInterval(timer);
  function route(){
   const k=location.hash.slice(1);
   const other=['ingrediente','material'].includes(k);
   $('ingrediente').hidden=k!=='ingrediente';$('material').hidden=k!=='material';
   $('fichas').hidden=$('trash-box').hidden=other;
  }
  route();window.addEventListener('hashchange',route);
  for(const b of $('tipos').children)b.onclick=()=>{
   type=b.dataset.tipo;
   for(const el of $('tipos').children)el.setAttribute('aria-pressed',String(el===b));
   $('estado-ficha').value='todas';$('motivo-ficha').disabled=false;$('motivo-ficha').value='';filter();
  };
  $('pendientes').onclick=()=>{$('tipos').firstElementChild.click();$('estado-ficha').value='pendientes';$('revision').open=true;filter()};
  $('abrir-papelera').onclick=()=>{$('trash-box').open=true;$('trash-box').scrollIntoView()};
  async function load(rows,ingredients){
   const rev=++version,lines=new Map();
   costs=new Map();
   $('cantidad-fichas').textContent=rows.length+' fichas técnicas · Combiná subrecetas, escalá moldes y cociná en Modo Manos Libres.';
   $('pendientes').textContent='Por revisar ('+rows.filter(r=>r.archivado).length+')';
   try{
    for(let i=0;;i+=500){
     const {data,error}=await db.from('receta_ingredientes').select('receta_id,ingrediente_id,cantidad_base').eq('activo',true).order('id').range(i,i+499);
     if(error)throw error;
     if(rev!==version)return;
     for(const d of data){if(!lines.has(d.receta_id))lines.set(d.receta_id,[]);lines.get(d.receta_id).push(d)}
     if(data.length<500)break;
    }
    costs=amounts(rows,lines,ingredients);filter();
   }catch{if(rev===version)status('No se pudieron calcular los costos. Recargá la página.')}
  }
  function action(r,key){
   $('ficha').value=r.id;$('ficha').onchange();
   if(r.archivado&&key==='revisar')$('revision').open=true;
   $(key).click();
  }
  function draw(rows){
   grid.replaceChildren();
   for(const r of rows){
    const t=r.tecnica||{},base=costs.get(r.id),v=price(base?.raw,t);
    if(type==='fav'&&!r.favorita||type==='main'&&(t.esBase||r.archivado)||type==='sub'&&!t.esBase)continue;
    const card=add(grid,'article'),open=()=>r.archivado?action(r,'revisar'):show(r,base);
    const cover=button(card,'',open);cover.className='portada';cover.setAttribute('aria-label','Ver '+r.nombre);
    const photo=t['foto-ficha']||Object.keys(photos).find(k=>photos[k].test(norm(r.nombre)));
    const fallback=()=>{cover.innerHTML='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="'+paths.cake+'"/></svg>';add(cover,'span',r.nombre)};
    if(Object.hasOwn(photos,photo)){
     const img=add(cover,'img');img.alt=r.nombre;img.loading='lazy';img.onerror=fallback;img.src='./'+photo+'.jpg';
    }else fallback();
    const body=add(card,'div','','cuerpo'),top=add(body,'div','','entre'),left=add(top,'div');
    add(left,'small',(r.categoria||'Sin categoría')+' · '+(r.archivado?'Por revisar':t.esBase?'Subreceta':r.porciones_lote?r.porciones_lote+' porciones':'1 lote'));
    button(left,r.nombre,open).className='nombre-ficha';
    const fav=button(top,'Marcar favorita',async()=>{
     fav.disabled=true;
     try{
      const {error}=await db.from('recetas').update({favorita:!r.favorita}).eq('id',r.id).select('id').single();
      if(error)throw error;r.favorita=!r.favorita;fav.setAttribute('aria-pressed',String(r.favorita));
      if(type==='fav')filter();
     }catch{status('No se pudo guardar la favorita. Revisá Fichas-Studio.sql y la conexión.')}
     finally{fav.disabled=false}
    },'heart');fav.setAttribute('aria-pressed',String(!!r.favorita));
    if(r.subrecetas?.length)add(body,'small','Combina '+r.subrecetas.length+' subreceta(s) + '+(base?base.components.length-r.subrecetas.length:'—')+' insumos');
    const prices=add(body,'div','','entre precios'),a=add(prices,'div'),b=add(prices,'div');
    add(a,'small','Costo total');add(a,'strong',fmt(v.total));add(a,'small',(v.total!=null&&r.porciones_lote?fmt(Math.round(v.total/r.porciones_lote)):'—')+' / porc.');
    add(b,'small','Sugerido ('+(t.margen??30)+'%)');add(b,'strong',fmt(v.suggested));
    const foot=add(body,'div','','entre pie-ficha');
    button(foot,r.archivado?'Completar ficha':'Ver ficha y escalar',open);
    const ops=add(foot,'div');
    if(!r.archivado){button(ops,'Duplicar',()=>action(r,'duplicar'),'copy');button(ops,'Editar',()=>action(r,'editar'),'edit')}
    button(ops,'Eliminar',()=>action(r,'borrar'),'trash');
   }
   if(!grid.children.length){
    const empty=add(grid,'div','','vacio');add(empty,'h2','No hay recetas en esta vista');add(empty,'p','Cambiá el filtro o creá una ficha técnica nueva con tus costos reales.');button(empty,'Crear receta',()=>$('nueva').click());
   }
  }
  function show(r,base){
   const t=r.tecnica||{};
   detail.replaceChildren();clearInterval(timer);
   const title=add(detail,'div','','entre');add(title,'h2',r.nombre).id='titulo-ficha';
   button(title,'×',()=>detail.close()).setAttribute('aria-label','Cerrar');
   add(detail,'p',[r.categoria,t.molde?'Molde '+t.forma+' '+t.molde+' cm':'',r.porciones_lote?r.porciones_lote+' porciones':'1 lote'].filter(Boolean).join(' · '));
   const tools=add(detail,'div','','escalador');add(tools,'span','Escalar por:');
   let mold=!r.porciones_lote&&!!t.molde,kitchen=false;
   const portions=button(tools,'Porciones',()=>switchMode(false)),diam=button(tools,'Molde (cm)',()=>switchMode(true));
   const amount=add(tools,'input');amount.type='number';amount.setAttribute('aria-label','Medida deseada');amount.oninput=paint;
   portions.disabled=!r.porciones_lote;diam.disabled=!t.molde;
   const hands=button(tools,'Modo Cocina Manos Libres',()=>{
    kitchen=!kitchen;clock.hidden=!kitchen;detail.classList.toggle('cocina',kitchen);
    hands.textContent=kitchen?'Salir de Modo Cocina':'Modo Cocina Manos Libres';paint();
   });
   detail.classList.remove('cocina');
   const clock=add(detail,'div','','reloj');clock.hidden=true;
   add(clock,'span','Temporizador de horno / preparación');
   let seconds=60*(t.horno||30),deadline=0;
   const display=add(clock,'strong');
   const tick=()=>{if(deadline)seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));display.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');if(!seconds){clearInterval(timer);deadline=0;run.textContent='Finalizado'}};
   const run=button(clock,'Iniciar',()=>{if(!seconds)return;if(deadline){tick();clearInterval(timer);deadline=0;run.textContent='Continuar'}else{deadline=Date.now()+seconds*1000;run.textContent='Pausar';timer=setInterval(tick,500)}});
   button(clock,'Reiniciar',()=>{clearInterval(timer);deadline=0;seconds=60*(t.horno||30);run.textContent='Iniciar';tick()});tick();
   const panel=add(detail,'div'),checked=new Set();
   function switchMode(flag){
    mold=flag;amount.min=mold?8:1;amount.step=mold?0.1:1;
    amount.value=mold?t.molde:r.porciones_lote||1;amount.disabled=!t.molde&&!r.porciones_lote;
    portions.setAttribute('aria-pressed',String(!mold));diam.setAttribute('aria-pressed',String(mold));paint();
   }
   function paint(){
    panel.replaceChildren();
    if(!base){add(panel,'p','Costo no disponible. Revisá los ingredientes y las subrecetas.');return}
    if(!amount.value||!amount.validity.valid){add(panel,'p','Revisá la medida.');return}
    const factor=scale(mold?t.molde:r.porciones_lote,+amount.value,mold),v=price(base.raw,t,factor);
    const count=r.porciones_lote?Math.max(1,Math.round(r.porciones_lote*factor)):0;
    if(!t.molde||!r.porciones_lote)add(panel,'small','Completá el molde y las porciones en Editar para habilitar ambas escalas.');
    if(factor===.25)add(panel,'small',' Escala mínima: ¼ de lote.');
    if(!kitchen){
     const stats=add(panel,'div','','metricas-ficha');
     for(const [label,value] of [['Costo escalado',fmt(v.total)],['Por porción ('+(count||'—')+' porc.)',count?fmt(Math.round(v.total/count)):'—'],['Precio sugerido ('+(t.margen??30)+'%)',fmt(v.suggested)],['Tiempo total',((r.minutos||0)+(t.horno||0))+' min']]){
      const box=add(stats,'div');add(box,'small',label);add(box,'strong',value);
     }
    }
    add(panel,'h3',kitchen?'Mise en place (tocá para tildar)':'Ingredientes y subrecetas (escalados ×'+factor.toFixed(2)+')');
    base.components.forEach((c,i)=>{
     const line=add(panel,'label','','linea-ficha');
     if(kitchen){const mark=add(line,'input');mark.type='checkbox';mark.checked=checked.has(i);mark.onchange=()=>mark.checked?checked.add(i):checked.delete(i)}
     add(line,'span',c.name);add(line,'b',(c.qty*factor).toLocaleString('es-AR',{maximumFractionDigits:6})+' '+c.unit);
     if(!kitchen)add(line,'span',fmt(Math.round(c.cost*factor)));
    });
    if(!kitchen){
     add(panel,'h3','Composición del costo (tanda base)');
     for(const [key,n] of [['Insumos directos',base.direct],['Subrecetas consolidadas',base.subs],['Merma ('+r.merma+'%)',base.waste],['Mano de obra ('+(t.labor||0)+' min)',v.labor],['Gastos indirectos (horno/frío)',100*(t.indirectos||0)],['Packaging',100*(t.envase||0)]]){
      add(add(panel,'div',key,'entre'),'span',fmt(n));
     }
     add(panel,'small','El presupuesto calcula mano de obra, materiales y multiplicador por separado.');
     if(Array.isArray(t.historial)&&t.historial.length){add(panel,'h3','Historial de versiones');for(const h of t.historial.filter(Boolean))add(panel,'div','v'+h.version+' · '+h.fecha+' — '+h.nota)}
    }
    if(t.alergenos){add(panel,'h3','Alérgenos declarados');add(panel,'p',t.alergenos)}
    add(panel,'h3',kitchen?'Procedimiento paso a paso':'Procedimiento');
    add(panel,'p',r.procedimiento||'Sin procedimiento cargado.','pasos');
   }
   switchMode(mold);
   button(detail,'Editar ficha',()=>{detail.close();action(r,'editar')});detail.showModal();detail.scrollTop=0;
  }
  return {load,draw,meta,openEditor,close:()=>editor.close(),categories,price,fmt};
 }
 return {start,price,scale,amounts};
})();
if(typeof module!=='undefined')module.exports=RecetarioStudio;
