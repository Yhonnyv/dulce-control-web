// Lector del contrato XLSX de Dulce Control. Procesa OOXML localmente, con límites antes y durante la expansión.
window.leerRecetario = async function(file) {
    const fail=message=>{throw Error(message);};
    if(!/\.xlsx$/i.test(file.name)||file.size>2*1024*1024) fail("Elegí un .xlsx de hasta 2 MiB.");
    const raw=new Uint8Array(await file.arrayBuffer()), view=new DataView(raw.buffer);
    const u16=p=>view.getUint16(p,true), u32=p=>view.getUint32(p,true), utf=new TextDecoder("utf-8",{fatal:true});
    let end=raw.length-22;
    while(end>=Math.max(0,raw.length-65557) && u32(end)!==0x06054b50) end--;
    if(end<0 || end<raw.length-65557 || u16(end+4)||u16(end+6)||u16(end+10)>300) fail("Contenedor XLSX inválido.");
    const members=new Map();let pos=u32(end+16),totalSize=0;
    for(let i=0;i<u16(end+10);i++){
        if(u32(pos)!==0x02014b50) fail("Directorio XLSX incompleto.");
        const flags=u16(pos+8), method=u16(pos+10),crc=u32(pos+16),compressed=u32(pos+20),size=u32(pos+24),n=u16(pos+28);
        const name=utf.decode(raw.slice(pos+46,pos+46+n)),local=u32(pos+42);
        totalSize+=size;
        if(members.has(name)||flags&1||![0,8].includes(method)||totalSize>20*1024*1024||/vbaProject|externalLinks|macrosheets|embeddings/i.test(name)) fail("Libro incompatible o demasiado grande.");
        if(u32(local)!==0x04034b50) fail("Entrada XLSX dañada.");
        const start=local+30+u16(local+26)+u16(local+28);
        if(start+compressed>raw.length) fail("Entrada truncada.");
        members.set(name,{start,compressed,size,method,crc});pos+=46+n+u16(pos+30)+u16(pos+32);
    }
    async function xml(name){
        const m=members.get(name);if(!m) fail("Falta "+name);
        let stream=new Blob([raw.subarray(m.start,m.start+m.compressed)]).stream();
        if(m.method===8)stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
        const reader=stream.getReader(),bytes=new Uint8Array(m.size);let offset=0;
        while(true){const {done,value}=await reader.read();if(done)break;
            if(offset+value.length>m.size){await reader.cancel();fail("Expansión inválida.");}
            bytes.set(value,offset);offset+=value.length;}
        if(offset!==m.size)fail("Tamaño XML inconsistente.");
        let crc=-1;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
        if(((~crc)>>>0)!==m.crc)fail("Integridad del archivo incorrecta.");
        const source=utf.decode(bytes);if(/<!DOCTYPE|<!ENTITY/i.test(source))fail("XML incompatible.");
        const doc=new DOMParser().parseFromString(source,"application/xml");
        if(doc.getElementsByTagName("parsererror").length)fail("XML dañado.");
        return doc;
    }
    const nodes=(root,name)=>Array.from(root.getElementsByTagNameNS("*",name));
    const types=await xml("[Content_Types].xml");
    if(!nodes(types,"Override").some(e=>e.getAttribute("ContentType")==="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml")) fail("El libro debe ser .xlsx sin macros.");
    const book=await xml("xl/workbook.xml"), rels=await xml("xl/_rels/workbook.xml.rels");
    const rel=new Map(nodes(rels,"Relationship").map(x=>[x.getAttribute("Id"),x]));
    const strings=members.has("xl/sharedStrings.xml")?nodes(await xml("xl/sharedStrings.xml"),"si").map(si=>nodes(si,"t").map(t=>t.textContent).join("")):[];
    const schemas={Ingredientes:["clave_ingrediente","nombre","unidad_presentacion","cantidad_presentacion","precio_presentacion_ars"],Recetas:["clave_receta","nombre","rendimiento","unidad_rendimiento"],DetalleRecetas:["clave_receta","clave_ingrediente","cantidad","unidad"]};
    const result={};let count=0;
    for(const sheet of nodes(book,"sheet")){
        const name=sheet.getAttribute("name"),headers=schemas[name];
        if(!Object.hasOwn(schemas,name)||Object.hasOwn(result,name)||!["visible",null].includes(sheet.getAttribute("state")))fail("Se requieren las tres hojas visibles del contrato.");
        const link=rel.get(sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id"));
        const target=link?.getAttribute("Target")||"";
        if(!/^\/?(?:xl\/)?worksheets\/[\w.-]+\.xml$/.test(target)||link.getAttribute("TargetMode")==="External")fail("Hoja externa o ruta inválida.");
        const doc=await xml("xl/"+target.replace(/^\/?(?:xl\/)?/,""));
        if(nodes(doc,"f").length)fail(name+": usá valores en lugar de fórmulas.");
        let keys;const rows=[];
        for(const row of nodes(doc,"row")){
            const values=[];const index=row.getAttribute("r");
            for(const c of nodes(row,"c")){
                const ref=/^([A-Z]+)\d+$/.exec(c.getAttribute("r")||"");
                if(!ref)fail(name+": celda sin referencia.");
                const col=[...ref[1]].reduce((n,a)=>n*26+a.charCodeAt(0)-64,0)-1;
                const tt=c.getAttribute("t"),v=nodes(c,"v")[0]?.textContent;
                if(v===undefined&&tt!=="inlineStr")continue;
                if(col>=headers.length)fail(name+" "+index+": columna inesperada.");
                values[col]=tt==="inlineStr"?nodes(c,"t").map(t=>t.textContent).join(""):tt==="s"?strings[Number(v)]:(!tt||tt==="n")?Number(v):fail(name+" "+index+": tipo de celda inválido.");
            }
            if(!values.some(v=>v!==undefined&&v!==""))continue;
            if(!keys){keys=values.map(v=>String(v).trim());if(keys.length!==headers.length||headers.some(h=>!keys.includes(h)))fail(name+": revisá los encabezados.");continue;}
            const data={fila:Number(index)};
            keys.forEach((k,i)=>data[k]=values[i]??"");rows.push(data);
            if(++count>5000)fail("El libro supera las 5.000 filas.");
        }
        if(!keys)fail(name+": faltan encabezados.");result[name]=rows;
    }
    if(Object.keys(result).length!==3)fail("Faltan hojas del contrato.");
    function text(row,k,sheet){const v=row[k];if(typeof v!=="string"||!v.trim()||v.length>200)fail(sheet+" fila "+row.fila+" · "+k+": texto obligatorio.");return v.trim();}
    function number(row,k,sheet,zero=false){const v=row[k];if(typeof v!=="number"||!Number.isFinite(v)||(zero?v<0:v<=0))fail(sheet+" fila "+row.fila+" · "+k+": número inválido.");return v;}
    const units={g:["g",1],kg:["g",1000],ml:["ml",1],l:["ml",1000],u:["u",1]};
    function unit(row,k,sheet){const v=text(row,k,sheet).toLowerCase();if(!Object.hasOwn(units,v))fail(sheet+" fila "+row.fila+" · "+k+": unidad desconocida.");return units[v];}
    const ingredientes=result.Ingredientes.map(r=>{const [base,scale]=unit(r,"unidad_presentacion","Ingredientes");return {clave:text(r,"clave_ingrediente","Ingredientes"),nombre:text(r,"nombre","Ingredientes"),unidad_base:base,cantidad_presentacion:number(r,"cantidad_presentacion","Ingredientes")*scale,precio_presentacion:number(r,"precio_presentacion_ars","Ingredientes",true)};});
    const recetas=result.Recetas.map(r=>({clave:text(r,"clave_receta","Recetas"),nombre:text(r,"nombre","Recetas"),rendimiento:r.rendimiento===""?null:number(r,"rendimiento","Recetas"),unidad_rendimiento:r.unidad_rendimiento===""?null:text(r,"unidad_rendimiento","Recetas"),detalle:[]}));
    for(const group of [ingredientes,recetas])for(const key of ["clave","nombre"])if(new Set(group.map(x=>x[key].toLowerCase())).size!==group.length)fail("Clave o nombre repetido en el archivo.");
    const byKey=new Map(ingredientes.map(i=>[i.clave,i])),recipes=new Map(recetas.map(r=>[r.clave,r]));
    for(const r of result.DetalleRecetas){
        const recipe=recipes.get(r.clave_receta),ing=byKey.get(r.clave_ingrediente),[base,scale]=unit(r,"unidad","DetalleRecetas");
        if(!recipe||!ing||ing.unidad_base!==base||recipe.detalle.some(d=>d.clave===ing.clave))fail("DetalleRecetas fila "+r.fila+": referencia, unidad o duplicado inválido.");
        recipe.detalle.push({clave:ing.clave,cantidad:number(r,"cantidad","DetalleRecetas")*scale});
    }
    if(!recetas.length||recetas.some(r=>!r.detalle.length||(r.rendimiento===null)!==(r.unidad_rendimiento===null)))fail("Revisá el detalle y el rendimiento de cada receta.");
    return {ingredientes,recetas};
};
