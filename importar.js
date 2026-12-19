document.addEventListener("dulce:sesion",({detail:db})=>{
    const $=id=>document.getElementById(id),file=$("archivo"),preview=$("revision"),status=$("estado"),confirm=$("confirmar");
    let batch,version,key,sequence=0;
    function reset(){
        sequence++;batch=null;version=null;key=null;preview.replaceChildren();confirm.disabled=true;
    }
    $("cancelar").onclick=()=>{reset();file.value="";status.textContent="Importación cancelada.";};
    file.onchange=async()=>{
        reset();const selected=file.files[0],ticket=sequence;if(!selected)return;
        try {
            const parsed=await leerRecetario(selected);
            const {data,error}=await db.rpc("catalogo_importacion");
            if(ticket!==sequence)return;if(error)throw Error("No se pudo consultar el catálogo.");
            batch=parsed;version=data;key=crypto.randomUUID();
            for(const group of ["ingredientes","recetas"]){
                const heading=document.createElement("h2");heading.textContent=parsed[group].length+" "+group;preview.append(heading);
                for(const item of parsed[group]){
                    const row=document.createElement("p"),desc=document.createElement("span");
                    desc.textContent=item.clave+" · "+item.nombre+" · "+(group==="ingredientes"?item.cantidad_presentacion+" "+item.unidad_base+" por $"+item.precio_presentacion:item.detalle.map(d=>d.clave+" × "+d.cantidad).join(", "));
                    row.append(desc);preview.append(row);
                    const matches=data[group].filter(x=>x.clave.toLowerCase()===item.clave.toLowerCase()||x.nombre.trim().toLowerCase()===item.nombre.toLowerCase());
                    if(!matches.length){item.accion="alta";continue;}
                    const action=document.createElement("select"),name=document.createElement("input");name.hidden=true;name.placeholder="Nuevo nombre";
                    action.setAttribute("aria-label","Conflicto de "+item.nombre);name.setAttribute("aria-label","Nuevo nombre de "+item.nombre);
                    action.add(new Option("Elegí cómo resolver",""));
                    if(matches.length===1){action.add(new Option("Omitir","omitir"));action.add(new Option("Actualizar","actualizar"));}
                    action.add(new Option("Crear con otro nombre","nuevo"));row.append(action,name);
                    action.onchange=()=>{item.accion=action.value;name.hidden=action.value!=="nuevo";validate();};
                    name.oninput=()=>{item.nombre_nuevo=name.value.trim();validate();};
                }
            }
            function validate(){confirm.disabled=![...batch.ingredientes,...batch.recetas].every(x=>x.accion&&(x.accion!=="nuevo"||x.nombre_nuevo));}
            validate();status.textContent="Revisá las filas antes de confirmar.";
        }catch(error){if(ticket===sequence){reset();status.textContent=error.message;}}
    };
    confirm.onclick=async()=>{
        if(!batch)return;
        confirm.disabled=true;file.disabled=true;$("cancelar").disabled=true;
        try{
            const {data,error}=await db.rpc("confirmar_importacion",{lote:batch,version_catalogo:version,operacion:key});
            if(error)throw Error(error.message);
            status.textContent="Lote confirmado: "+Object.keys(data.ingredientes).length+" ingredientes y "+Object.keys(data.recetas).length+" recetas.";
            reset();file.value="";
        }catch(error){status.textContent=error.message;confirm.disabled=false;}
        finally{file.disabled=false;$("cancelar").disabled=false;}
    };
});
