document.addEventListener('dulce:sesion',async({detail:db})=>{
 const $=id=>document.getElementById(id);
 const money=n=>n.toLocaleString('es-AR',{style:'currency',currency:'ARS'});
 const dmy=d=>d?d.split('-').reverse().join('/'):'';
 const form=$('simular'),base=$('base'),month=$('mes'),query=$('buscar');
 const now=new Date();
 $('fecha').textContent=now.toLocaleDateString('es-AR',{dateStyle:'full'}).toUpperCase();
 month.value=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
 document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();query.focus()}
 });
 const [{leer,totales,serie},{calculatePricing},{abrirVentaRapida}]=await Promise.all([import('./resumen.js'),import('./costEngine.js'),import('./venta-rapida.js')]);
 for(const field of form.querySelectorAll('input'))Object.assign(field,{type:'number',min:'0',step:'0.01',value:field.value||'0',required:true});
 function price(){
  const out=$('resultado');
  if(!form.checkValidity()){out.textContent='Revisá las cantidades y usá hasta dos decimales.';return}
  const input={packagingCost:0,decorationsCost:0,electricityCost:0,gasCost:0,waterCost:0,transportCost:0};
  for(const [key,value] of new FormData(form))input[key]=key==='mode'?value:Number(value);
  const r=calculatePricing(input);
  out.textContent=!r.valid?r.errors.join(' '):r.baseCostBeforeFees===0?'Ingresá los costos para simular el precio.':
   'Precio sugerido '+money(r.suggestedSalePrice)+' · Ganancia estimada '+money(r.estimatedProfit)+' · Margen '+r.realMarginPercent+' %';
 }
 form.onsubmit=e=>e.preventDefault();
 form.oninput=price;
 price();
 let rows=[];
 function refreshBase(){
  const prev=base.value;
  base.replaceChildren(new Option('Carga manual',''));
  for(const p of rows)base.add(new Option([dmy(p.entrega),p.cliente,p.pedido].join(' · '),p.id));
  if(rows.some(x=>x.id===prev))base.value=prev;
 }
 const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 function list(){
  const q=normalize(query.value.trim());
  const found=rows.filter(p=>q?normalize([p.cliente,p.pedido,p.id].join(' ')).includes(q):
    p.entrega?.startsWith(month.value+'-')&&['Aprobado','Pendiente'].includes(p.estado));
  $('lista').replaceChildren();
  for(const p of found){
   const a=document.createElement('a');
   a.href='vista-previa.html?id='+encodeURIComponent(p.id);
   a.textContent=[dmy(p.entrega),p.cliente,p.pedido,p.estado,money(p.total)].join(' · ');
   $('lista').append(a);
  }
  if(!found.length)$('lista').textContent=q?'Sin coincidencias en los presupuestos.':'No hay entregas aprobadas o pendientes este mes.';
 }
 function render(){
  if(!month.value)month.value=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
  const r=totales(rows,month.value);
  const history=serie(rows,month.value);
  const max=Math.max(1,...history.map(m=>m.total));
  $('evolucion').replaceChildren();
  for(const m of history){
   const bar=document.createElement('div');
   const amount=document.createElement('span');
   amount.textContent=money(m.total/100);
   const track=document.createElement('i');
   track.style.setProperty('--amount',(100*m.total/max)+'%');
   bar.append(m.label,track,amount);
   $('evolucion').append(bar);
  }
  $('cantidad').textContent=r.cantidad;
  $('total').textContent=money(r.total/100);
  $('ganancia').textContent=money(r.ganancia/100);
  list();
 }
 async function cargarInicio(){
  rows=await leer(db);
  refreshBase();
  render();
 }
 if($('btn-venta-rapida')){
  $('btn-venta-rapida').onclick=()=>abrirVentaRapida(db,{
   onSaved:async res=>{
    await cargarInicio();
    if($('vr-aviso-inicio')){
     $('vr-aviso-inicio').textContent='⚡ Venta rápida guardada y cobrada ('+money(Number(res.total)||0)+' · '+res.medio+').'+(res.costo_pendiente?' Costo marcado como pendiente.':'');
    }
   }
  });
 }
 try{
  base.onchange=()=>{
   const p=rows.find(x=>x.id===base.value);
   for(const [key,field] of Object.entries({ingredientsCost:'recetas',materialsCost:'materiales',laborCost:'trabajo'}))
    form.elements[key].value=p?.[field]??0;
   price();
  };
  month.onchange=render;
  query.oninput=list;
  await cargarInicio();
 }catch{$('lista').textContent='No se pudieron leer los presupuestos. Recargá la página para reintentar.'}
});
