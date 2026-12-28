document.addEventListener("dulce:sesion", async ({detail: db}) => {
    const status = document.querySelector("#estado");
    const ingredient = document.querySelector("#ingrediente");
    const recipe = document.querySelector("#receta");
    const material = document.querySelector("#material");
    const list = document.querySelector("#componentes");
    let ingredients = [];
    async function load() {
        const {data,error} = await db.from("ingredientes").select("*").eq("archivado",false).order("nombre");
        if (error) throw error;
        ingredients = data;
        ingredient.elements.existente.replaceChildren(
            new Option("Nuevo ingrediente",""),
            ...data.map(i => new Option((Number(i.precio_presentacion)>0?"":"⚠️ ")+i.nombre+(Number(i.precio_presentacion)>0?"":" (falta precio)"),i.id))
        );
        const aviso=document.getElementById("aviso-precios-ing");
        if(aviso){
            const faltantes=data.filter(i=>!(Number(i.precio_presentacion)>0));
            aviso.replaceChildren();
            aviso.hidden=!faltantes.length;
            if(faltantes.length){
                const title=document.createElement("strong");
                title.textContent="⚠️ Faltan agregar precios en "+faltantes.length+" ingrediente"+(faltantes.length===1?"":"s")+": ";
                const hint=document.createElement("span");
                hint.textContent="Tocá uno para completarlo rápido.";
                const chips=document.createElement("div");
                for(const f of faltantes.slice(0,25)){
                    const b=document.createElement("button");
                    b.type="button";b.className="chip-precio";b.textContent=f.nombre;
                    b.onclick=()=>{
                        ingredient.elements.existente.value=f.id;
                        ingredient.elements.existente.onchange();
                        ingredient.elements.precio.focus();
                        ingredient.elements.precio.select();
                    };
                    chips.append(b);
                }
                aviso.append(title,hint,chips);
            }
        }
    }
    ingredient.elements.existente.onchange = () => {
        const item = ingredients.find(i => i.id === ingredient.elements.existente.value);
        if (!item) { ingredient.reset(); return; }
        ingredient.elements.nombre.value = item.nombre;
        ingredient.elements.unidad.value = item.unidad_base;
        ingredient.elements.cantidad.value = item.cantidad_presentacion;
        ingredient.elements.precio.value = item.precio_presentacion;
    };
    const $=id=>document.getElementById(id);
    const studio=typeof RecetarioStudio==="undefined"?null:RecetarioStudio.start(db,filter);
    let fichas=[],actual=null,editing=false;
    // En bases anteriores, archivar una ficha importada la devolvería a pendientes.
    const canRemove=item=>!!item && (item.eliminada===false ||
        (item.eliminada===undefined && !item.archivado && !item.ficha_origen));
    const fields=["categoria","porciones_lote","minutos","merma","procedimiento"];
    const money=n=>n.toLocaleString("es-AR",{style:"currency",currency:"ARS"});
    const moneyGram=n=>n.toLocaleString("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:2,maximumFractionDigits:4});
    const round=n=>Math.round(n+1e-8);
    function describe(cents,servings,pesoG){
        return "Costo del lote "+money(cents/100)
            +(servings>0?" · Por porción "+money(round(cents/servings)/100):"")
            +(pesoG>0?" · Por gramo "+moneyGram((cents/100)/pesoG)+" / g ("+pesoG.toLocaleString("es-AR",{maximumFractionDigits:2})+" g)":"");
    }
    function weightEstimate(){
        let grams=0,units=0,subs=0;
        for(const row of list.children){
            const item=ingredients.find(i=>i.id===row.querySelector("select").value);
            const qty=Number(row.querySelector("input").value);
            if(!item||!Number.isFinite(qty)||qty<=0)continue;
            if(item.unidad_base==="g"||item.unidad_base==="ml") grams+=qty;
            else units++;
        }
        for(const row of $("partes").children){
            const unitSel=Array.from(row.children||[]).find(el=>el.className==="sub-unidad");
            const qty=Number(row.querySelector("input").value);
            if(unitSel&&!unitSel.disabled&&unitSel.value==="g"&&Number.isFinite(qty)&&qty>0){
                grams+=qty;
            }else{
                subs++;
            }
        }
        return {grams:Math.round(grams*100)/100,units,subs};
    }
    function updateWeightUI(){
        const toggle=$("por_gramo"),box=$("bloque-peso"),input=$("peso_total_g"),btn=$("calcular-peso"),hint=$("peso-sugerencia");
        if(!toggle||!box||!input)return;
        const active=Boolean(toggle.checked);
        box.hidden=!active;
        input.required=active;
        if(!btn||!hint)return;
        const est=weightEstimate();
        if(est.grams>0){
            const gLabel=est.grams.toLocaleString("es-AR",{maximumFractionDigits:2});
            btn.disabled=false;
            btn.textContent="Usar suma ("+gLabel+" g)";
            if(!est.units&&!est.subs){
                hint.textContent="Suma estimada de ingredientes (g/ml): "+gLabel+" g. Podés ajustarlo si la preparación reduce al cocinarse.";
            }else{
                const extra=[est.units?est.units+" insumo(s) en unidades":"",est.subs?est.subs+" subreceta(s)":""].filter(Boolean).join(" ni ");
                hint.textContent="Suma parcial en g/ml: "+gLabel+" g (no incluye "+extra+"). Ingresá el peso final real de la preparación.";
            }
        }else{
            btn.disabled=true;
            btn.textContent="Sin ingredientes en g/ml";
            hint.textContent="Escribí el peso final total de la preparación en gramos.";
        }
    }
    let trash=[],revision=0,summaryRevision=0;
    async function summary(item){
        const rev=++summaryRevision,target=$("resumen-lote");
        target.textContent="";
        if(!item || item.archivado || !item.subrecetas)return;
        const info=[item.categoria,item.minutos!=null?item.minutos+" min":"",item.porciones_lote?item.porciones_lote+" porciones":"",item.merma?item.merma+"% de merma":""].filter(Boolean);
        const parts=item.subrecetas.map(x=>x.cantidad+(x.unidad==="g"?" g de ":" × ")+(fichas.find(y=>y.id===x.id)?.nombre||"No disponible"));
        const details=[info.join(" · "),...parts,item.procedimiento].filter(Boolean).join("\n");
        target.textContent=details;
        try{
            const {data,error}=await db.rpc("costo_lote_dc",{ficha:item.id});
            if(error)throw error;
            const pesoG=item.tecnica?.por_gramo&&Number(item.tecnica?.peso_total_g)>0?Number(item.tecnica.peso_total_g):0;
            if(rev===summaryRevision)target.textContent=describe(round(Number(data)*100),item.porciones_lote,pesoG)+"\n"+details;
        }catch{if(rev===summaryRevision)target.textContent="Costo no disponible.\n"+details;}
    }
    function show(){
        const target=$("origen"),item=fichas.find(x=>x.id===$("ficha").value);
        target.replaceChildren();
        summary(item);$("duplicar").hidden=!item||item.archivado;
        $("editar").hidden=item?.eliminada!==false || item.archivado;
        $("borrar").hidden=!canRemove(item);
        $("revisar").hidden=!item?.archivado;
        if(!item)return;
        const data=item.ficha_origen;
        if(!data){
            target.textContent="Disponible para cotizar. La cantidad se expresa según el nombre de la receta.";
            return;
        }
        const intro=document.createElement("p");
        intro.textContent=data.origen+" · "+(item.archivado?data.motivo:"Lista para cotizar")+". Datos originales de la planilla.";
        const table=document.createElement("table");
        table.className="table table-sm";
        for(const row of [["Ingrediente","Cantidad","Costo original"],...data.filas,...data.totales]){
            const tr=table.insertRow();
            for(const value of row.slice(0,3)) tr.insertCell().textContent=value||"—";
        }
        target.append(intro,table);
    }
    const normalize=value=>value.trim().normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
    const reasons=item=>item.archivado && item.ficha_origen?.motivo
        ? item.ficha_origen.motivo.split(" · ") : [];
    function filter(){
        const q=normalize($("buscar-ficha").value);
        const state=$("estado-ficha").value;
        const reason=$("motivo-ficha").value;
        const previous=$("ficha").value;
        const visible=fichas.filter(item=>{
            if($("grupo").value && item.categoria!==$("grupo").value)return false;
            if(state==="listas" && item.archivado) return false;
            if(state==="pendientes" && !item.archivado) return false;
            if(reason && !reasons(item).includes(reason)) return false;
            return normalize(item.nombre+" "+(item.categoria||"")).includes(q);
        });
        if(state==="pendientes" || reason) visible.sort((a,b)=>reasons(a).length-reasons(b).length);
        $("ficha").replaceChildren(...visible.map(x=>new Option((x.archivado?"Por revisar · ":"Lista · ")+x.nombre,x.id)));
        if(visible.some(item=>item.id===previous)) $("ficha").value=previous;
        $("ficha").disabled=!visible.length;
        $("resultados-fichas").textContent=visible.length
            ? "Mostrando "+visible.length+" de "+fichas.length
            : "Sin coincidencias. Probá otro nombre o cambiá los filtros.";
        studio?.draw(visible);
        show();
    }
    $("estado-ficha").onchange=()=>{
        const ready=$("estado-ficha").value==="listas";
        $("motivo-ficha").disabled=ready;
        if(ready) $("motivo-ficha").value="";
        filter();
    };
    $("motivo-ficha").onchange=()=>{
        if($("motivo-ficha").value) $("estado-ficha").value="pendientes";
        filter();
    };
    async function refresh(){
        const {data,error}=await db.from("recetas").select("*").order("nombre");
        if(error){$("conteo").textContent="No se pudo cargar el recetario.";return}
        fichas=data.filter(x=>!x.eliminada && (!x.archivado||x.ficha_origen));
        studio?.load(fichas,ingredients);
        trash=data.filter(x=>x.eliminada);
        $("papelera").textContent="Papelera ("+trash.length+")";
        $("papel").replaceChildren(...trash.map(x=>new Option(x.nombre,x.id)));
        $("restaurar").disabled=$("papel").disabled=!trash.length;
        const groups=[...new Set([...(studio?.categories||[]),...fichas.map(x=>x.categoria).filter(Boolean)])];
        const group=$("grupo").value;
        $("grupo").replaceChildren(new Option("Todas las categorías",""),...groups.map(x=>new Option(x,x)));
        if(groups.includes(group))$("grupo").value=group;
        $("categorias").replaceChildren(...groups.map(x=>new Option(x,x)));
        const previous=$("motivo-ficha").value;
        const options=[...new Set(fichas.flatMap(reasons))].sort((a,b)=>a.localeCompare(b,"es"));
        $("motivo-ficha").replaceChildren(new Option("Todos los motivos",""),...options.map(reason=>new Option(reason,reason)));
        if(options.includes(previous)) $("motivo-ficha").value=previous;
        const pending=fichas.filter(x=>x.archivado).length;
        const ready=fichas.length-pending;
        $("conteo").textContent=ready+(ready===1?" lista":" listas")+" para cotizar · "+pending+" por revisar";
        filter();
    }
    $("grupo").onchange=filter;
    $("restaurar").onclick=async()=>{
        const item=trash.find(x=>x.id===$("papel").value);
        if(!item||$("restaurar").disabled||!confirm("¿Restaurar «"+item.nombre+"»?"))return;
        $("restaurar").disabled=true;
        try{
            const {error}=await db.rpc("restaurar_lote_dc",{ficha:item.id});
            if(error)throw error;
            await refresh();
            status.textContent="Receta restaurada. Si no aparece, revisá los filtros.";
        }catch{status.textContent="No se pudo restaurar. Revisá la conexión y restaurá primero las subrecetas necesarias.";}
        finally{$("restaurar").disabled=!trash.length;}
    };
    $("buscar-ficha").oninput=filter;
    $("ficha").onchange=show;
    function clearReview(){
        studio?.close();$("error-editor").textContent="";
        revision++;$("partes").replaceChildren();
        $("eliminar-editor").hidden=true;editing=false;actual=null;$("costo-lote").textContent="";recipe.reset();list.replaceChildren();$("modo").textContent="Nueva receta";
        $("nota").textContent="";$("cancelar-ficha").hidden=true;
        if($("por_gramo"))$("por_gramo").checked=false;
        if($("peso_total_g")){$("peso_total_g").value="";$("peso_total_g").required=false;}
        if($("bloque-peso"))$("bloque-peso").hidden=true;
        updateWeightUI();
    }
    $("cancelar-ficha").onclick=clearReview;
    const selected=()=>fichas.find(x=>x.id===$("ficha").value);
    const canReplace=()=>!(list.children.length||$("partes").children.length||recipe.elements.nombre.value||$("por_gramo")?.checked||$("peso_total_g")?.value||fields.some(k=>$(k).value && $(k).value!=="0"))||confirm("¿Descartar los cambios sin guardar?");
    $("nueva").onclick=()=>{
        if(!canReplace())return;
        clearReview();
        studio?.openEditor();recipe.elements.nombre.focus();
    };
    $("editar").onclick=()=>openRecipe(false);
    $("duplicar").onclick=()=>openRecipe(true);
    async function openRecipe(copy){
        const item=selected();
        if(!item || item.archivado)return;
        $("duplicar").disabled=$("editar").disabled=true;
        try{
            const {data,error}=await db.from("receta_ingredientes").select("ingrediente_id,cantidad_base")
                .eq("receta_id",item.id).eq("activo",true).order("id");
            if(error)throw error;
            if(selected()!==item || !canReplace())return;
            clearReview();
            actual=copy?null:item.id;
            editing=!copy;
            $("eliminar-editor").hidden=copy||!canRemove(item);
            $("cancelar-ficha").hidden=false;
            $("modo").textContent=copy?"Duplicar receta":"Editar "+item.nombre;
            $("nota").textContent="Los cambios se aplican a futuras cotizaciones.";
            recipe.elements.nombre.value=copy?"Copia de "+item.nombre:item.nombre;
            for(const k of fields)$(k).value=item[k]??(k==="merma"?0:"");
            studio?.openEditor(item);
            for(const part of item.subrecetas||[])addPart(part);
            for(const line of data)addRow(line);
            costPreview();
            recipe.scrollIntoView();
        }catch{status.textContent="No se pudieron cargar los ingredientes de la receta.";}
        finally{$("duplicar").disabled=$("editar").disabled=false;}
    };
    async function removeRecipe(item){
        if(!canRemove(item) || $("borrar").disabled)return;
        const parent=fichas.find(x=>x.subrecetas?.some(y=>y.id===item.id));
        if(parent){status.textContent="Antes de eliminarla, quitala de «"+parent.nombre+"».";return;}
        const warning=actual===item.id?" Se descartarán los cambios sin guardar.":"";
        if(!confirm("¿Eliminar «"+item.nombre+"»? Dejará de aparecer en el recetario y en nuevas cotizaciones. Los presupuestos guardados se conservan."+warning))return;
        const buttons=[$("borrar"),$("eliminar-editor")];
        buttons.forEach(b=>b.disabled=true);
        try{
            const fields=item.eliminada===false?{archivado:true,eliminada:true}:{archivado:true};
            const {error}=await db.from("recetas").update(fields).eq("id",item.id).select("id").single();
            if(error)throw error;
            if(actual===item.id)clearReview();
            fichas=fichas.filter(x=>x.id!==item.id);
            filter();
            status.textContent="Se eliminó «"+item.nombre+"» del recetario.";
        }catch{
            status.textContent="No se pudo eliminar la receta. Revisá la conexión.";
            return;
        }finally{buttons.forEach(b=>b.disabled=false);}
        try{await refresh();}catch{status.textContent+=" Recargá la página para actualizar el listado.";}
    }
    $("borrar").onclick=()=>removeRecipe(selected());
    $("eliminar-editor").onclick=()=>removeRecipe(fichas.find(x=>x.id===actual));
    $("revisar").onclick=()=>{
        const item=fichas.find(x=>x.id===$("ficha").value);
        if(!item?.archivado)return;
        if(!ingredients.length){status.textContent="Cargá un ingrediente antes de revisar la ficha.";return;}
        if(!canReplace())return;
        clearReview();actual=item.id;$("eliminar-editor").hidden=!canRemove(item);$("cancelar-ficha").hidden=false;
        $("modo").textContent="Revisar "+item.nombre;
        $("nota").textContent="Revisá cada ingrediente, su precio y la cantidad del lote completo. Podés reemplazar una fila por una subreceta vinculada. Al guardar quedará disponible para cotizar.";
        recipe.elements.nombre.value=item.nombre+" (lote)";
        studio?.openEditor(item);
        for(const row of item.ficha_origen.filas)addRow(row);
        costPreview();recipe.scrollIntoView();
    };
    function addPart(source){
        const choices=fichas.filter(x=>!x.archivado&&x.id!==actual);
        if(!choices.length&&!source){status.textContent="Primero guardá otra receta lista para cotizar.";return;}
        if($("partes").children.length>=10){status.textContent="Se admiten hasta 10 subrecetas por preparación.";return;}
        const row=document.createElement("div"),select=document.createElement("select"),qty=document.createElement("input"),unitSel=document.createElement("select"),remove=document.createElement("button");
        select.setAttribute("aria-label","Subreceta");
        select.required=true;
        select.append(new Option("Elegir subreceta",""),...choices.map(x=>{
            const peso=Number(x.tecnica?.peso_total_g)||0;
            const label=x.tecnica?.por_gramo&&peso>0?x.nombre+" (lote "+peso.toLocaleString("es-AR",{maximumFractionDigits:2})+" g)":x.nombre;
            return new Option(label,x.id);
        }));
        select.value=source?.id||"";
        Object.assign(qty,{type:"number",required:true,min:"0.000001",max:"10000",step:"0.000001",value:source?.cantidad??1});
        qty.setAttribute("aria-label","Cantidad de subreceta");
        unitSel.className="sub-unidad";
        unitSel.setAttribute("aria-label","Unidad de subreceta");
        unitSel.append(new Option("lote","lote"),new Option("g","g"));
        unitSel.value=source?.unidad==="g"?"g":"lote";
        function syncUnit(userPicked){
            const rec=fichas.find(x=>x.id===select.value);
            const peso=Number(rec?.tecnica?.peso_total_g)||0;
            const allowsGrams=peso>0;
            if(allowsGrams){
                unitSel.hidden=false;unitSel.disabled=false;
                if(userPicked)unitSel.value=rec.tecnica?.por_gramo?"g":"lote";
                const inG=unitSel.value==="g";
                qty.max=inG?"1000000":"10000";
                qty.placeholder=inG?"Gramos (g)":"Lotes";
                if(userPicked&&inG&&Number(qty.value)===1)qty.value=Math.min(100,peso);
            }else{
                unitSel.value="lote";unitSel.hidden=true;unitSel.disabled=true;
                qty.max="10000";qty.placeholder="Lotes";
            }
        }
        syncUnit(false);
        select.onchange=()=>{syncUnit(true);costPreview()};
        unitSel.onchange=()=>{syncUnit(false);costPreview()};
        remove.type="button";remove.textContent="Quitar";remove.onclick=()=>{row.remove();costPreview()};
        row.append(select,qty,unitSel,remove);$("partes").append(row);
    }
    $("agregar-parte").onclick=()=>{addPart();costPreview()};
    const readRows=container=>Array.from(container.children,row=>({id:row.querySelector("select").value,cantidad:row.querySelector("input").value}));
    const readParts=()=>Array.from($("partes").children,row=>{
        const obj={id:row.querySelector("select").value,cantidad:row.querySelector("input").value};
        const unitSel=Array.from(row.children||[]).find(el=>el.className==="sub-unidad");
        if(unitSel&&!unitSel.disabled&&unitSel.value==="g")obj.unidad="g";
        return obj;
    });
    function recipeData(){
        return {categoria:$("categoria").value.trim(),procedimiento:$("procedimiento").value.trim(),
            minutos:$("minutos").value===""?null:Number($("minutos").value),
            porciones_lote:Number($("porciones_lote").value)||null,merma:Number($("merma").value)||0};
    }
    async function costPreview(){
        const rev=++revision;
        updateWeightUI();

        const ids=new Set();
        let cents=0,sinPrecio=0;
        for(const row of list.children){
            const item=ingredients.find(i=>i.id===row.querySelector("select").value);
            const qty=row.querySelector("input").valueAsNumber;
            if(!item||!Number.isFinite(qty)||qty<=0||!(Number(item.precio_presentacion)>=0)||ids.has(item.id)){
                $("costo-lote").textContent="Completá cantidades y unificá los insumos repetidos.";
                return;
            }
            if(!(Number(item.precio_presentacion)>0))sinPrecio++;
            ids.add(item.id);
            cents+=Math.round(100*qty*item.precio_presentacion/item.cantidad_presentacion+1e-8);
        }
        const parts=readParts(),out=$("costo-lote");
        if(!ids.size&&!parts.length){out.textContent="Agregá ingredientes o subrecetas.";return;}
        if(parts.length){
            if(parts.some(x=>!x.id||!(Number(x.cantidad)>0))||new Set(parts.map(x=>x.id)).size!==parts.length){
                out.textContent="Completá las subrecetas y unificá las repetidas.";return;
            }
            out.textContent="Calculando…";
            try{
                const {data,error}=await db.rpc("calcular_cotizacion",{lineas:parts.map(x=>({...x,tipo:"receta",unidad:x.unidad||"lote"})),factor:1,trabajo:0,porciones:1});
                if(rev!==revision)return;
                if(error||!Number.isFinite(data?.recetas))throw Error();
                cents+=round(data.recetas*100);
            }catch{if(rev===revision)out.textContent="No se pudo calcular el costo de las subrecetas.";return;}
        }
        const meta=recipeData();
        const raw=round(cents*(1+meta.merma/100));
        const usaGramo=Boolean($("por_gramo")?.checked);
        const pesoG=usaGramo?Number($("peso_total_g")?.value):0;
        out.textContent=(sinPrecio?"⚠️ Falta precio en "+sinPrecio+" ingrediente"+(sinPrecio===1?"":"s")+" · Costo parcial: ":"")+describe(raw,meta.porciones_lote,pesoG>0?pesoG:0);
        if(usaGramo&&!(pesoG>0))out.textContent+=" · Indicá el peso total (g) para ver el costo por gramo";
        if(studio){
            const t=studio.meta(),p=studio.price(raw,t);
            out.textContent+=" · Costo total "+studio.fmt(p.total)+" · Sugerido ("+t.margen+"%) "+studio.fmt(p.suggested);
        }
    }
    for(const id of ["componentes","partes","merma","porciones_lote","hora","labor","indirectos","envase","margen","peso_total_g"])$(id).addEventListener("input",costPreview);
    $("por_gramo").onchange=()=>{
        if($("por_gramo").checked&&!$("peso_total_g").value){
            const est=weightEstimate();
            if(est.grams>0)$("peso_total_g").value=est.grams;
        }
        updateWeightUI();
        costPreview();
    };
    $("calcular-peso").onclick=()=>{
        const est=weightEstimate();
        if(est.grams>0){$("peso_total_g").value=est.grams;costPreview();}
    };
    function addRow(source) {
        if (!ingredients.length) { $("error-editor").textContent=status.textContent = "Cargá un ingrediente primero."; return; }
        const row = document.createElement("div");
        const select = document.createElement("select");
        select.setAttribute("aria-label","Ingrediente");
        select.append(...ingredients.map(i=>new Option(i.nombre+" ("+i.unidad_base+")",i.id)));
        const qty=document.createElement("input");
        Object.assign(qty,{type:"number",step:"0.000001",min:"0.000001",required:true,placeholder:"Cantidad base"});
        qty.setAttribute("aria-label","Cantidad en la unidad indicada");
        const remove=document.createElement("button");
        remove.type="button"; remove.textContent="Quitar"; remove.onclick=()=>{row.remove();costPreview();};
        if(Array.isArray(source)){
            const [name,q,c,key]=source;
            const label=document.createElement("span");label.style.flexBasis="100%";
            label.textContent=(name||"Sin nombre")+" · cantidad original "+(q||"pendiente")+" · costo "+(c||"pendiente");
            row.append(label);
            const match=ingredients.find(x=>x.clave===key);
            select.prepend(new Option("Elegir ingrediente",""));select.required=true;
            select.value=match?.id||"";
            if(/^[0-9]+(,[0-9]+)?$/.test(q)&&match)qty.value=q.replace(",",".");
        }
        if(source?.ingrediente_id){
            select.required=true;
            select.prepend(new Option("Reemplazar ingrediente no disponible",""));
            select.value=source.ingrediente_id;
            qty.value=source.cantidad_base;
        }
        row.append(select,qty,remove); list.append(row);costPreview();
    }
    document.querySelector("#agregar").onclick=addRow;
    for (const form of [ingredient,recipe,material]) form.onsubmit=async event=>{
        event.preventDefault();
        const button=event.submitter || form.querySelector('button:not([type=button])');
        if(button.disabled) return;
        button.disabled=true;
        try {
            const values=Object.fromEntries(new FormData(form));
            let result;
            if(form===ingredient){
                const kg=values.unidad==="kg", liters=values.unidad==="l";
                const fields={nombre:values.nombre.trim(),unidad_base:kg?"g":liters?"ml":values.unidad,
                    cantidad_presentacion:(Number(values.cantidad)*(kg||liters?1000:1)).toFixed(6),precio_presentacion:values.precio};
                result=values.existente ? await db.from("ingredientes").update(fields).eq("id",values.existente).select("id").single()
                    : await db.from("ingredientes").insert({...fields,clave:crypto.randomUUID()});
            } else if(form===recipe){
                const lines=readRows(list),parts=readParts(),meta=recipeData();
                if(!lines.length&&!parts.length)throw Error("Agregá al menos un ingrediente o una subreceta.");
                for(const group of [lines,parts])if(new Set(group.map(x=>x.id)).size!==group.length)throw Error("Unificá los componentes repetidos.");
                if($("por_gramo")?.checked){
                    const peso=Number($("peso_total_g")?.value);
                    if(!Number.isFinite(peso)||peso<=0||peso>1000000)throw Error("Indicá el peso total de la preparación en gramos (mayor a 0).");
                }
                const faltanPrecios=lines.filter(l=>{const ing=ingredients.find(i=>i.id===l.id);return ing&&ing.precio_presentacion!=null&&!(Number(ing.precio_presentacion)>0);}).length;
                if(faltanPrecios&&!confirm("Estás cargando recetas sin agregarles precio ("+faltanPrecios+" ingrediente"+(faltanPrecios===1?"":"s")+" sin precio). ¿Querés confirmar?"))return;
                if(actual && !editing && !confirm("¿Confirmás los ingredientes y el costo por lote para habilitar esta receta?"))return;
                if(studio||parts.length||fields.some(k=>meta[k]!==null&&meta[k]!==""&&meta[k]!==0)||fichas.some(x=>Array.isArray(x.subrecetas))){
                    if(studio)meta.tecnica=studio.meta();
                    result=await db.rpc(studio?"guardar_ficha_studio":"guardar_lote_dc",{ficha:actual,titulo:values.nombre.trim(),componentes:lines,partes:parts,datos:meta});
                    if(result.error?.message?.includes("circular"))throw Error("Revisá los vínculos. Una receta no puede incluirse a sí misma ni superar cinco niveles.");
                    if(result.error?.code==="PGRST202")throw Error("Falta instalar Fichas-Studio.sql en Supabase.");
                }else result=actual ? await db.rpc(editing?"editar_receta":"activar_ficha",{ficha:actual,titulo:values.nombre.trim(),componentes:lines}) : await db.rpc("crear_receta",{nombre_receta:values.nombre.trim(),ingredientes:lines});
            } else {
                result=await db.from("materiales").insert({nombre:values.nombre.trim(),unidad:values.unidad.trim(),precio_unitario:values.precio});
            }
            if(result.error) throw Error("No se pudo guardar. Revisá los datos y la conexión.");
            form.reset(); if(form===recipe){clearReview();await refresh();}
            if(form===ingredient){
                await load();
                for(const select of list.querySelectorAll("select")){
                    const previous=select.value;
                    select.replaceChildren(new Option("Elegir ingrediente",""),...ingredients.map(i=>new Option(i.nombre+" ("+i.unidad_base+")",i.id)));
                    select.required=true;
                    select.value=previous;
                }
                costPreview();summary(selected());studio?.load(fichas,ingredients);
            }
            status.textContent="Guardado.";
        } catch(error){status.textContent=error.message;if(form===recipe)$("error-editor").textContent=error.message;} finally {button.disabled=false;}
    };
    try {await load();await refresh();} catch {status.textContent="No se pudieron cargar los ingredientes.";}
    if(typeof location!=="undefined"&&new URLSearchParams(location.search).get("ia")==="receta"){
        try{studio?.openEditor();await (await import("./borrador.js")).aplicar(db,"receta")}catch{status.textContent="No se pudo recuperar el borrador."}
    }
});
