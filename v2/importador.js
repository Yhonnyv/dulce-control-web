// Motor multi-formato de importación de recetas: XLSX (3 hojas o libre), CSV, TSV, JSON y TXT/MD.
import {normIA,emparejarIngrediente,cantidadEnUnidadBase} from './asistente.js';

export const FORMATOS_ACEPTADOS='.xlsx,.csv,.tsv,.json,.txt,.md';

const SINONIMOS={
 receta_id:['receta_id','id_receta','clave_receta','codigo','cod','id'],
 nombre_receta:['nombre_receta','receta','titulo','nombre_torta','producto','preparacion','plato','nombre'],
 categoria:['categoria','rubro','tipo','grupo','familia'],
 diametro_cm:['diametro_cm','diametro','molde','molde_cm','tamano','tamanio'],
 porciones:['porciones','rinde','rendimiento','porciones_lote','unidades_rinde'],
 minutos:['minutos','tiempo','tiempo_min','duracion'],
 componente:['componente','parte','seccion','subreceta','capa','etapa'],
 ingrediente:['ingrediente','insumo','materia_prima','item','elemento'],
 cantidad:['cantidad','cant','qty','peso','volumen','medida_cant'],
 unidad:['unidad','u','unid','medida','unidad_medida','ud'],
 procedimiento:['procedimiento','pasos','instrucciones','elaboracion','notas','metodo'],
 precio:['precio','precio_presentacion','precio_presentacion_ars','precio_unitario','costo']
};

export function decodificarTexto(buffer){
 const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
 // Quitar BOM UTF-8 si existe
 const clean=bytes.length>=3&&bytes[0]===0xEF&&bytes[1]===0xBB&&bytes[2]===0xBF?bytes.subarray(3):bytes;
 try{
  return new TextDecoder('utf-8',{fatal:true}).decode(clean);
 }catch{
  return new TextDecoder('windows-1252').decode(clean);
 }
}

export function detectarDelimitador(texto){
 const primeras=String(texto||'').split(/\r?\n/).filter(l=>l.trim()).slice(0,6);
 if(!primeras.length)return ',';
 const score=sep=>{
  const counts=primeras.map(l=>{
   let q=false,c=0;
   for(const ch of l){if(ch==='"')q=!q;else if(!q&&ch===sep)c++}
   return c;
  });
  if(counts[0]===0)return -1;
  const consistentes=counts.every(n=>n===counts[0])?10:0;
  return counts[0]+consistentes;
 };
 const opts=[',',';','\t'];
 opts.sort((a,b)=>score(b)-score(a));
 return score(opts[0])>0?opts[0]:',';
}

export function parsearTablaDelim(texto,delim=null){
 const sep=delim||detectarDelimitador(texto);
 const filas=[];
 let fila=[],campo='',enComillas=false;
 const src=String(texto||'');
 for(let i=0;i<src.length;i++){
  const ch=src[i];
  if(enComillas){
   if(ch==='"'){
    if(src[i+1]==='"'){campo+='"';i++}
    else enComillas=false;
   }else campo+=ch;
  }else{
   if(ch==='"'&&!campo.length)enComillas=true;
   else if(ch===sep){fila.push(campo.trim());campo=''}
   else if(ch==='\n'||ch==='\r'){
    if(ch==='\r'&&src[i+1]==='\n')i++;
    fila.push(campo.trim());
    if(fila.some(c=>c!==''))filas.push(fila);
    fila=[];campo='';
   }else campo+=ch;
  }
 }
 fila.push(campo.trim());
 if(fila.some(c=>c!==''))filas.push(fila);
 return filas;
}

export function normalizarUnidadImport(u){
 const c=normIA(u);
 if(c==='kg'||c==='kilo'||c==='kilos'||c==='kilogramo'||c==='kilogramos')return {base:'g',factor:1000,raw:u};
 if(c==='g'||c==='gr'||c==='grs'||c==='gramo'||c==='gramos')return {base:'g',factor:1,raw:u};
 if(c==='l'||c==='lt'||c==='lts'||c==='litro'||c==='litros')return {base:'ml',factor:1000,raw:u};
 if(c==='ml'||c==='cc'||c==='mililitro'||c==='mililitros')return {base:'ml',factor:1,raw:u};
 if(c==='u'||c==='un'||c==='unid'||c==='unidad'||c==='unidades'||c==='ud'||c==='uds'||c==='pieza'||c==='piezas'||c==='huevo'||c==='huevos')return {base:'u',factor:1,raw:u};
 if(c.startsWith('taza')||c.startsWith('cda')||c.includes('cucharada')||c.startsWith('cdita')||c.includes('cucharadita')){
  return {base:'g',factor:null,cocina:c,raw:u};
 }
 return {base:'u',factor:1,raw:u};
}

function parseNumeroFlex(v){
 if(typeof v==='number')return Number.isFinite(v)?v:NaN;
 const s=String(v??'').trim();
 if(!s)return NaN;
 // Soportar fracciones simples como 1/2 o 1 1/2
 const frac=s.match(/^(\d+)\s+(\d+)\/(\d+)$/)||s.match(/^(\d+)\/(\d+)$/);
 if(frac){
  if(frac.length===4)return Number(frac[1])+Number(frac[2])/Number(frac[3]);
  return Number(frac[1])/Number(frac[2]);
 }
 const clean=s.replace(/\$/g,'').replace(/\s+/g,'').replace(',','.');
 const n=Number(clean);
 return Number.isFinite(n)?n:NaN;
}

function mapearEncabezados(headers){
 const map={};
 const usados=new Set();
 const normHeaders=headers.map(h=>normIA(h).replace(/\s+/g,'_'));
 // Primera pasada: coincidencias exactas
 for(const [campo,lista] of Object.entries(SINONIMOS)){
  for(const alias of lista){
   const idx=normHeaders.findIndex((h,i)=>!usados.has(i)&&(h===alias||h.replace(/_/g,'')===alias.replace(/_/g,'')));
   if(idx>=0){map[campo]=idx;usados.add(idx);break}
  }
 }
 // Segunda pasada: inclusión parcial para campos faltantes
 for(const [campo,lista] of Object.entries(SINONIMOS)){
  if(map[campo]!==undefined)continue;
  for(const alias of lista){
   const idx=normHeaders.findIndex((h,i)=>!usados.has(i)&&h.includes(alias));
   if(idx>=0){map[campo]=idx;usados.add(idx);break}
  }
 }
 return map;
}

export function tablaARecetas(filas,nombreArchivo='Receta importada'){
 if(!Array.isArray(filas)||filas.length<2)throw Error('El archivo no tiene filas suficientes para importar.');
 // Buscar la primera fila que parezca encabezado
 let headIdx=0,cols=null;
 for(let i=0;i<Math.min(10,filas.length);i++){
  const cand=mapearEncabezados(filas[i].map(x=>String(x??'')));
  if(cand.ingrediente!==undefined&&cand.cantidad!==undefined){headIdx=i;cols=cand;break}
 }
 if(!cols||cols.ingrediente===undefined||cols.cantidad===undefined){
  throw Error('No se encontraron columnas de «ingrediente» y «cantidad». Revisá los encabezados o descargá la plantilla simple CSV.');
 }

 const byRec=new Map();
 const fallbackNombre=nombreArchivo.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim()||'Receta importada';

 for(let r=headIdx+1;r<filas.length;r++){
  const row=filas[r];
  if(!row||!row.some(c=>String(c??'').trim()!==''))continue;
  const val=k=>cols[k]!==undefined?String(row[cols[k]]??'').trim():'';
  const ingNombre=val('ingrediente');
  const cantRaw=parseNumeroFlex(cols.cantidad!==undefined?row[cols.cantidad]:'');
  if(!ingNombre||!(cantRaw>0))continue;

  const recId=val('receta_id');
  const recNombre=val('nombre_receta')||fallbackNombre;
  const key=recId?normIA(recId):normIA(recNombre);

  if(!byRec.has(key)){
   byRec.set(key,{
    clave:recId||'',
    nombre:recNombre,
    categoria:val('categoria')||'Pastelería',
    diametro_cm:Number(parseNumeroFlex(val('diametro_cm')))||null,
    porciones:Number(parseNumeroFlex(val('porciones')))||null,
    minutos:Number(parseNumeroFlex(val('minutos')))||null,
    procedimientoRaw:val('procedimiento'),
    componentesOrden:[],
    ingredientesBrutos:[]
   });
  }
  const rec=byRec.get(key);
  if(val('procedimiento')&&!rec.procedimientoRaw)rec.procedimientoRaw=val('procedimiento');

  const uInfo=normalizarUnidadImport(val('unidad')||'u');
  const cantidadBase=uInfo.factor!==null
   ?Number((cantRaw*uInfo.factor).toFixed(4))
   :cantidadEnUnidadBase(cantRaw,uInfo.cocina,'g',ingNombre);

  const comp=val('componente');
  const precio=parseNumeroFlex(val('precio'));
  rec.ingredientesBrutos.push({
   nombre:ingNombre,
   unidadBase:uInfo.base,
   cantidad:cantidadBase,
   cantidadOriginal:cantRaw,
   unidadOriginal:val('unidad')||uInfo.base,
   componente:comp,
   precio:Number.isFinite(precio)&&precio>=0?precio:0
  });
  if(comp&&!rec.componentesOrden.includes(comp))rec.componentesOrden.push(comp);
 }

 const recetas=Array.from(byRec.values()).map(normalizarRecetaAgrupada).filter(r=>r.ingredientes.length>0);
 if(!recetas.length)throw Error('No se detectaron recetas válidas con ingredientes y cantidades mayores a cero.');
 return recetas;
}

function normalizarRecetaAgrupada(rec){
 // Unificar ingredientes repetidos dentro de la misma receta (sumando cantidades)
 const agg=new Map();
 for(const it of rec.ingredientesBrutos){
  const k=normIA(it.nombre)+'::'+it.unidadBase;
  if(agg.has(k)){
   const prev=agg.get(k);
   prev.cantidad=Number((prev.cantidad+it.cantidad).toFixed(4));
   if(it.componente&&!prev.componentes.includes(it.componente))prev.componentes.push(it.componente);
   if(it.precio>0&&!prev.precio)prev.precio=it.precio;
  }else{
   agg.set(k,{
    nombre:it.nombre,
    unidadBase:it.unidadBase,
    cantidad:it.cantidad,
    precio:it.precio||0,
    componentes:it.componente?[it.componente]:[]
   });
  }
 }
 // Armar procedimiento con desglose por componente si el archivo trajo componentes (Bizcochuelo / Relleno / Cobertura)
 let procedimiento=rec.procedimientoRaw||'';
 if(!procedimiento&&rec.componentesOrden.length){
  const bloques=rec.componentesOrden.map(comp=>{
   const items=rec.ingredientesBrutos.filter(i=>i.componente===comp)
    .map(i=>`${i.cantidadOriginal} ${i.unidadOriginal} ${i.nombre}`);
   return `${comp}: ${items.join(', ')}.`;
  });
  procedimiento=bloques.join('\n');
 }
 return {
  incluir:true,
  clave:rec.clave,
  nombre:rec.nombre,
  categoria:rec.categoria||'Pastelería',
  diametro_cm:rec.diametro_cm&&rec.diametro_cm>0?Math.round(rec.diametro_cm):null,
  porciones:rec.porciones&&rec.porciones>0?Math.round(rec.porciones):null,
  minutos:rec.minutos&&rec.minutos>0?Math.round(rec.minutos):null,
  procedimiento,
  ingredientes:Array.from(agg.values())
 };
}

export function jsonARecetas(texto){
 let data;
 try{data=JSON.parse(texto)}catch{throw Error('El archivo JSON no es válido.')}
 const lista=Array.isArray(data)?data:Array.isArray(data?.recetas)?data.recetas:[data];
 const out=[];
 for(const item of lista){
  if(!item||typeof item!=='object')continue;
  const nombre=String(item.nombre||item.nombre_receta||item.titulo||'').trim();
  const rawIng=Array.isArray(item.ingredientes)?item.ingredientes:Array.isArray(item.detalle)?item.detalle:[];
  if(!nombre||!rawIng.length)continue;
  const brutos=[];
  const comps=[];
  for(const ing of rawIng){
   const nom=String(ing.nombre||ing.ingrediente||'').trim();
   const cant=parseNumeroFlex(ing.cantidad);
   if(!nom||!(cant>0))continue;
   const uInfo=normalizarUnidadImport(ing.unidad||ing.unidadBase||'g');
   const cantidad=uInfo.factor!==null?Number((cant*uInfo.factor).toFixed(4)):cantidadEnUnidadBase(cant,uInfo.cocina,'g',nom);
   const comp=String(ing.componente||'').trim();
   if(comp&&!comps.includes(comp))comps.push(comp);
   brutos.push({nombre:nom,unidadBase:uInfo.base,cantidad,cantidadOriginal:cant,unidadOriginal:ing.unidad||uInfo.base,componente:comp,precio:Number(ing.precio)||0});
  }
  if(!brutos.length)continue;
  out.push(normalizarRecetaAgrupada({
   clave:String(item.clave||item.receta_id||''),
   nombre,
   categoria:String(item.categoria||'Pastelería').trim()||'Pastelería',
   diametro_cm:Number(item.diametro_cm||item.molde)||null,
   porciones:Number(item.porciones||item.porciones_lote||item.rendimiento)||null,
   minutos:Number(item.minutos)||null,
   procedimientoRaw:String(item.procedimiento||item.pasos||'').trim(),
   componentesOrden:comps,
   ingredientesBrutos:brutos
  }));
 }
 if(!out.length)throw Error('El archivo JSON no contiene recetas con ingredientes válidos.');
 return out;
}

export function txtARecetas(texto,nombreArchivo='Receta importada'){
 const bloques=String(texto||'').split(/\r?\n\s*---+\s*\r?\n|\r?\n(?=#+\s)|\r?\n(?=Receta\s*:)/i).map(b=>b.trim()).filter(Boolean);
 const out=[];
 const fallback=nombreArchivo.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim()||'Receta importada';

 for(const bloque of bloques){
  const lines=bloque.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  if(!lines.length)continue;
  let nombre='',categoria='Pastelería',porciones=null,minutos=null,diametro=null;
  const brutos=[],pasos=[];
  let enPasos=false;
  for(let i=0;i<lines.length;i++){
   const l=lines[i];
   if(/^#+\s*/.test(l)){if(!nombre)nombre=l.replace(/^#+\s*/,'').trim();continue}
   if(/^(?:nombre|receta)\s*:/i.test(l)){nombre=l.replace(/^(?:nombre|receta)\s*:/i,'').trim();continue}
   if(/^categor[ií]a\s*:/i.test(l)){categoria=l.replace(/^categor[ií]a\s*:/i,'').trim()||'Pastelería';continue}
   if(/^porciones?\s*:/i.test(l)){porciones=parseInt(l.replace(/\D+/g,''),10)||null;continue}
   if(/^(?:minutos?|tiempo)\s*:/i.test(l)){minutos=parseInt(l.replace(/\D+/g,''),10)||null;continue}
   if(/^(?:molde|di[aá]metro)\s*:/i.test(l)){diametro=parseInt(l.replace(/\D+/g,''),10)||null;continue}
   if(/^(?:procedimiento|preparaci[oó]n|pasos)\s*:?/i.test(l)){enPasos=true;continue}
   if(/^ingredientes\s*:?/i.test(l)){enPasos=false;continue}

   if(!enPasos){
    // Detectar línea de ingrediente: "- 250 g Harina 0000" o "Harina 0000: 250 g"
    const clean=l.replace(/^[\-\*•]\s*/,'');
    const m1=clean.match(/^(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(kg|g|gr|grs|ml|cc|l|lt|lts|u|un|unid(?:ades?)?|tazas?|cdas?|cditas?|huevos?)?\s+(?:de\s+)?(.+)$/i);
    const m2=clean.match(/^([^:]{2,60}):\s*(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(kg|g|gr|grs|ml|cc|l|lt|lts|u|un|unid(?:ades?)?|tazas?|cdas?|cditas?)?$/i);
    if(m1){
     const cant=parseNumeroFlex(m1[1]);
     const uRaw=m1[2]||'u';
     const nom=m1[3].trim();
     const uInfo=normalizarUnidadImport(uRaw);
     const cantidad=uInfo.factor!==null?Number((cant*uInfo.factor).toFixed(4)):cantidadEnUnidadBase(cant,uInfo.cocina,'g',nom);
     brutos.push({nombre:nom,unidadBase:uInfo.base,cantidad,cantidadOriginal:cant,unidadOriginal:uRaw,componente:'',precio:0});
     continue;
    }
    if(m2){
     const nom=m2[1].trim(),cant=parseNumeroFlex(m2[2]),uRaw=m2[3]||'u';
     const uInfo=normalizarUnidadImport(uRaw);
     const cantidad=uInfo.factor!==null?Number((cant*uInfo.factor).toFixed(4)):cantidadEnUnidadBase(cant,uInfo.cocina,'g',nom);
     brutos.push({nombre:nom,unidadBase:uInfo.base,cantidad,cantidadOriginal:cant,unidadOriginal:uRaw,componente:'',precio:0});
     continue;
    }
    if(i===0&&!nombre){nombre=clean;continue}
   }
   pasos.push(l);
  }
  if(!brutos.length)continue;
  out.push(normalizarRecetaAgrupada({
   clave:'',
   nombre:nombre||(bloques.length>1?`${fallback} ${out.length+1}`:fallback),
   categoria,diametro_cm:diametro,porciones,minutos,
   procedimientoRaw:pasos.join('\n'),
   componentesOrden:[],
   ingredientesBrutos:brutos
  }));
 }
 if(!out.length)throw Error('No se reconocieron recetas con cantidades e ingredientes en el archivo de texto.');
 return out;
}

// ==================== LECTOR XLSX FLEXIBLE (ZIP + XML SIN DEPENDENCIAS) ====================
async function descomprimirDeflateRaw(bytes,expectedSize){
 if(typeof DecompressionStream!=='undefined'){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader=stream.getReader();
  const out=new Uint8Array(expectedSize);let offset=0;
  while(true){
   const {done,value}=await reader.read();if(done)break;
   if(offset+value.length>expectedSize){await reader.cancel();throw Error('Expansión XLSX inválida.')}
   out.set(value,offset);offset+=value.length;
  }
  if(offset!==expectedSize)throw Error('Tamaño XML inconsistente.');
  return out;
 }
 // Fallback para Node.js en tests sin DecompressionStream global si hiciera falta
 const zlib=await import('node:zlib');
 return new Uint8Array(zlib.inflateRawSync(bytes));
}

export async function leerHojasXlsx(buffer){
 const raw=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
 const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
 const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);
 const utf=new TextDecoder('utf-8',{fatal:true});
 let end=raw.length-22;
 while(end>=Math.max(0,raw.length-65557)&&u32(end)!==0x06054b50)end--;
 if(end<0||u16(end+10)>400)throw Error('El archivo .xlsx está dañado o no es válido.');
 const members=new Map();
 let pos=u32(end+16),totalSize=0;
 for(let i=0;i<u16(end+10);i++){
  if(u32(pos)!==0x02014b50)throw Error('Directorio XLSX incompleto.');
  const flags=u16(pos+8),method=u16(pos+10),compressed=u32(pos+20),size=u32(pos+24),n=u16(pos+28);
  const name=utf.decode(raw.subarray(pos+46,pos+46+n)),local=u32(pos+42);
  totalSize+=size;
  if(flags&1||![0,8].includes(method)||totalSize>25*1024*1024)throw Error('Libro Excel protegido o demasiado grande.');
  if(u32(local)!==0x04034b50)throw Error('Entrada XLSX dañada.');
  const start=local+30+u16(local+26)+u16(local+28);
  members.set(name,{start,compressed,size,method});
  pos+=46+n+u16(pos+30)+u16(pos+32);
 }
 async function readText(name){
  const m=members.get(name);
  if(!m)return null;
  const slice=raw.subarray(m.start,m.start+m.compressed);
  const bytes=m.method===8?await descomprimirDeflateRaw(slice,m.size):slice;
  return utf.decode(bytes);
 }
 const unesc=s=>String(s||'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCharCode(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCharCode(Number(d)));

 // Leer sharedStrings.xml
 const ssXml=await readText('xl/sharedStrings.xml');
 const strings=[];
 if(ssXml){
  for(const m of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)){
   const parts=[];
   for(const t of m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g))parts.push(unesc(t[1]));
   strings.push(parts.join(''));
  }
 }
 const wbXml=await readText('xl/workbook.xml');
 const relsXml=await readText('xl/_rels/workbook.xml.rels');
 if(!wbXml||!relsXml)throw Error('No se encontró la estructura de hojas en el archivo Excel.');

 const rels=new Map();
 for(const m of relsXml.matchAll(/<Relationship\b([^>]+)\/?>/g)){
  const a=m[1];
  const id=(a.match(/\bId="([^"]+)"/)||[])[1];
  const target=(a.match(/\bTarget="([^"]+)"/)||[])[1];
  if(id&&target)rels.set(id,target);
 }

 const hojas=[];
 for(const m of wbXml.matchAll(/<sheet\b([^>]+)\/?>/g)){
  const a=m[1];
  const name=unesc((a.match(/\bname="([^"]+)"/)||[])[1]||'Hoja');
  const state=(a.match(/\bstate="([^"]+)"/)||[])[1]||'visible';
  const rId=(a.match(/\br:id="([^"]+)"/)||[])[1];
  if(state!=='visible'||!rId)continue;
  const target=rels.get(rId);
  if(!target)continue;
  const path=target.startsWith('/')?target.slice(1):(target.startsWith('xl/')?target:'xl/'+target);
  const shXml=await readText(path);
  if(!shXml)continue;
  const filas=[];
  for(const rm of shXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
   const rowVals=[];
   for(const cm of rm[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)){
    const attrs=cm[1],inner=cm[2];
    const ref=(attrs.match(/\br="([A-Z]+)\d+"/)||[])[1];
    if(!ref)continue;
    const col=[...ref].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;
    const t=(attrs.match(/\bt="([^"]+)"/)||[])[1]||'';
    let val='';
    if(t==='inlineStr'){
     const parts=[];
     for(const tm of inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g))parts.push(unesc(tm[1]));
     val=parts.join('');
    }else{
     const vm=inner.match(/<v[^>]*>([\s\S]*?)<\/v>/);
     if(!vm)continue;
     const rawV=unesc(vm[1]);
     if(t==='s')val=strings[Number(rawV)]??'';
     else if(t==='str'||t==='b')val=rawV;
     else{
      const num=Number(rawV);
      val=Number.isFinite(num)?num:rawV;
     }
    }
    rowVals[col]=val;
   }
   if(rowVals.some(v=>v!==undefined&&String(v).trim()!==''))filas.push(rowVals);
  }
  hojas.push({nombre:name,filas});
 }
 return hojas;
}

export async function analizarArchivoRecetas(file,bufferOpcional=null){
 const nombre=file?.name||'archivo';
 const size=file?.size??bufferOpcional?.byteLength??0;
 if(size>5*1024*1024)throw Error('El archivo supera los 5 MB. Probá dividiéndolo en partes más chicas.');
 const ext=(nombre.split('.').pop()||'').toLowerCase();
 const buf=bufferOpcional||(await file.arrayBuffer());

 if(ext==='csv'||ext==='tsv'){
  const texto=decodificarTexto(buf);
  const filas=parsearTablaDelim(texto,ext==='tsv'?'\t':null);
  return {modo:'flexible',formato:ext.toUpperCase(),recetas:tablaARecetas(filas,nombre)};
 }
 if(ext==='json'){
  const texto=decodificarTexto(buf);
  return {modo:'flexible',formato:'JSON',recetas:jsonARecetas(texto)};
 }
 if(ext==='txt'||ext==='md'){
  const texto=decodificarTexto(buf);
  return {modo:'flexible',formato:ext.toUpperCase(),recetas:txtARecetas(texto,nombre)};
 }
 if(ext==='xlsx'){
  const hojas=await leerHojasXlsx(buf);
  if(!hojas.length)throw Error('El archivo Excel no tiene hojas visibles con datos.');
  const nombresHojas=new Set(hojas.map(h=>h.nombre));
  // Si coincide exactamente con el contrato clásico de 3 hojas y existe window.leerRecetario, avisar modo contrato
  if(hojas.length===3&&nombresHojas.has('Ingredientes')&&nombresHojas.has('Recetas')&&nombresHojas.has('DetalleRecetas')){
   return {modo:'contrato',formato:'XLSX (3 hojas)'};
  }
  // Modo flexible: probar todas las hojas (puede ser 1 tabla general o 1 hoja por receta)
  const todas=[];
  for(const h of hojas){
   try{
    const parcial=tablaARecetas(h.filas,hojas.length>1?h.nombre:nombre);
    todas.push(...parcial);
   }catch{}
  }
  if(!todas.length)throw Error('No se encontraron columnas de «ingrediente» y «cantidad» en el Excel. Podés descargar la plantilla simple CSV o usar el formato de 3 hojas.');
  return {modo:'flexible',formato:'XLSX',recetas:todas};
 }
 throw Error('Formato no soportado. Subí un archivo .xlsx, .csv, .tsv, .json o .txt.');
}

export function prepararVinculosImportacion(recetasImportadas,catalogoIngredientes=[],catalogoRecetas=[]){
 const recsExistentes=new Map((catalogoRecetas||[]).filter(r=>!r.eliminada).map(r=>[normIA(r.nombre),r]));
 const ingredientesUnicos=new Map();

 const recetas=recetasImportadas.map(r=>{
  const matchRec=recsExistentes.get(normIA(r.nombre))||null;
  const ingredientes=r.ingredientes.map(ing=>{
   const matchIng=emparejarIngrediente(ing.nombre,'',catalogoIngredientes);
   const key=normIA(ing.nombre)+'::'+(matchIng?.unidad_base||ing.unidadBase);
   if(!ingredientesUnicos.has(key)){
    ingredientesUnicos.set(key,{
     nombre:matchIng?.nombre||ing.nombre,
     unidadBase:matchIng?.unidad_base||ing.unidadBase,
     existenteId:matchIng?.id||'',
     precio:ing.precio||0
    });
   }
   return {
    ...ing,
    ingredienteId:matchIng?.id||'',
    ingredienteNombreVinculado:matchIng?.nombre||'',
    unidadBase:matchIng?.unidad_base||ing.unidadBase
   };
  });
  return {
   ...r,
   existenteId:matchRec?.id||'',
   accion:matchRec?'omitir':'alta', // 'alta' | 'omitir' | 'copia' | 'actualizar'
   ingredientes
  };
 });

 const listaIngs=Array.from(ingredientesUnicos.values());
 return {
  recetas,
  resumen:{
   totalRecetas:recetas.length,
   recetasDuplicadas:recetas.filter(r=>r.existenteId).length,
   totalIngredientes:listaIngs.length,
   ingredientesNuevos:listaIngs.filter(i=>!i.existenteId).length,
   ingredientesExistentes:listaIngs.filter(i=>i.existenteId).length
  }
 };
}

export function generarPlantillaCsvSimple(){
 const filas=[
  ['receta_id','nombre_receta','categoria','diametro_cm','porciones','componente','ingrediente','cantidad','unidad'],
  ['REC001','Torta de vainilla','Clásica','20','12','Bizcochuelo','Harina 0000','250','g'],
  ['REC001','Torta de vainilla','Clásica','20','12','Bizcochuelo','Azúcar','220','g'],
  ['REC001','Torta de vainilla','Clásica','20','12','Bizcochuelo','Huevos','4','unidades'],
  ['REC001','Torta de vainilla','Clásica','20','12','Relleno','Dulce de leche repostero','400','g']
 ];
 return '\uFEFF'+filas.map(r=>r.join(',')).join('\n');
}
