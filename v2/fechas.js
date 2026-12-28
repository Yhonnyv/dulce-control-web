// Formato de entrada de fechas en español (dd/mm/aaaa) con sincronización ISO (AAAA-MM-DD).

export function isoADmy(iso){
 const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||'').trim());
 if(!m)return '';
 return m[3]+'/'+m[2]+'/'+m[1];
}

export function dmyAIso(texto){
 const clean=String(texto||'').trim();
 if(!clean)return '';
 const m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(clean);
 if(!m)return null;
 const d=Number(m[1]),mo=Number(m[2]),y=Number(m[3]);
 if(y<1900||y>2100||mo<1||mo>12||d<1||d>31)return null;
 const dt=new Date(Date.UTC(y,mo-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;
 return String(y).padStart(4,'0')+'-'+String(mo).padStart(2,'0')+'-'+String(d).padStart(2,'0');
}

export function formatearEntradaFecha(raw){
 const digits=String(raw||'').replace(/\D+/g,'').slice(0,8);
 if(digits.length<=2)return digits;
 if(digits.length<=4)return digits.slice(0,2)+'/'+digits.slice(2);
 return digits.slice(0,2)+'/'+digits.slice(2,4)+'/'+digits.slice(4);
}

export function validarFechaTexto(texto,{min='',max='',required=false}={}){
 const clean=String(texto||'').trim();
 if(!clean)return required?'Completá la fecha (dd/mm/aaaa).':'';
 const iso=dmyAIso(clean);
 if(!iso)return 'Ingresá una fecha válida (día/mes/año, ej. 28/12/2026).';
 if(min&&iso<min)return 'La fecha no puede ser anterior al '+isoADmy(min)+'.';
 if(max&&iso>max)return 'La fecha no puede ser posterior al '+isoADmy(max)+'.';
 return '';
}

const CAL_SVG='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M7 14h2m4 0h3M7 17h2"/></svg>';

export function mejorarCampoFecha(native){
 if(!native||native.dataset?.dcFecha==='1')return;
 native.dataset.dcFecha='1';

 const proto=Object.getPrototypeOf(native);
 const valDesc=Object.getOwnPropertyDescriptor(proto,'value');
 const disDesc=Object.getOwnPropertyDescriptor(proto,'disabled');
 const reqDesc=Object.getOwnPropertyDescriptor(proto,'required');
 const minDesc=Object.getOwnPropertyDescriptor(proto,'min');
 const maxDesc=Object.getOwnPropertyDescriptor(proto,'max');

 let isRequired=Boolean(native.required);
 let minVal=native.min||'';
 let maxVal=native.max||'';
 if(reqDesc?.set)reqDesc.set.call(native,false);
 native.removeAttribute('required');

 const wrap=document.createElement('span');
 wrap.className='dc-fecha-wrap';

 const vis=document.createElement('input');
 vis.type='text';
 vis.inputMode='numeric';
 vis.autocomplete='off';
 vis.placeholder='dd/mm/aaaa';
 vis.maxLength=10;
 vis.className=(native.className?native.className+' ':'')+'dc-fecha-vis';
 vis.required=isRequired;
 vis.disabled=native.disabled;
 const ariaLabel=native.getAttribute('aria-label');
 if(ariaLabel)vis.setAttribute('aria-label',ariaLabel);

 const btn=document.createElement('button');
 btn.type='button';
 btn.className='dc-fecha-btn';
 btn.title='Elegir fecha en calendario';
 btn.setAttribute('aria-label','Elegir fecha en calendario');
 btn.innerHTML=CAL_SVG;
 btn.disabled=native.disabled;

 native.classList.add('dc-fecha-nativa');
 native.tabIndex=-1;
 native.setAttribute('aria-hidden','true');

 const parent=native.parentNode;
 if(parent){
  parent.insertBefore(wrap,native);
  wrap.append(vis,btn,native);
 }

 const getRaw=()=>valDesc?.get?valDesc.get.call(native):native.value;
 const setRaw=v=>{if(valDesc?.set)valDesc.set.call(native,v)};

 function syncValidity(){
  const err=validarFechaTexto(vis.value,{min:minVal,max:maxVal,required:isRequired});
  vis.setCustomValidity(err);
 }

 function syncFromNative(){
  const iso=getRaw();
  vis.value=isoADmy(iso);
  syncValidity();
 }

 function emitNative(){
  native.dispatchEvent(new Event('input',{bubbles:true}));
  native.dispatchEvent(new Event('change',{bubbles:true}));
 }

 vis.addEventListener('input',e=>{
  const isDelete=e?.inputType?.startsWith('delete');
  if(!isDelete){
   const formatted=formatearEntradaFecha(vis.value);
   if(formatted!==vis.value)vis.value=formatted;
  }
  const clean=vis.value.trim();
  if(!clean){
   if(getRaw()!==''){setRaw('');emitNative()}
  }else if(clean.length===10){
   const iso=dmyAIso(clean);
   if(iso&&iso!==getRaw()){setRaw(iso);emitNative()}
  }
  syncValidity();
 });

 vis.addEventListener('blur',()=>{
  const clean=vis.value.trim();
  if(!clean){
   if(getRaw()!==''){setRaw('');emitNative()}
   syncValidity();return;
  }
  const iso=dmyAIso(clean);
  if(iso){
   vis.value=isoADmy(iso);
   if(iso!==getRaw()){setRaw(iso);emitNative()}
  }else if(getRaw()!==''){
   setRaw('');emitNative();
  }
  syncValidity();
 });

 native.addEventListener('change',()=>{
  const iso=getRaw();
  const next=isoADmy(iso);
  if(vis.value!==next){vis.value=next;syncValidity()}
 });

 native.addEventListener('focus',()=>{if(!vis.disabled)vis.focus()});

 btn.onclick=()=>{
  if(vis.disabled)return;
  try{
   if(typeof native.showPicker==='function'){native.showPicker();return}
  }catch{}
  vis.focus();
 };

 if(valDesc){
  Object.defineProperty(native,'value',{
   configurable:true,
   get(){return getRaw()},
   set(v){setRaw(v);syncFromNative()}
  });
 }
 if(disDesc){
  Object.defineProperty(native,'disabled',{
   configurable:true,
   get(){return disDesc.get.call(native)},
   set(v){const b=Boolean(v);disDesc.set.call(native,b);vis.disabled=btn.disabled=b}
  });
 }
 if(reqDesc){
  Object.defineProperty(native,'required',{
   configurable:true,
   get(){return isRequired},
   set(v){isRequired=Boolean(v);vis.required=isRequired;syncValidity()}
  });
 }
 if(minDesc){
  Object.defineProperty(native,'min',{
   configurable:true,
   get(){return minVal},
   set(v){minVal=String(v||'');minDesc.set.call(native,minVal);syncValidity()}
  });
 }
 if(maxDesc){
  Object.defineProperty(native,'max',{
   configurable:true,
   get(){return maxVal},
   set(v){maxVal=String(v||'');maxDesc.set.call(native,maxVal);syncValidity()}
  });
 }

 native.form?.addEventListener('reset',()=>setTimeout(syncFromNative,0));
 syncFromNative();
}

export function mejorarFechas(root=document){
 for(const el of root.querySelectorAll('input[type="date"]'))mejorarCampoFecha(el);
}
