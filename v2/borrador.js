export function extraer(text){
 const fields={};
 for(const line of text.split(/\r?\n/)){
  const sep=line.indexOf(':');
  if(sep<1)continue;
  const key=line.slice(0,sep).trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
  if(['nombre','pedido','porciones','minutos','fecha','tamano','decoracion'].includes(key))fields[key]=line.slice(sep+1).trim();
 }
 for(const k of ['porciones','minutos'])if(!/^[1-9]\d{0,4}$/.test(fields[k]))fields[k]='';
 if(!/^\d{4}-\d\d-\d\d$/.test(fields.fecha))fields.fecha='';
 return fields;
}
export async function aplicar(db,task){
 const {data:{user}}=await db.auth.getUser();
 if(!user)return;
 const key='dc-borrador-'+user.id;
 const draft=JSON.parse(sessionStorage.getItem(key)||'null');
 if(!draft||draft.task!==task)return;
 sessionStorage.removeItem(key);
 if(draft.expires<Date.now())return;
 const f=extraer(draft.text),$=id=>document.getElementById(id);
 if(task==='receta'){
  $('receta').elements.nombre.value=f.nombre||'';
  $('minutos').value=f.minutos;$('porciones_lote').value=f.porciones;
  $('procedimiento').value=draft.text;
  $('nota').textContent='Borrador de Dulce IA. Vinculá los ingredientes con sus cantidades para calcular el costo antes de guardar.';
  $('receta').scrollIntoView();
 }else{
  for(const id of ['pedido','fecha','porciones','tamano','decoracion'])$(id).value=f[id]||'';
  const note=document.createElement('p');note.style.whiteSpace='pre-line';
  note.textContent='Borrador de Dulce IA. Revisá el pedido y elegí el cliente y las recetas.\n'+draft.text;
  $('constructor').before(note);
  $('pedido').dispatchEvent(new Event('input',{bubbles:true}));
 }
}
