document.addEventListener('dulce:sesion',async({detail:db})=>{
 const {
  analizarArchivoRecetas,prepararVinculosImportacion,generarPlantillaCsvSimple
 }=await import('./importador.js');
 const {normIA}=await import('./asistente.js');

 const $=id=>document.getElementById(id);
 const safe=q=>Promise.resolve(q).catch(()=>({data:null,error:null}));
 const file=$('archivo'),preview=$('revision'),status=$('estado'),confirmBtn=$('confirmar');

 let mode=null; // 'contrato' | 'flexible'
 let batch=null,version=null,key=null;
 let flexPlan=null,catIngredientes=[];
 let sequence=0;

 function setStatus(text,kind=''){
  status.className='imp-status'+(kind?' '+kind:'');
  status.textContent=text;
 }

 function reset(){
  sequence++;mode=null;batch=null;version=null;key=null;flexPlan=null;
  preview.replaceChildren();$('imp-kpis').replaceChildren();$('imp-kpis').hidden=true;
  $('panel-revision').hidden=true;$('imp-links').hidden=true;
  confirmBtn.disabled=true;
 }

 $('btn-csv-ejemplo').onclick=()=>{
  const blob=new Blob([generarPlantillaCsvSimple()],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='plantilla-recetas-simple.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 };

 // Drag & Drop
 const drop=$('imp-drop');
 for(const ev of ['dragenter','dragover'])drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('drag')});
 for(const ev of ['dragleave','drop'])drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove('drag')});
 drop.addEventListener('drop',e=>{
  const f=e.dataTransfer?.files?.[0];
  if(!f)return;
  const dt=new DataTransfer();dt.items.add(f);file.files=dt.files;
  file.onchange();
 });

 $('cancelar').onclick=()=>{
  reset();file.value='';
  $('imp-drop-titulo').textContent='Elegí o arrastrá tu archivo de recetas acá';
  setStatus('Importación cancelada.');
 };

 function renderKpis(res){
  const wrap=$('imp-kpis');
  wrap.replaceChildren();
  const items=[
   ['Recetas detectadas',res.totalRecetas],
   ['Ingredientes vinculados',res.ingredientesExistentes],
   ['Ingredientes nuevos',res.ingredientesNuevos]
  ];
  if(res.recetasDuplicadas)items.push(['Ya existen en Recetario',res.recetasDuplicadas]);
  for(const [lbl,val] of items){
   const d=document.createElement('div');d.className='imp-kpi';
   d.innerHTML=`<span>${lbl}</span><strong>${val}</strong>`;
   wrap.append(d);
  }
  wrap.hidden=false;
 }

 function validateFlexible(){
  if(!flexPlan){confirmBtn.disabled=true;return}
  const activas=flexPlan.recetas.filter(r=>r.incluir&&r.accion!=='omitir');
  confirmBtn.disabled=!activas.length;
  confirmBtn.textContent=activas.length
   ?`Importar ${activas.length} receta${activas.length===1?'':'s'} al Recetario`
   :'Elegí al menos una receta para importar';
 }

 function renderFlexible(){
  preview.replaceChildren();
  renderKpis(flexPlan.resumen);
  const list=document.createElement('div');list.className='imp-list';

  for(const rec of flexPlan.recetas){
   const card=document.createElement('article');card.className='imp-rec';
   const head=document.createElement('div');head.className='imp-rec-head';

   const left=document.createElement('div');left.className='imp-rec-left';
   const chk=document.createElement('input');chk.type='checkbox';chk.checked=rec.incluir;
   chk.onchange=()=>{rec.incluir=chk.checked;validateFlexible()};
   const title=document.createElement('span');title.className='imp-rec-title';title.textContent=rec.nombre;
   const metaParts=[
    rec.categoria,
    rec.diametro_cm?`Molde ${rec.diametro_cm} cm`:'',
    rec.porciones?`${rec.porciones} porc.`:'',
    `${rec.ingredientes.length} ing.`
   ].filter(Boolean);
   const meta=document.createElement('span');meta.className='imp-meta';meta.textContent=metaParts.join(' · ');
   left.append(chk,title,meta);
   head.append(left);

   if(rec.existenteId){
    const dup=document.createElement('div');dup.className='imp-rec-dup';
    const lbl=document.createElement('span');lbl.className='imp-meta';lbl.textContent='Ya existe:';
    const sel=document.createElement('select');
    sel.append(
     new Option('Omitir (conservar actual)','omitir'),
     new Option('Actualizar receta existente','actualizar'),
     new Option('Crear como copia nueva','copia')
    );
    sel.value=rec.accion;
    sel.onchange=()=>{rec.accion=sel.value;validateFlexible()};
    dup.append(lbl,sel);
    head.append(dup);
   }

   const ings=document.createElement('div');ings.className='imp-ings';
   for(const ing of rec.ingredientes){
    const chip=document.createElement('span');
    chip.className='imp-chip '+(ing.ingredienteId?'ok':'nuevo');
    chip.textContent=`${ing.cantidad} ${ing.unidadBase} ${ing.ingredienteNombreVinculado||ing.nombre}`+(ing.ingredienteId?'':' (nuevo)');
    ings.append(chip);
   }

   card.append(head,ings);
   list.append(card);
  }
  preview.append(list);
  validateFlexible();
 }

 async function cargarContrato(selected,ticket){
  const parsed=await window.leerRecetario(selected);
  const {data,error}=await db.rpc('catalogo_importacion');
  if(ticket!==sequence)return;
  if(error)throw Error('No se pudo consultar el catálogo.');
  mode='contrato';batch=parsed;version=data;key=crypto.randomUUID();
  $('rev-titulo').textContent='Vista previa · Plantilla Excel de 3 hojas';
  $('rev-sub').textContent='Revisá ingredientes y recetas antes de confirmar.';
  $('imp-kpis').hidden=true;
  preview.replaceChildren();

  function validate(){confirmBtn.disabled=![...batch.ingredientes,...batch.recetas].every(x=>x.accion&&(x.accion!=='nuevo'||x.nombre_nuevo))}

  for(const group of ['ingredientes','recetas']){
   const heading=document.createElement('h3');heading.textContent=parsed[group].length+' '+group;preview.append(heading);
   for(const item of parsed[group]){
    const row=document.createElement('p'),desc=document.createElement('span');
    desc.textContent=item.clave+' · '+item.nombre+' · '+(group==='ingredientes'?item.cantidad_presentacion+' '+item.unidad_base+' por $'+item.precio_presentacion:item.detalle.map(d=>d.clave+' × '+d.cantidad).join(', '));
    row.append(desc);preview.append(row);
    const matches=data[group].filter(x=>x.clave.toLowerCase()===item.clave.toLowerCase()||x.nombre.trim().toLowerCase()===item.nombre.toLowerCase());
    if(!matches.length){item.accion='alta';continue}
    const action=document.createElement('select'),name=document.createElement('input');name.hidden=true;name.placeholder='Nuevo nombre';
    action.setAttribute('aria-label','Conflicto de '+item.nombre);name.setAttribute('aria-label','Nuevo nombre de '+item.nombre);
    action.add(new Option('Elegí cómo resolver',''));
    if(matches.length===1){action.add(new Option('Omitir','omitir'));action.add(new Option('Actualizar','actualizar'))}
    action.add(new Option('Crear con otro nombre','nuevo'));row.append(action,name);
    action.onchange=()=>{item.accion=action.value;name.hidden=action.value!=='nuevo';validate()};
    name.oninput=()=>{item.nombre_nuevo=name.value.trim();validate()};
   }
  }
  confirmBtn.textContent='Confirmar importación';
  $('panel-revision').hidden=false;
  validate();
  setStatus('Revisá las filas antes de confirmar.');
 }

 file.onchange=async()=>{
  reset();
  const selected=file.files[0],ticket=sequence;
  if(!selected)return;
  $('imp-drop-titulo').textContent='Archivo elegido: '+selected.name;
  setStatus('Leyendo archivo y comparando con tu catálogo…');
  try{
   const parsed=await analizarArchivoRecetas(selected);
   if(ticket!==sequence)return;
   if(parsed.modo==='contrato'){
    await cargarContrato(selected,ticket);
    return;
   }
   const [ingRes,recRes]=await Promise.all([
    safe(db.from('ingredientes').select('id,nombre,unidad_base,cantidad_presentacion,precio_presentacion').eq('archivado',false)),
    safe(db.from('recetas').select('id,nombre,eliminada').eq('archivado',false))
   ]);
   if(ticket!==sequence)return;
   catIngredientes=ingRes.data||[];
   mode='flexible';
   flexPlan=prepararVinculosImportacion(parsed.recetas,catIngredientes,recRes.data||[]);
   $('rev-titulo').textContent=`Vista previa · ${parsed.formato} (${flexPlan.resumen.totalRecetas} receta${flexPlan.resumen.totalRecetas===1?'':'s'})`;
   $('rev-sub').textContent=flexPlan.resumen.ingredientesNuevos
    ?'Los ingredientes marcados como (nuevo) se crearán automáticamente en tu catálogo (podrás cargarles el precio después en Ingredientes).'
    :'Todos los ingredientes coincidieron con tu catálogo actual.';
   $('panel-revision').hidden=false;
   renderFlexible();
   setStatus('Archivo leído correctamente. Revisá la vista previa y confirmá para importar.','ok');
  }catch(error){
   if(ticket===sequence){reset();setStatus(error.message||'No se pudo leer el archivo.','err')}
  }
 };

 confirmBtn.onclick=async()=>{
  if(!mode)return;
  confirmBtn.disabled=true;file.disabled=true;$('cancelar').disabled=true;
  try{
   if(mode==='contrato'){
    const {data,error}=await db.rpc('confirmar_importacion',{lote:batch,version_catalogo:version,operacion:key});
    if(error)throw Error(error.message);
    setStatus('Lote confirmado: '+Object.keys(data.ingredientes).length+' ingredientes y '+Object.keys(data.recetas).length+' recetas.','ok');
    reset();file.value='';$('imp-links').hidden=false;
    return;
   }

   // Modo flexible: crear ingredientes nuevos + guardar recetas con guardar_ficha_studio
   const seleccionadas=flexPlan.recetas.filter(r=>r.incluir&&r.accion!=='omitir');
   if(!seleccionadas.length)throw Error('No hay recetas seleccionadas.');

   // Confirmar si hay ingredientes sin precio cargado
   const sinPrecio=new Set();
   for(const rec of seleccionadas){
    for(const ing of rec.ingredientes){
     const exist=ing.ingredienteId?catIngredientes.find(i=>i.id===ing.ingredienteId):null;
     const precioActual=exist?Number(exist.precio_presentacion||0):Number(ing.precio||0);
     if(!(precioActual>0))sinPrecio.add(ing.ingredienteNombreVinculado||ing.nombre);
    }
   }
   if(sinPrecio.size&&!confirm(`Estás cargando recetas sin agregarles precio (${sinPrecio.size} ingrediente${sinPrecio.size===1?'':'s'} sin precio). ¿Querés confirmar?`)){
    confirmBtn.disabled=false;file.disabled=false;$('cancelar').disabled=false;
    setStatus('Importación pausada. Podés confirmar cuando quieras o completar precios primero.');
    return;
   }

   const mapaIngs=new Map(catIngredientes.map(i=>[normIA(i.nombre)+'::'+i.unidad_base,i]));
   let ingCreados=0,recGuardadas=0;

   for(let idx=0;idx<seleccionadas.length;idx++){
    const rec=seleccionadas[idx];
    setStatus(`Importando receta ${idx+1} de ${seleccionadas.length}: «${rec.nombre}»…`);
    const byId=new Map();

    for(const ing of rec.ingredientes){
     let id=ing.ingredienteId;
     if(!id){
      const keyIng=normIA(ing.nombre)+'::'+ing.unidadBase;
      const ya=mapaIngs.get(keyIng);
      if(ya){
       id=ya.id;
      }else{
       const pres=ing.unidadBase==='u'?1:1000;
       const {data:ins,error}=await db.from('ingredientes').insert({
        nombre:ing.nombre,
        unidad_base:ing.unidadBase,
        cantidad_presentacion:pres.toFixed(6),
        precio_presentacion:(Number(ing.precio)||0).toFixed(2),
        clave:crypto.randomUUID()
       }).select('id,nombre,unidad_base').single();
       if(error)throw Error(`No se pudo crear el ingrediente «${ing.nombre}»: ${error.message}`);
       id=ins.id;mapaIngs.set(keyIng,ins);ingCreados++;
      }
     }
     byId.set(id,(byId.get(id)||0)+Number(ing.cantidad));
    }

    const componentes=Array.from(byId.entries()).map(([id,cantidad])=>({id,cantidad:Number(cantidad.toFixed(4))}));
    const titulo=rec.accion==='copia'?`${rec.nombre} (importada)`:rec.nombre;
    const fichaId=rec.accion==='actualizar'?rec.existenteId:null;
    const datos={
     categoria:rec.categoria||'Pastelería',
     procedimiento:rec.procedimiento||'',
     minutos:rec.minutos||null,
     porciones_lote:rec.porciones||null,
     merma:0,
     tecnica:{
      molde:rec.diametro_cm?String(rec.diametro_cm):'',
      forma:'Redondo',
      horneado:'',hora:0,labor:0,indirectos:0,envase:0,margen:60
     }
    };
    const {error}=await db.rpc('guardar_ficha_studio',{ficha:fichaId,titulo,componentes,partes:[],datos});
    if(error)throw Error(`No se pudo guardar «${titulo}»: ${error.message}`);
    recGuardadas++;
   }

   setStatus(
    `¡Importación completada! Se guardaron ${recGuardadas} receta${recGuardadas===1?'':'s'}`
    +(ingCreados?` y se crearon ${ingCreados} ingrediente${ingCreados===1?'':'s'} nuevo${ingCreados===1?'':'s'}.`:'.'),
    'ok'
   );
   $('imp-links').hidden=false;
   file.value='';
   $('imp-drop-titulo').textContent='Elegí o arrastrá otro archivo de recetas';
   mode=null;flexPlan=null;confirmBtn.disabled=true;
  }catch(error){
   setStatus(error.message||'No se pudo completar la importación.','err');
   confirmBtn.disabled=false;
  }finally{
   file.disabled=false;$('cancelar').disabled=false;
  }
 };
},{once:true});
