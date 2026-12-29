document.addEventListener("dulce:sesion", async ({detail: db}) => {
    const $ = selector => document.querySelector(selector);
    const money = value => new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS"}).format(value);
    const moneyGram = value => new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:2,maximumFractionDigits:4}).format(value);
    const pesoReceta = item => item?.tecnica?.por_gramo && Number(item?.tecnica?.peso_total_g) > 0 ? Number(item.tecnica.peso_total_g) : 0;
    const status = $("#estado") || $("#listado");
    function check(result) { if(result.error) throw Error(result.error.message); return result.data; }
    async function catalog(table) {
        return check(await db.from(table).select("*").eq("archivado",false).order("nombre"));
    }
    function element(tag,text) {
        const node=document.createElement(tag);
        node.textContent=text;
        return node;
    }

    async function builder(){
        const form=$("#constructor");
        const editId=new URLSearchParams(location.search).get("editar");
        const templateId=new URLSearchParams(location.search).get("plantilla");
        const templateRow=templateId ? check(await db.from("plantillas").select("nombre,composicion").eq("id",templateId).single()) : null;
        const template=templateRow?.composicion || null;
        const draft=editId ? check(await db.from("presupuestos").select("cliente_id,revision,propuesta").eq("id",editId).single()) : null;
        if(draft && draft.propuesta.estado!=="Borrador") throw Error("Solo se pueden editar borradores.");
        const [clients,recipes,materials]=await Promise.all(["clientes","recetas","materiales"].map(catalog));
        let plantillasList=[];
        try {
            const resTpl=await db.from("plantillas").select("id,nombre,composicion").order("nombre");
            if(resTpl && !resTpl.error && Array.isArray(resTpl.data)) plantillasList=resTpl.data;
        } catch {}
        const customer=$("#cliente");
        customer.append(new Option("Elegí un cliente",""),...clients.map(c=>new Option(c.nombre,c.id)));
        customer.onchange=()=>{ $("#telefono").value=clients.find(c=>c.id===customer.value)?.telefono || ""; };
        let multiItems=Array.isArray(draft?.propuesta?.items_multiples) && draft.propuesta.items_multiples.length>=2
            ? draft.propuesta.items_multiples.map(it=>({
                pedido:String(it.pedido||"").trim(),
                porciones:Math.max(0,Math.round(Number(it.porciones)||0)),
                tamano:String(it.tamano||"").trim(),
                decoracion:String(it.decoracion||"").trim(),
                total:Number.isFinite(Number(it.total))?Number(it.total):null
            })).filter(it=>it.pedido)
            : [];
        const hadInitialMulti=multiItems.length>=2;
        if(draft){
            const p=draft.propuesta;
            if(!clients.some(c=>c.id===draft.cliente_id)) customer.add(new Option(p.cliente,draft.cliente_id));
            customer.value=draft.cliente_id;
            for(const [field,value] of Object.entries({telefono:p.telefono,pedido:p.pedido,fecha:p.entrega,porciones:p.porciones,tamano:p.tamano,decoracion:p.decoracion,multiplicador:p.factor,"mano-obra":p.trabajo})) $("#"+field).value=value??"";
            if(p.precio_manual&&p.total!=null&&$("#precio-manual")) $("#precio-manual").value=p.total;
        }
        if(template){
            if(templateRow?.nombre && !$("#pedido").value) $("#pedido").value=templateRow.nombre;
            for(const [field,value] of Object.entries({porciones:template.porciones,tamano:template.tamano,decoracion:template.decoracion,multiplicador:template.factor,"mano-obra":template.trabajo})) $("#"+field).value=value??"";
        }
        const operation=crypto.randomUUID();
        let revision=0, timer, saving=false, dirty=false;
        function warnOnExit(event){
            if(!dirty || document.documentElement.hidden) return;
            event.preventDefault();
            event.returnValue=true;
        }
        window.addEventListener("beforeunload",warnOnExit);
        function changed(){
            dirty=true;
            schedule();
        }
        const lines=()=>Array.from(form.querySelectorAll("tbody tr"),row=>({
            id:row.dataset.id,tipo:row.dataset.tipo,cantidad:row.querySelector("input").value
        }));
        const params=()=>({lineas:lines(),factor:$("#multiplicador").value,trabajo:$("#mano-obra").value,porciones:Number($("#porciones").value)});
        const outputs=[...form.querySelectorAll(".linea-total strong,.renglon strong,.valor b,.precio-final > small")];
        let lastCalc=null;
        function readManualPrice(){
            const input=$("#precio-manual");
            const raw=String(input?.value??"").trim().replace(",",".");
            if(!raw) return null;
            if(!/^\d+(?:\.\d{1,2})?$/.test(raw)) return NaN;
            const n=Number(raw);
            return Number.isFinite(n)&&n>=0?n:NaN;
        }
        function paintFinalPrice(){
            const manual=readManualPrice();
            const resetBtn=$("#usar-sugerido"), note=$("#aviso-precio-manual");
            if(resetBtn) resetBtn.hidden=manual===null;
            if(Number.isNaN(manual)){
                if(note) note.textContent="Ingresá un precio válido (hasta dos decimales).";
                return;
            }
            const servings=Math.max(1,Number($("#porciones").value)||1);
            if(manual!==null){
                if(outputs[5]) outputs[5].textContent=money(manual);
                if(outputs[6]) outputs[6].textContent=money(manual/servings)+" por porción";
                if(note) note.textContent="Precio final editado manualmente"+(lastCalc?" (sugerido: "+money(lastCalc.total)+").":".");
            }else{
                if(lastCalc&&outputs[5]) outputs[5].textContent=money(lastCalc.total);
                if(lastCalc&&outputs[6]) outputs[6].textContent=money(lastCalc.por_porcion)+" por porción";
                if(note) note.textContent="Dejalo vacío para usar el cálculo automático.";
            }
        }
        if($("#usar-sugerido")) $("#usar-sugerido").onclick=()=>{
            if($("#precio-manual")) $("#precio-manual").value="";
            dirty=true;
            paintFinalPrice();
        };
        function schedule(keepError=false){
            const current=++revision;
            $("#titulo-recetas small").textContent="("+form.querySelectorAll('tr[data-tipo="receta"]').length+")";
            $("#titulo-materiales small").textContent="("+form.querySelectorAll('tr[data-tipo="material"]').length+")";
            clearTimeout(timer);
            lastCalc=null;
            for(const output of outputs) output.textContent="—";
            for(const cell of form.querySelectorAll("td.importe")) cell.textContent="—";
            paintFinalPrice();
            timer=setTimeout(async ()=>{
                try {
                    const p=params();
                    if(!p.factor || !p.trabajo || !p.porciones || p.lineas.some(l=>!l.cantidad)) return;
                    const data=check(await db.rpc(editId?"calcular_revision":"calcular_cotizacion",editId?{...p,origen:editId}:p));
                    if(current!==revision) return;
                    lastCalc=data;
                    const totals=[data.recetas,data.materiales,data.recetas,data.recetas_con_factor,data.materiales,data.total,data.por_porcion];
                    outputs.forEach((out,i)=>{out.textContent=money(totals[i])+(i===6?" por porción":"");});
                    form.querySelectorAll("tbody tr").forEach((row,i)=>{
                        const line=data.lineas[i];
                        if(!line) return;
                        row.cells[2].textContent=line.unidad==="g" ? moneyGram(line.unitario)+" / g" : money(line.unitario);
                        row.cells[3].textContent=money(line.subtotal);
                    });
                    paintFinalPrice();
                    if(!keepError) status.textContent="";
                } catch(error){if(current===revision && !keepError) status.textContent="Revisá los componentes y valores: "+error.message;}
            },180);
        }
        const addOrMergeLine={};
        for(const [index,[type,items]] of [["receta",recipes],["material",materials]].entries()){
            const select=$("#sel-"+type);
            const add=select.nextElementSibling;
            const filter=$("#buscar-"+type);
            const normalize=value=>value.trim().normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
            function updateOptions(){
                const query=normalize(filter.value);
                const matches=items.filter(item=>normalize(item.nombre).includes(query));
                const previous=select.value;
                select.replaceChildren(...matches.map(item=>{
                    const peso=type==="receta"?pesoReceta(item):0;
                    const label=peso>0?item.nombre+" (por g · lote "+peso.toLocaleString("es-AR",{maximumFractionDigits:2})+" g)":item.nombre;
                    return new Option(label,item.id);
                }));
                if(matches.some(item=>item.id===previous)) select.value=previous;
                if(!matches.length) select.append(new Option(items.length?"Sin resultados":"Catálogo vacío",""));
                select.disabled=add.disabled=!matches.length;
            }
            filter.oninput=updateOptions;
            filter.onkeydown=event=>{
                if(event.key==="Enter"){
                    event.preventDefault();
                    if(!select.disabled) select.focus();
                }
            };
            updateOptions();
            function addLine(id,nombre,cantidad,info={}){
                const body=form.querySelectorAll("tbody")[index];
                const row=body.insertRow(); row.dataset.id=id; row.dataset.tipo=type;
                const perGram=type==="receta" && Boolean(info.perGram);
                const peso=perGram?Number(info.peso)||0:0;
                const nameCell=row.insertCell();
                nameCell.textContent=nombre;
                if(perGram){
                    const tag=element("small","Por gramo"+(peso>0?" · lote "+peso.toLocaleString("es-AR",{maximumFractionDigits:2})+" g":""));
                    tag.className="unidad-receta";
                    nameCell.append(tag);
                }
                const qty=document.createElement("input");
                Object.assign(qty,{type:"number",min:"0.000001",step:"0.000001",required:true,value:cantidad});
                qty.setAttribute("aria-label","Cantidad"+(perGram?" en gramos":"")+" de "+nombre);
                const qtyCell=row.insertCell();
                if(perGram){
                    const wrap=document.createElement("div");
                    wrap.className="campo-cantidad";
                    const unit=element("span","g");
                    unit.className="unidad-tag";
                    wrap.append(qty,unit);
                    qtyCell.append(wrap);
                }else{
                    qtyCell.append(qty);
                }
                row.insertCell().className="importe"; row.insertCell().className="importe";
                const remove=element("button","Quitar"); remove.type="button";
                remove.onclick=()=>{row.remove();changed();}; row.insertCell().append(remove); schedule();
            }
            addOrMergeLine[type]=(id,nombre,cantidad,info={})=>{
                const existing=Array.from(form.querySelectorAll("tbody tr")).find(r=>r.dataset?.id===id && r.dataset?.tipo===type);
                if(existing){
                    const inp=existing.querySelector("input");
                    if(inp){
                        const suma=Math.round((Number(inp.value||0)+Number(cantidad||0))*1e6)/1e6;
                        inp.value=String(suma);
                        schedule();
                        return;
                    }
                }
                addLine(id,nombre,cantidad,info);
            };
            add.onclick=()=>{
                dirty=true;
                const selected=items.find(item=>item.id===select.value);
                const peso=type==="receta"?pesoReceta(selected):0;
                const nombre=selected?.nombre || select.selectedOptions?.[0]?.textContent || "";
                const defaultQty=peso>0?Math.min(100,peso):1;
                addLine(select.value,nombre,defaultQty,{perGram:peso>0,peso});
            };
            for(const l of draft?.propuesta.lineas||template?.lineas||[]) if(l.tipo===type){
                const item=items.find(x=>x.id===l.id);
                const perGram=draft ? l.unidad==="g" : (type==="receta" && pesoReceta(item)>0);
                const peso=Number(l.peso_lote_g)||pesoReceta(item);
                addLine(l.id,l.nombre,l.cantidad,{perGram,peso});
            }
        }
        const tplSelect=$("#sel-plantilla"), tplAddBtn=$("#btn-sumar-plantilla"), multiPanel=$("#panel-productos-multi"), multiList=$("#lista-productos-multi"), multiClear=$("#btn-limpiar-multi");
        function renderMultiPanel(){
            if(!multiPanel || !multiList || typeof multiList.replaceChildren!=="function") return;
            multiList.replaceChildren();
            multiPanel.hidden=multiItems.length<2;
            if(multiItems.length<2) return;
            multiItems.forEach((it,idx)=>{
                const li=document.createElement("li");
                const txt=document.createElement("span");
                const strong=element("strong",it.pedido);
                const det=[it.porciones?it.porciones+" porc.":"",it.tamano||"",it.total!=null?money(it.total):""].filter(Boolean).join(" · ");
                txt.append(strong);
                if(det) txt.append(element("small",det));
                const rm=element("button","Quitar del desglose"); rm.type="button";
                rm.onclick=()=>{ multiItems.splice(idx,1); dirty=true; renderMultiPanel(); };
                li.append(txt,rm);
                multiList.append(li);
            });
        }
        if(tplSelect && tplAddBtn && typeof tplSelect.replaceChildren==="function"){
            const validTpls=plantillasList.filter(t=>t && t.id && t.nombre && t.composicion);
            if(validTpls.length){
                tplSelect.replaceChildren(new Option("Elegí una plantilla para sumar…",""),...validTpls.map(t=>new Option(t.nombre,t.id)));
                tplSelect.disabled=false;
                tplAddBtn.disabled=false;
            }else{
                tplSelect.replaceChildren(new Option("Sin plantillas guardadas",""));
                tplSelect.disabled=true;
                tplAddBtn.disabled=true;
            }
            tplAddBtn.onclick=()=>{
                const tpl=validTpls.find(t=>t.id===tplSelect.value);
                if(!tpl) return;
                const c=tpl.composicion||{};
                const existingLines=lines();
                const currentTitle=String($("#pedido").value||"").trim();
                const hadContent=existingLines.length>0 || Boolean(currentTitle);
                if(!hadContent){
                    $("#pedido").value=tpl.nombre;
                    if(c.porciones) $("#porciones").value=c.porciones;
                    if(c.tamano) $("#tamano").value=c.tamano;
                    if(c.decoracion) $("#decoracion").value=c.decoracion;
                    if(c.factor) $("#multiplicador").value=c.factor;
                    if(c.trabajo!=null) $("#mano-obra").value=c.trabajo;
                    multiItems=[{pedido:tpl.nombre,porciones:Number(c.porciones)||0,tamano:c.tamano||"",decoracion:c.decoracion||"",total:null}];
                }else{
                    if(!multiItems.length){
                        multiItems.push({
                            pedido:currentTitle||"Producto 1",
                            porciones:Math.max(0,Math.round(Number($("#porciones").value)||0)),
                            tamano:String($("#tamano").value||"").trim(),
                            decoracion:String($("#decoracion").value||"").trim(),
                            total:null
                        });
                    }
                    multiItems.push({
                        pedido:tpl.nombre,
                        porciones:Math.max(0,Math.round(Number(c.porciones)||0)),
                        tamano:String(c.tamano||"").trim(),
                        decoracion:String(c.decoracion||"").trim(),
                        total:null
                    });
                    const nombres=multiItems.map(x=>x.pedido);
                    $("#pedido").value=(nombres.length<=3?nombres.join(" + "):nombres.slice(0,2).join(" + ")+" + "+(nombres.length-2)+" más").slice(0,200);
                    const prevPorc=Math.max(0,Number($("#porciones").value)||0);
                    const addPorc=Math.max(0,Number(c.porciones)||0);
                    if(addPorc>0) $("#porciones").value=String(prevPorc+addPorc);
                    const prevMO=Number($("#mano-obra").value)||0;
                    const addMO=Number(c.trabajo)||0;
                    if(addMO>0) $("#mano-obra").value=String(Math.round((prevMO+addMO)*100)/100);
                    if(c.tamano){
                        const curTam=String($("#tamano").value||"").trim();
                        $("#tamano").value=curTam?curTam+" + "+c.tamano:c.tamano;
                    }
                    if(c.decoracion){
                        const curDec=String($("#decoracion").value||"").trim();
                        $("#decoracion").value=curDec?curDec+" · "+c.decoracion:c.decoracion;
                    }
                }
                for(const l of c.lineas||[]){
                    if(l.tipo!=="receta" && l.tipo!=="material") continue;
                    const cat=l.tipo==="receta"?recipes:materials;
                    const item=cat.find(x=>x.id===l.id);
                    const peso=l.tipo==="receta"?(Number(l.peso_lote_g)||pesoReceta(item)):0;
                    const perGram=l.tipo==="receta" && (l.unidad==="g" || peso>0);
                    addOrMergeLine[l.tipo](l.id,l.nombre||item?.nombre||"Componente",l.cantidad,{perGram,peso});
                }
                tplSelect.value="";
                dirty=true;
                renderMultiPanel();
                schedule();
            };
        }
        if(multiClear) multiClear.onclick=()=>{ multiItems=[]; dirty=true; renderMultiPanel(); };
        renderMultiPanel();
        form.oninput=({target})=>{
            if(target.type==="search" || target.id?.startsWith("sel-")) return;
            dirty=true;
            if(target.id==="precio-manual"){ paintFinalPrice(); return; }
            if(target.type==="number") schedule();
        };
        form.onsubmit=async event=>{
            event.preventDefault();
            if(saving) return;
            const manualPrice=readManualPrice();
            if(Number.isNaN(manualPrice)){
                status.textContent="Revisá el precio final personalizado (usá hasta dos decimales).";
                return;
            }
            saving=true;
            dirty=true;
            clearTimeout(timer);
            revision++;
            const enabled=Array.from(form.elements).filter(control=>!control.disabled);
            for(const control of enabled) control.disabled=true;
            status.textContent="Guardando presupuesto…";
            try {
                const mode=editId?{origen:editId,version:draft.revision}:{operacion_id:operation};
                const id=check(await db.rpc(editId?"editar_cotizacion":"guardar_cotizacion",{...params(),...mode,cliente:customer.value,
                    pedido:$("#pedido").value,entrega:$("#fecha").value,decoracion:$("#decoracion").value,tamano:$("#tamano").value}));
                if(!id) throw Error("Falta la confirmación del servidor.");
                if(manualPrice!==null){
                    check(await db.rpc("ajustar_precio_presupuesto_dc",{origen:id,nuevo_total:manualPrice}));
                }
                if(multiItems.length>=2 || hadInitialMulti){
                    check(await db.rpc("guardar_items_multiples_dc",{origen:id,items:multiItems.length>=2?multiItems:[]}));
                }
                dirty=false;
                location.assign("vista-previa.html?id="+encodeURIComponent(id));
            } catch(error){
                dirty=true;
                saving=false;
                for(const control of enabled) control.disabled=false;
                status.textContent="No se pudo guardar: "+error.message;
                schedule(true);
            }
        };
        form.querySelector("[type=submit]").disabled=false;
        if(!editId&&!templateId&&new URLSearchParams(location.search).get("ia")==="whatsapp"){
            try{await (await import("./borrador.js")).aplicar(db,"whatsapp")}catch{status.textContent="No se pudo recuperar el borrador."}
        }
        schedule();
    }

    async function listing(){
        const rows=[];
        for(let offset=0;;offset+=250){
            const batch=check(await db.from("cotizaciones_vigentes").select("id,cliente_id,creado_en,propuesta").order("creado_en",{ascending:false}).order("id").range(offset,offset+249));
            rows.push(...batch);
            if(batch.length<250) break;
        }
        let page=0;
        const pageSize=12;
        const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
        const dmy=d=>d?String(d).slice(0,10).split("-").reverse().join("/"):"Sin fecha";
        const estadoClase=e=>"badge-estado estado-"+norm(e||"borrador").replace(/[^a-z]+/g,"-");
        const canUnify=row=>["Borrador","Pendiente","Aprobado"].includes(row?.propuesta?.estado) && !row?.propuesta?.eliminado;
        const clientKey=row=>row?.cliente_id ? "id:"+row.cliente_id : "nombre:"+String(row?.propuesta?.cliente||"").trim().toLowerCase();
        const selectedIds=new Set();
        let uniOp=crypto.randomUUID(), uniBusy=false;
        const selectedRows=()=>rows.filter(r=>selectedIds.has(r.id));
        const selectedClientKey=()=>{ const first=selectedRows()[0]; return first?clientKey(first):null; };

        const bar=$("#barra-unificar"), barSummary=$("#unificar-resumen"), barHelp=$("#unificar-ayuda"), btnOpenUni=$("#btn-abrir-unificar"), btnClearUni=$("#btn-limpiar-unificar");
        const modalUni=$("#modal-unificar");
        function updateUnifyBar(){
            if(!bar) return;
            const sel=selectedRows();
            bar.hidden=!sel.length;
            if(!sel.length) return;
            const total=sel.reduce((s,r)=>s+Math.round(Number(r.propuesta?.total||0)*100),0)/100;
            const cli=sel[0].propuesta?.cliente||"Cliente";
            if(barSummary) barSummary.textContent=sel.length+" presupuesto"+(sel.length===1?"":"s")+" de "+cli+" · Total "+money(total);
            if(barHelp) barHelp.textContent=sel.length<2
                ? "Elegí al menos 1 presupuesto más de "+cli+" para unificarlos en un solo pedido."
                : "Listo para combinar en 1 pedido único con control unificado de cobros.";
            if(btnOpenUni) btnOpenUni.disabled=sel.length<2;
        }
        if(btnClearUni) btnClearUni.onclick=()=>{ selectedIds.clear(); updateUnifyBar(); render(); };
        if(btnOpenUni && modalUni && typeof modalUni.showModal==="function"){
            const formUni=$("#form-unificar"), listUni=$("#uni-lista"), errUni=$("#uni-error"), stageBox=$("#uni-etapa-box");
            const syncMode=()=>{
                const mode=formUni?.querySelector('input[name="uni-modo"]:checked')?.value||"aprobar";
                if(stageBox) stageBox.hidden=mode!=="aprobar";
            };
            for(const r of formUni?.querySelectorAll('input[name="uni-modo"]')||[]) r.onchange=syncMode;
            if($("#uni-cancelar")) $("#uni-cancelar").onclick=()=>modalUni.close();
            btnOpenUni.onclick=()=>{
                const sel=selectedRows();
                if(sel.length<2) return;
                uniOp=crypto.randomUUID();
                const items=[];
                let totalCents=0, fechaMin="", hayAprobado=false;
                for(const r of sel){
                    const p=r.propuesta||{};
                    if(p.estado==="Aprobado") hayAprobado=true;
                    totalCents+=Math.round(Number(p.total||0)*100);
                    if(p.entrega && (!fechaMin || p.entrega<fechaMin)) fechaMin=p.entrega;
                    if(Array.isArray(p.items_multiples) && p.items_multiples.length>=2){
                        for(const it of p.items_multiples) items.push(it);
                    }else{
                        items.push({pedido:p.pedido||"Producto",estado:p.estado,entrega:p.entrega,total:Number(p.total)||0});
                    }
                }
                const nombres=items.map(it=>String(it.pedido||"").trim()).filter(Boolean);
                const tituloSug=(nombres.length<=3?nombres.join(" + "):nombres.slice(0,2).join(" + ")+" + "+(nombres.length-2)+" más").slice(0,180);
                if($("#uni-cliente")) $("#uni-cliente").textContent="Cliente: "+(sel[0].propuesta?.cliente||"")+" · "+sel.length+" presupuestos seleccionados ("+items.length+" productos)";
                if(listUni){
                    listUni.replaceChildren();
                    for(const r of sel){
                        const p=r.propuesta||{};
                        const li=document.createElement("li");
                        const left=document.createElement("span");
                        left.append(element("strong",p.pedido||"Sin título"),element("small",[p.estado,dmy(p.entrega)].join(" · ")));
                        li.append(left,element("strong",money(Number(p.total)||0)));
                        listUni.append(li);
                    }
                }
                if($("#uni-pedido")) $("#uni-pedido").value=tituloSug;
                if($("#uni-fecha")){
                    $("#uni-fecha").value=fechaMin||"";
                    $("#uni-fecha").dispatchEvent(new Event("change",{bubbles:true}));
                }
                const totalSug=totalCents/100;
                if($("#uni-precio")) $("#uni-precio").value=totalSug.toFixed(2);
                if($("#uni-precio-nota")) $("#uni-precio-nota").textContent="Suma original: "+money(totalSug)+" (podés redondear o aplicar precio combo).";
                const radioAprobar=formUni?.querySelector('input[name="uni-modo"][value="aprobar"]');
                const radioBorrador=formUni?.querySelector('input[name="uni-modo"][value="borrador"]');
                if(radioAprobar && radioBorrador){
                    radioAprobar.checked=hayAprobado || true;
                    radioBorrador.checked=!radioAprobar.checked;
                }
                if(errUni) errUni.textContent="";
                syncMode();
                modalUni.showModal();
            };
            if(formUni) formUni.onsubmit=async e=>{
                e.preventDefault();
                if(uniBusy) return;
                const sel=selectedRows();
                if(sel.length<2){ if(errUni) errUni.textContent="Elegí al menos 2 presupuestos."; return; }
                const precioVal=Number(String($("#uni-precio").value).replace(",","."));
                if(!Number.isFinite(precioVal)||precioVal<0||Math.round(precioVal*100)/100!==precioVal){
                    if(errUni) errUni.textContent="Ingresá un precio final válido (hasta dos decimales).";
                    return;
                }
                const aprobar=(formUni.querySelector('input[name="uni-modo"]:checked')?.value||"aprobar")==="aprobar";
                uniBusy=true;
                if($("#uni-confirmar")) $("#uni-confirmar").disabled=true;
                if(errUni) errUni.textContent="Unificando presupuestos…";
                try{
                    const res=check(await db.rpc("unificar_presupuestos_dc",{
                        operacion_id:uniOp,
                        origenes:sel.map(r=>r.id),
                        pedido:$("#uni-pedido").value.trim(),
                        entrega:$("#uni-fecha").value,
                        precio_final:precioVal,
                        aprobar,
                        etapa_inicial:aprobar?($("#uni-etapa")?.value||"Confirmado"):null,
                        duracion_minutos:null
                    }));
                    modalUni.close();
                    location.assign("vista-previa.html?id="+encodeURIComponent(res.id));
                }catch(error){
                    uniBusy=false;
                    if($("#uni-confirmar")) $("#uni-confirmar").disabled=false;
                    if(errUni) errUni.textContent=error.message;
                }
            };
        }

        function render(){
          const search=norm($("#busqueda").value.trim()), state=$("#filtro").value;
          const activeRows=rows.filter(({propuesta:p})=>p.estado!=="Unificado");
          const results=rows.filter(({id,propuesta:p})=>{
            if(state==="Todos" && p.estado==="Unificado") return false;
            if(state!=="Todos" && p.estado!==state) return false;
            return norm([id,p.cliente,p.pedido,p.tamano,p.decoracion].join(" ")).includes(search);
          });
          if($("#orden").value==="antiguo") results.reverse();
          if($("#orden").value==="cliente") results.sort((a,b)=>a.propuesta.cliente.localeCompare(b.propuesta.cliente,"es"));
          if($("#orden").value==="precio") results.sort((a,b)=>b.propuesta.total-a.propuesta.total);
          const totalPages=Math.max(1,Math.ceil(results.length/pageSize));
          if(page>=totalPages) page=totalPages-1;
          $("#cantidad").textContent=state==="Unificado"
            ? results.length+" presupuesto"+(results.length===1?"":"s")+" unificado"+(results.length===1?"":"s")
            : results.length+" de "+activeRows.length+" presupuestos";
          if($("#pagina-info")) $("#pagina-info").textContent=results.length ? "Página "+(page+1)+" de "+totalPages : "";
          $("#anterior").disabled=page===0;
          $("#siguiente").disabled=(page+1)*pageSize>=results.length;
          status.replaceChildren();
          if(!results.length){
            const empty=element("div",""); empty.className="vacio-pres";
            empty.append(element("h2",state==="Unificado"?"Todavía no hay presupuestos unificados":"No hay presupuestos con ese filtro"),element("p",state==="Unificado"?"Cuando unifiques 2 o más presupuestos del mismo cliente, los originales aparecerán acá como respaldo.":"Probá cambiar la búsqueda o creá un nuevo presupuesto desde cero o desde una plantilla."));
            if(state!=="Unificado"){
              const cta=element("a","+ Nuevo presupuesto"); cta.href="nuevo-presupuesto.html"; cta.className="btn-nuevo";
              empty.append(cta);
            }
            status.append(empty);
            return;
          }
          const wrap=element("div",""); wrap.className="tabla-wrap";
          const table=element("table",""); table.className="tabla-pres";
          const thead=document.createElement("thead");
          const hrow=thead.insertRow();
          const showChecks=state!=="Unificado";
          const cols=showChecks
            ? [["","col-sel"],["Pedido / Cliente",""],["Entrega / Detalles",""],["Estado",""],["Total comercial","der"],["Acciones","der"]]
            : [["Pedido / Cliente",""],["Entrega / Detalles",""],["Estado",""],["Total comercial","der"],["Acciones","der"]];
          for(const [label,cls] of cols){
            const th=element("th",label); th.scope="col"; if(cls) th.className=cls;
            hrow.append(th);
          }
          const tbody=document.createElement("tbody");
          const lockedKey=selectedClientKey();
          for(const row of results.slice(page*pageSize,(page+1)*pageSize)){
            const {id,propuesta:p}=row;
            const tr=tbody.insertRow();
            if(selectedIds.has(id)) tr.className="fila-seleccionada";
            if(showChecks){
              const tdSel=tr.insertCell(); tdSel.className="col-sel";
              if(canUnify(row)){
                const chk=document.createElement("input");
                chk.type="checkbox";
                chk.checked=selectedIds.has(id);
                const otherClient=Boolean(lockedKey && clientKey(row)!==lockedKey);
                chk.disabled=otherClient;
                chk.title=otherClient?"Solo podés unificar presupuestos del mismo cliente":"Seleccionar para unificar";
                chk.setAttribute?.("aria-label","Seleccionar "+(p.pedido||"presupuesto")+" de "+(p.cliente||""));
                chk.onchange=()=>{
                  if(chk.checked) selectedIds.add(id); else selectedIds.delete(id);
                  updateUnifyBar();
                  render();
                };
                tdSel.append(chk);
              }
            }
            const tdMain=tr.insertCell();
            const h2=element("h2",p.pedido||"Sin título"); h2.className="pres-pedido";
            const multiCount=Array.isArray(p.items_multiples)&&p.items_multiples.length>=2?p.items_multiples.length:0;
            if(multiCount){
              const combo=element("span","Combo · "+multiCount+" productos"); combo.className="badge-combo";
              h2.append(combo);
            }
            const cli=element("div",p.cliente||"Sin cliente"); cli.className="pres-cliente";
            const itemsCount=Array.isArray(p.lineas)?p.lineas.length:0;
            const metaText=p.estado==="Unificado"&&p.unificado_en_titulo
              ? "#"+id.slice(0,8).toUpperCase()+" · Unificado en «"+p.unificado_en_titulo+"»"
              : "#"+id.slice(0,8).toUpperCase()+(itemsCount?" · "+itemsCount+" ítem"+(itemsCount===1?"":"s"):"");
            const meta=element("div",metaText); meta.className="pres-meta";
            tdMain.append(h2,cli,meta);

            const tdDeliv=tr.insertCell();
            const ent=element("div","Entrega "+dmy(p.entrega)); ent.className="pres-entrega";
            const detText=[p.porciones?p.porciones+" porc.":"",p.tamano||"",p.decoracion||""].filter(Boolean).join(" · ");
            const det=element("div",detText||"—"); det.className="pres-detalles";
            if(detText) det.title=detText;
            tdDeliv.append(ent,det);

            const tdState=tr.insertCell();
            const badge=element("span",p.estado||"Borrador"); badge.className=estadoClase(p.estado);
            tdState.append(badge);

            const tdTotal=tr.insertCell(); tdTotal.className="der";
            const tot=element("strong",money(p.total)); tot.className="pres-total";
            const sub=element("small",(p.por_porcion?money(p.por_porcion)+" / porc.":"")+(p.precio_manual?" · manual":"")); sub.className="pres-sub";
            tdTotal.append(tot,sub);

            const tdOps=tr.insertCell(); tdOps.className="der";
            const ops=element("div",""); ops.className="pres-acciones";
            if(p.estado==="Unificado" && p.unificado_en){
              const goUni=element("a","Ver unificado →"); goUni.className="btn-abrir"; goUni.href="vista-previa.html?id="+encodeURIComponent(p.unificado_en);
              ops.append(goUni);
            }
            const open=element("a","Abrir"); open.className=p.estado==="Unificado"?"btn-editar":"btn-abrir"; open.href="vista-previa.html?id="+encodeURIComponent(id);
            ops.append(open);
            if(p.estado==="Borrador"){
              const edit=element("a","Editar"); edit.className="btn-editar"; edit.href="nuevo-presupuesto.html?editar="+encodeURIComponent(id);
              ops.append(edit);
            }
            if(p.estado!=="Unificado"){
              const dup=element("button","Duplicar"); dup.type="button"; dup.className="btn-dup"; dup.title="Duplicar como borrador";
              const dupKey=crypto.randomUUID();
              dup.onclick=async()=>{
                dup.disabled=true; dup.textContent="…";
                try{
                  const newId=check(await db.rpc("duplicar_cotizacion",{origen:id,operacion_id:dupKey}));
                  location.assign("nuevo-presupuesto.html?editar="+encodeURIComponent(newId));
                }catch{
                  dup.disabled=false; dup.textContent="Duplicar";
                }
              };
              ops.append(dup);
            }
            tdOps.append(ops);
          }
          table.append(thead,tbody);
          wrap.append(table);
          status.append(wrap);
        }
        for(const id of ["#busqueda","#filtro","#orden"]) $(id).oninput=()=>{page=0;render();};
        $("#anterior").onclick=()=>{page--;render();};
        $("#siguiente").onclick=()=>{page++;render();};
        updateUnifyBar();
        render();
    }

    async function preview(){
        const id=new URLSearchParams(location.search).get("id");
        if(!id) throw Error("Elegí un presupuesto desde el listado.");
        const {propuesta:p}=check(await db.from("cotizaciones_vigentes").select("propuesta").eq("id",id).single());
        const actions=$("#acciones");
        actions.append(element("strong",p.estado));
        const transitions=p.estado==="Borrador"?[["Pendiente","Marcar como enviado"]]:p.estado==="Pendiente"?[["Aprobado","Aprobar"],["Rechazado","Rechazar"]]:[];
        for(const [destino,label] of transitions){
            const button=element("button",label);actions.append(button);
            button.onclick=async()=>{button.disabled=true;try{check(await db.rpc("cambiar_estado",{origen:id,destino}));location.reload();}
                catch(error){status.textContent=error.message;button.disabled=false;}};
        }
        const templateForm=document.createElement("form");
        const label=element("label","Nombre de plantilla ");
        const name=document.createElement("input");name.required=true;name.maxLength=120;label.append(name);
        const saveTemplate=element("button","Guardar plantilla");templateForm.append(label,saveTemplate);actions.append(templateForm);
        let templateKey=crypto.randomUUID();
        templateForm.onsubmit=async event=>{
            event.preventDefault();saveTemplate.disabled=true;
            try{check(await db.rpc("crear_plantilla",{origen:id,nombre:name.value.trim(),operacion:templateKey}));templateKey=crypto.randomUUID();templateForm.reset();status.textContent="Plantilla guardada.";}
            catch(error){status.textContent=error.message;}finally{saveTemplate.disabled=false;}
        };
        if(["Borrador","Pendiente","Aprobado"].includes(p.estado)){
            const priceForm=document.createElement("form");
            const priceLabel=element("label","Editar precio final (ARS) ");
            const priceInput=document.createElement("input");
            priceInput.type="number";priceInput.min="0";priceInput.step=".01";priceInput.required=true;priceInput.value=p.total;
            priceLabel.append(priceInput);
            const savePrice=element("button","Actualizar precio");
            priceForm.append(priceLabel,savePrice);
            if(p.precio_manual&&p.total_sugerido!=null){
                const restore=element("button","Usar sugerido ("+money(p.total_sugerido)+")");
                restore.type="button";
                restore.onclick=async()=>{
                    restore.disabled=savePrice.disabled=true;
                    try{check(await db.rpc("ajustar_precio_presupuesto_dc",{origen:id,nuevo_total:Number(p.total_sugerido)}));location.reload();}
                    catch(error){status.textContent=error.message;restore.disabled=savePrice.disabled=false;}
                };
                priceForm.append(restore);
            }
            priceForm.onsubmit=async event=>{
                event.preventDefault();
                const val=Number(String(priceInput.value).replace(",","."));
                if(!Number.isFinite(val)||val<0||Math.round(val*100)/100!==val){
                    status.textContent="Ingresá un precio válido (hasta dos decimales).";
                    return;
                }
                savePrice.disabled=true;
                try{check(await db.rpc("ajustar_precio_presupuesto_dc",{origen:id,nuevo_total:val}));location.reload();}
                catch(error){status.textContent=error.message;savePrice.disabled=false;}
            };
            actions.append(priceForm);
        }
        if(p.estado==="Borrador"){
            const edit=element("a","Editar borrador");edit.href="nuevo-presupuesto.html?editar="+id;actions.append(edit);
        }
        if(p.estado==="Unificado" && p.unificado_en){
            const banner=element("aside",""); banner.className="aviso-unificado";
            banner.append(element("span","Este presupuesto fue unificado en «"+(p.unificado_en_titulo||"un pedido múltiple")+"»."));
            const go=element("a","Abrir pedido unificado →"); go.href="vista-previa.html?id="+encodeURIComponent(p.unificado_en);
            banner.append(go);
            if(typeof $("#propuesta").before==="function") $("#propuesta").before(banner); else actions.append(banner);
        }
        if(p.estado==="Aprobado"){
            if(p.venta_rapida && p.costo_pendiente){
                const costForm=document.createElement("form");
                const lblRec=element("label","Costo preparación (ARS) ");
                const inpRec=document.createElement("input");
                inpRec.type="number";inpRec.min="0";inpRec.step=".01";inpRec.required=true;inpRec.value=p.recetas||"0";
                lblRec.append(inpRec);
                const lblMat=element("label","Packaging / extras (ARS) ");
                const inpMat=document.createElement("input");
                inpMat.type="number";inpMat.min="0";inpMat.step=".01";inpMat.value=p.materiales||"0";
                lblMat.append(inpMat);
                const btnCost=element("button","Completar costo");
                costForm.append(lblRec,lblMat,btnCost);
                costForm.onsubmit=async event=>{
                    event.preventDefault();
                    const recVal=Number(String(inpRec.value).replace(",","."));
                    const matVal=Number(String(inpMat.value||"0").replace(",","."));
                    if(!Number.isFinite(recVal)||recVal<0||!Number.isFinite(matVal)||matVal<0){
                        status.textContent="Ingresá costos válidos.";return;
                    }
                    btnCost.disabled=true;
                    try{
                        check(await db.rpc("completar_costo_venta_rapida_dc",{origen:id,costo_recetas:recVal,costo_materiales:matVal}));
                        location.reload();
                    }catch(error){status.textContent=error.message;btnCost.disabled=false;}
                };
                actions.append(costForm);
            }
            const goPed=element("a","Ver en Pedidos"); goPed.href="pedidos.html"; goPed.className="btn btn-sm btn-outline-secondary";
            const goPag=element("a","Registrar cobro"); goPag.href="pagos.html?pedido="+encodeURIComponent(id); goPag.className="btn btn-sm btn-outline-primary";
            actions.append(goPed,goPag);
            const cancelBtn=element("button","Eliminar pedido");cancelBtn.type="button";
            cancelBtn.onclick=async()=>{
                if(!confirm("¿Eliminar este pedido? Dejará de aparecer en Pedidos, Calendario, Resumen e Inicio."))return;
                cancelBtn.disabled=true;
                try{
                    const res=await db.rpc("eliminar_pedido_dc",{origen:id,devolvio_sena:null});
                    if(res.error?.message?.includes("devolvió la seña")){
                        const dev=confirm("Este pedido tiene seña o cobros registrados.\n\nAceptar = SÍ, se devolvió la seña (anular cobro).\nCancelar = NO, se retuvo la seña (seguir contabilizándola en Pagos).");
                        check(await db.rpc("eliminar_pedido_dc",{origen:id,devolvio_sena:dev}));
                    }else if(res.error) throw Error(res.error.message);
                    location.reload();
                }catch(error){status.textContent=error.message;cancelBtn.disabled=false;}
            };
            actions.append(cancelBtn);
        }
        const copy=element("button","Duplicar");const copyKey=crypto.randomUUID();actions.append(copy);
        copy.onclick=async()=>{
            copy.disabled=true;
            try{const newId=check(await db.rpc("duplicar_cotizacion",{origen:id,operacion_id:copyKey}));location.assign("nuevo-presupuesto.html?editar="+newId);}
            catch(error){status.textContent=error.message;copy.disabled=false;}
        };
        const validity=p.vence_en?"Vigencia hasta "+new Date(p.vence_en).toLocaleString("es-AR"):"Validez: 48 horas desde el envío";
        const dmy=d=>d?String(d).split("-").reverse().join("/"):"";
        const multiItems=Array.isArray(p.items_multiples) && p.items_multiples.length>=2 ? p.items_multiples : [];
        const info=["Para "+p.cliente,"Entrega: "+dmy(p.entrega),p.porciones+" porciones",multiItems.length?null:p.tamano,multiItems.length?null:p.decoracion,validity].filter(Boolean);
        $(".titulo-torta").textContent=p.pedido; $(".precio").textContent=money(p.total);
        info.forEach(line=>$("#detalle-publico").append(element("p",line)));
        const multiLines=[];
        if(multiItems.length){
            const ul=element("ul",""); ul.className="detalle-multiples";
            for(const it of multiItems){
                const det=[it.porciones?it.porciones+" porciones":"",it.tamano||"",it.decoracion||""].filter(Boolean).join(" · ");
                const li=element("li","");
                const left=element("div","");
                left.append(element("span",it.pedido||"Producto"));
                if(det) left.append(element("small",det));
                li.append(left);
                if(Number.isFinite(Number(it.total)) && it.total!==null) li.append(element("strong",money(Number(it.total))));
                ul.append(li);
                multiLines.push("• "+(it.pedido||"Producto")+(det?" ("+det+")":"")+(Number.isFinite(Number(it.total))&&it.total!==null?" — "+money(Number(it.total)):""));
            }
            $("#detalle-publico").append(ul);
        }
        $("#propuesta").hidden=false;
        const button=$("#descargar");button.disabled=false;
        button.onclick=()=>{
            const canvas=document.createElement("canvas");canvas.width=900;
            const ctx=canvas.getContext("2d");ctx.font="28px sans-serif";
            const rows=[];
            for(const paragraph of ["Dulce Control",p.pedido,...info,...(multiLines.length?["Detalle incluido:",...multiLines]:[]),"Precio final: "+money(p.total)]){
                let line="";
                for(const char of paragraph){
                    if(ctx.measureText(line+char).width>790 || char==="\n"){rows.push(line);line="";}
                    if(char!=="\n") line+=char;
                }
                rows.push(line,"");
            }
            canvas.height=80+rows.length*36;
            ctx.fillStyle="#faf6f7";ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.fillStyle="#57253a";ctx.font="28px sans-serif";
            rows.forEach((line,i)=>ctx.fillText(line,50,60+i*36));
            canvas.toBlob(blob=>{
                if(!blob){status.textContent="No se pudo generar la imagen.";return;}
                const url=URL.createObjectURL(blob),a=document.createElement("a");
                a.download="presupuesto-"+id+".png";a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
            },"image/png");
        };
    }
    async function templates(){
        const rows=check(await db.from("plantillas").select("id,nombre,composicion").order("nombre"));
        const search=$("#buscar-plantilla"),list=$("#plantillas"),summary=$("#resumen-plantillas");
        const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
        const priceCache=new Map();
        if(summary){
            summary.textContent=rows.length+" plantilla"+(rows.length===1?"":"s")+" reutilizable"+(rows.length===1?"":"s")+" para cotizar en menos de 30 segundos.";
        }
        async function resolvePrice(t,node){
            const comp=t.composicion||{};
            const lineas=Array.isArray(comp.lineas)?comp.lineas.filter(l=>l&&l.id&&(l.tipo==="receta"||l.tipo==="material")&&Number(l.cantidad)>0).map(l=>({tipo:l.tipo,id:l.id,cantidad:Number(l.cantidad)})):[];
            if(!lineas.length){ node.textContent="Sin recetas"; return; }
            if(priceCache.has(t.id)){ node.textContent=priceCache.get(t.id); return; }
            try{
                const {data,error}=await db.rpc("calcular_cotizacion",{
                    lineas,
                    factor:Math.max(1,Number(comp.factor)||1),
                    trabajo:Math.max(0,Number(comp.trabajo)||0),
                    porciones:Math.max(1,Math.round(Number(comp.porciones)||1))
                });
                const label=!error&&data?.total!=null ? money(data.total) : "Revisar recetas";
                priceCache.set(t.id,label);
                if(node.isConnected!==false) node.textContent=label;
            }catch{
                priceCache.set(t.id,"Ver en presupuesto");
                if(node.isConnected!==false) node.textContent="Ver en presupuesto";
            }
        }
        function render(){
            list.replaceChildren();
            const q=norm(search.value.trim());
            const filtered=rows.filter(t=>{
                if(!q) return true;
                const c=t.composicion||{};
                const comps=Array.isArray(c.lineas)?c.lineas.map(l=>l.nombre||"").join(" "):"";
                return norm([t.nombre,c.tamano,c.decoracion,comps].join(" ")).includes(q);
            });
            status.textContent=rows.length ? filtered.length+" de "+rows.length+" plantillas" : "";
            if(!filtered.length){
                const empty=element("div",""); empty.className="vacio-plantillas";
                empty.append(
                    element("h2",rows.length?"No hay plantillas con esa búsqueda":"Todavía no guardaste plantillas"),
                    element("p",rows.length?"Probá con otro nombre o borrá el filtro.":"Abrí cualquier presupuesto y usá «Guardar plantilla» para reutilizarlo en segundos.")
                );
                const go=element("a",rows.length?"Ver presupuestos":"Ir a presupuestos");
                go.href="presupuestos.html"; go.className="btn-nuevo";
                empty.append(go);
                list.append(empty);
                return;
            }
            for(const t of filtered){
                const c=t.composicion||{};
                const lineas=Array.isArray(c.lineas)?c.lineas:[];
                const card=element("article",""); card.className="tpl-card";

                const top=element("div",""); top.className="tpl-top";
                const metaText=[c.porciones?c.porciones+" porciones":"",c.tamano||""].filter(Boolean).join(" · ") || "Plantilla reutilizable";
                const meta=element("span",metaText); meta.className="tpl-meta";
                const badge=element("span",lineas.length+" ítem"+(lineas.length===1?"":"s")); badge.className="tpl-badge";
                top.append(meta,badge);

                const title=element("h2",t.nombre);
                card.append(top,title);

                if(c.decoracion){
                    const desc=element("p",c.decoracion); desc.className="tpl-desc";
                    card.append(desc);
                }

                if(lineas.length){
                    const chips=element("div",""); chips.className="tpl-chips";
                    for(const l of lineas.slice(0,3)){
                        const ch=element("span",l.nombre||"Componente"); ch.className="tpl-chip";
                        chips.append(ch);
                    }
                    if(lineas.length>3){
                        const more=element("span","+"+(lineas.length-3)+" más"); more.className="tpl-chip";
                        chips.append(more);
                    }
                    card.append(chips);
                }

                const foot=element("div",""); foot.className="tpl-pie";
                const left=element("div","");
                const pLabel=element("span","Referencia actual"); pLabel.className="tpl-precio-label";
                const pVal=element("strong",priceCache.get(t.id)||"Calculando…"); pVal.className="tpl-precio";
                left.append(pLabel,pVal);

                const extraParts=[c.factor?"×"+c.factor:"",Number(c.trabajo)>0?"MO "+money(Number(c.trabajo)):""].filter(Boolean);
                const right=element("div",extraParts.join(" · ")); right.className="tpl-extra";
                foot.append(left,right);
                card.append(foot);

                const cta=element("a","Usar en presupuesto →");
                cta.className="tpl-cta";
                cta.href="nuevo-presupuesto.html?plantilla="+encodeURIComponent(t.id);
                card.append(cta);

                list.append(card);
                resolvePrice(t,pVal);
            }
        }
        search.oninput=render;render();
    }
    try {if($("#constructor")) await builder(); else if($("#listado")) await listing(); else if($("#plantillas")) await templates(); else await preview();}
    catch(error){status.textContent=error.message;}
}, {once:true});
