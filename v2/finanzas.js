document.addEventListener('dulce:sesion',async({detail:db})=>{
 const [{CATEGORIAS_GASTO,MEDIOS_PAGO,mesActualAR,resumenCajaMes,serieCaja6Meses,validarGasto,generarCsvCaja,hoyAR,fechaAR,pesos},{movimientos},{abrirVentaRapida}]=await Promise.all([
  import('./caja.js'),import('./cobros.js'),import('./venta-rapida.js')
 ]);

 const $=id=>document.getElementById(id);
 const msg=$('mensaje');
 const today=hoyAR();
 $('mes').value=mesActualAR();
 $('g-fecha').max=$('g-fecha').value=today;

 for(const [k,label] of Object.entries(CATEGORIAS_GASTO)){
  $('g-cat').add(new Option(label,k));
  $('filtro-cat').add(new Option(label,k));
 }
 for(const m of MEDIOS_PAGO)$('g-medio').add(new Option(m,m));

 let pagos=[],gastos=[],resumenActual=null,opId=crypto.randomUUID(),busy=false;
 const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

 async function leerGastos(){
  const out=[];
  for(let i=0;;i+=500){
   const {data,error}=await db.from('gastos_dc').select('id,fecha,descripcion,categoria,importe,medio,notas,eliminado,creado').eq('eliminado',false).order('fecha',{ascending:false}).order('creado',{ascending:false}).range(i,i+499);
   if(error)throw error;
   out.push(...data);
   if(data.length<500)return out;
  }
 }

 function render(){
  const mes=$('mes').value||mesActualAR();
  resumenActual=resumenCajaMes({pagos,gastos,mes});
  const serie=serieCaja6Meses({pagos,gastos,mes});
  $('exportar').disabled=false;

  $('kpi-cobrado').textContent=pesos(resumenActual.cobradoCents);
  $('kpi-egresos').textContent=pesos(resumenActual.egresosTallerCents);
  $('kpi-resultado').textContent=pesos(resumenActual.resultadoTallerCents);
  $('kpi-resultado').className=resumenActual.resultadoTallerCents>=0?'pos':'neg';
  $('kpi-neto').textContent=pesos(resumenActual.flujoNetoCents);
  $('kpi-neto').className=resumenActual.flujoNetoCents>=0?'pos':'neg';
  $('kpi-retiros').textContent='Retiros personales: '+pesos(resumenActual.retirosCents);

  const maxBar=Math.max(1,...serie.flatMap(s=>[s.cobradoCents,s.egresosCents]));
  $('serie').replaceChildren(...serie.map(s=>{
   const row=document.createElement('div');row.className='fin-serie-row';
   const lbl=document.createElement('span');lbl.textContent=s.etiqueta;
   const bars=document.createElement('div');bars.className='fin-barras';
   const bIn=document.createElement('div');bIn.className='fin-bar in';bIn.style.width=(100*s.cobradoCents/maxBar)+'%';bIn.title='Cobrado: '+pesos(s.cobradoCents);
   const bOut=document.createElement('div');bOut.className='fin-bar out';bOut.style.width=(100*s.egresosCents/maxBar)+'%';bOut.title='Egresos: '+pesos(s.egresosCents);
   bars.append(bIn,bOut);
   const val=document.createElement('strong');val.textContent=pesos(s.netoCents);
   row.append(lbl,bars,val);
   return row;
  }));

  const desglose=[
   ['Gastos fijos',resumenActual.fijosCents],
   ['Gastos variables',resumenActual.variablesCents],
   ['Compras de insumos y packaging',resumenActual.insumosCents],
   ['Inversiones / equipamiento',resumenActual.inversionCents],
   ['Retiros personales',resumenActual.retirosCents]
  ];
  $('desglose').replaceChildren(...desglose.map(([label,cents])=>{
   const d=document.createElement('div');
   const sp=document.createElement('span');sp.textContent=label;
   const st=document.createElement('strong');st.textContent=pesos(cents);
   d.append(sp,st);return d;
  }));

  const q=norm($('buscar').value.trim()),cat=$('filtro-cat').value;
  const visibles=resumenActual.gastosMes.filter(g=>(!cat||g.categoria===cat)&&norm([g.descripcion,g.notas,g.medio].join(' ')).includes(q));
  $('conteo-gastos').textContent=visibles.length;
  const ul=$('lista-gastos');ul.replaceChildren();
  $('vacio-gastos').hidden=visibles.length>0;
  for(const g of visibles){
   const li=document.createElement('li');
   const left=document.createElement('div');
   const title=document.createElement('strong');title.textContent=g.descripcion;
   const meta=document.createElement('div');meta.className='fin-item-meta';
   meta.textContent=[fechaAR(g.fecha),CATEGORIAS_GASTO[g.categoria]||g.categoria,g.medio,g.notas].filter(Boolean).join(' · ');
   left.append(title,meta);
   const right=document.createElement('div');right.className='fin-item-lado';
   const amt=document.createElement('strong');amt.textContent=pesos(Math.round(Number(g.importe)*100));
   const del=document.createElement('button');del.type='button';del.textContent='Eliminar';
   del.onclick=()=>eliminarGasto(g);
   right.append(amt,del);
   li.append(left,right);
   ul.append(li);
  }
 }

 async function eliminarGasto(g){
  if(busy||!confirm('¿Eliminar el egreso «'+g.descripcion+'»?'))return;
  busy=true;msg.textContent='Eliminando egreso…';
  try{
   const {error}=await db.from('gastos_dc').update({eliminado:true}).eq('id',g.id).select('id').single();
   if(error)throw error;
   gastos=gastos.filter(x=>x.id!==g.id);
   render();msg.textContent='Egreso eliminado.';
  }catch{msg.textContent='No se pudo eliminar el egreso.'}
  finally{busy=false}
 }

 async function cargar(){
  busy=true;msg.textContent='Cargando caja y egresos…';
  try{
   const [gData,pData]=await Promise.all([leerGastos(),movimientos(db).catch(()=>[])]);
   gastos=gData;pagos=pData;
   $('panel').hidden=false;
   render();msg.textContent='';
  }catch{
   $('panel').hidden=true;
   msg.textContent='No se pudieron cargar las finanzas. Revisá la conexión e intentá recargar.';
  }finally{busy=false}
 }

 $('mes').onchange=$('buscar').oninput=$('filtro-cat').onchange=render;
 if($('btn-venta-rapida')){
  $('btn-venta-rapida').onclick=()=>abrirVentaRapida(db,{
   onSaved:async res=>{
    await cargar();
    msg.textContent='⚡ Venta rápida cobrada y sumada a tu caja ('+pesos(Math.round((Number(res.total)||0)*100))+' · '+res.medio+').';
   }
  });
 }
 $('nuevo-gasto').onclick=()=>{
  opId=crypto.randomUUID();
  $('form-gasto').reset();
  $('g-fecha').value=today;
  $('error-gasto').textContent='';
  $('modal-gasto').showModal();
  $('g-desc').focus();
 };
 $('cancelar-gasto').onclick=()=>$('modal-gasto').close();

 $('form-gasto').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  $('error-gasto').textContent='';
  let datos;
  try{
   datos=validarGasto({
    descripcion:$('g-desc').value,
    categoria:$('g-cat').value,
    importe:$('g-importe').value,
    medio:$('g-medio').value,
    fecha:$('g-fecha').value,
    hoy:today
   });
  }catch(err){$('error-gasto').textContent=err.message;return}
  busy=true;$('guardar-gasto').disabled=true;
  try{
   const {data,error}=await db.from('gastos_dc').insert({
    id:opId,...datos,notas:$('g-notas').value.trim()
   }).select('*').single();
   if(error)throw error;
   opId=crypto.randomUUID();
   gastos=[data,...gastos];
   $('modal-gasto').close();
   render();msg.textContent='Egreso registrado en caja.';
  }catch{$('error-gasto').textContent='No se pudo guardar el egreso. Revisá la conexión.'}
  finally{busy=false;$('guardar-gasto').disabled=false}
 };

 $('exportar').onclick=()=>{
  if(!resumenActual)return;
  const csv=generarCsvCaja(resumenActual);
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download='dulce-control-finanzas-'+resumenActual.mes+'.csv';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  msg.textContent='Informe CSV descargado.';
 };

 await cargar();
},{once:true});
