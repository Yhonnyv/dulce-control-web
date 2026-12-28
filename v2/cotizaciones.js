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
        const template=templateId ? check(await db.from("plantillas").select("composicion").eq("id",templateId).single()).composicion : null;
        const draft=editId ? check(await db.from("presupuestos").select("cliente_id,revision,propuesta").eq("id",editId).single()) : null;
        if(draft && draft.propuesta.estado!=="Borrador") throw Error("Solo se pueden editar borradores.");
        const [clients,recipes,materials]=await Promise.all(["clientes","recetas","materiales"].map(catalog));
        const customer=$("#cliente");
        customer.append(new Option("Elegí un cliente",""),...clients.map(c=>new Option(c.nombre,c.id)));
        customer.onchange=()=>{ $("#telefono").value=clients.find(c=>c.id===customer.value)?.telefono || ""; };
        if(draft){
            const p=draft.propuesta;
            if(!clients.some(c=>c.id===draft.cliente_id)) customer.add(new Option(p.cliente,draft.cliente_id));
            customer.value=draft.cliente_id;
            for(const [field,value] of Object.entries({telefono:p.telefono,pedido:p.pedido,fecha:p.entrega,porciones:p.porciones,tamano:p.tamano,decoracion:p.decoracion,multiplicador:p.factor,"mano-obra":p.trabajo})) $("#"+field).value=value??"";
            if(p.precio_manual&&p.total!=null&&$("#precio-manual")) $("#precio-manual").value=p.total;
        }
        if(template){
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
            const batch=check(await db.from("cotizaciones_vigentes").select("id,creado_en,propuesta").order("creado_en",{ascending:false}).order("id").range(offset,offset+249));
            rows.push(...batch);
            if(batch.length<250) break;
        }
        let page=0;
        const norm=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
        function render(){
          const search=norm($("#busqueda").value.trim()), state=$("#filtro").value;
          const results=rows.filter(({id,propuesta:p})=>(state==="Todos" || p.estado===state) && norm([id,p.cliente,p.pedido].join(" ")).includes(search));
          if($("#orden").value==="antiguo") results.reverse();
          if($("#orden").value==="cliente") results.sort((a,b)=>a.propuesta.cliente.localeCompare(b.propuesta.cliente,"es"));
          if($("#orden").value==="precio") results.sort((a,b)=>b.propuesta.total-a.propuesta.total);
          $("#cantidad").textContent=results.length+" de "+rows.length+" presupuestos";
          $("#anterior").disabled=page===0;
          $("#siguiente").disabled=(page+1)*12>=results.length;
          status.replaceChildren();
          if(!results.length) status.textContent="Sin presupuestos para esta búsqueda.";
          for(const {id,propuesta:p} of results.slice(page*12,(page+1)*12)){
            const card=element("article","");card.className="tarjeta col-md-4";
            const link=element("a","Abrir presupuesto");link.href="vista-previa.html?id="+encodeURIComponent(id);
            card.append(element("h2",p.pedido),element("p",p.cliente),element("p","#"+id.slice(0,8)+" · "+p.estado+" · "+money(p.total)),link);
            status.append(card);
          }
        }
        for(const id of ["#busqueda","#filtro","#orden"]) $(id).oninput=()=>{page=0;render();};
        $("#anterior").onclick=()=>{page--;render();};
        $("#siguiente").onclick=()=>{page++;render();};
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
        if(p.estado==="Aprobado"){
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
        const info=["Para "+p.cliente,"Entrega: "+dmy(p.entrega),p.porciones+" porciones",p.tamano,p.decoracion,validity].filter(Boolean);
        $(".titulo-torta").textContent=p.pedido; $(".precio").textContent=money(p.total);
        info.forEach(line=>$("#detalle-publico").append(element("p",line)));
        $("#propuesta").hidden=false;
        const button=$("#descargar");button.disabled=false;
        button.onclick=()=>{
            const canvas=document.createElement("canvas");canvas.width=900;
            const ctx=canvas.getContext("2d");ctx.font="28px sans-serif";
            const rows=[];
            for(const paragraph of ["Dulce Control",p.pedido,...info,"Precio final: "+money(p.total)]){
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
        const rows=check(await db.from("plantillas").select("id,nombre").order("nombre"));
        const search=$("#buscar-plantilla"),list=$("#plantillas");
        function render(){
            list.replaceChildren();
            for(const t of rows.filter(t=>t.nombre.toLowerCase().includes(search.value.trim().toLowerCase()))){
                const a=element("a",t.nombre);a.href="nuevo-presupuesto.html?plantilla="+t.id;
                const card=element("article","");card.className="tarjeta";card.append(a);list.append(card);
            }
            status.textContent=list.children.length?"":"Sin plantillas para mostrar.";
        }
        search.oninput=render;render();
    }
    try {if($("#constructor")) await builder(); else if($("#listado")) await listing(); else if($("#plantillas")) await templates(); else await preview();}
    catch(error){status.textContent=error.message;}
}, {once:true});
