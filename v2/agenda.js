function mensual(rows, month, calendar) {
    return rows.filter(p => p.entrega?.startsWith(month+"-") &&
        (p.estado==="Aprobado" || (calendar && p.estado==="Pendiente")))
        .sort((a,b)=>a.entrega.localeCompare(b.entrega));
}

function importes(rows) {
    const sums={total:0, recetas:0, materiales:0, trabajo:0};
    for(const p of rows) for(const key of Object.keys(sums)){
        if(typeof p[key]!=="number" || !Number.isFinite(p[key])) throw Error("Falta un importe del pedido.");
        sums[key]+=Math.round(p[key]*100);
    }
    sums.ganancia=sums.total-sums.recetas-sums.materiales-sums.trabajo;
    return sums;
}

if(typeof module!=="undefined") module.exports={mensual,importes,informe};
else document.addEventListener("dulce:sesion",async ({detail:db})=>{
    const $=id=>document.getElementById(id);
    const params=new URLSearchParams(location.search);
    const calendar=params.get("v")==="calendario";
    const view=calendar?"calendario":"resumen";
    document.querySelector(".pagina").textContent=calendar?"Calendario":"Resumen";
    const active=document.querySelector('a[href="agenda.html?v='+view+'"]')||document.querySelector('a[href^="agenda.html"]');
    if(active){
        active.classList.add("active");
        active.setAttribute("aria-current","page");
    }
    $("titulo").textContent=calendar?"Calendario de entregas":"Resumen mensual";
    const pad=n=>String(n).padStart(2,"0");
    const now=new Date();
    const current=()=>new Date(now.getFullYear(),now.getMonth(),1);
    const query=params.get("mes");
    let date=/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(query)?new Date(query+"-01T12:00"):current();
    const money=n=>n.toLocaleString("es-AR",{style:"currency",currency:"ARS"});
    const panel=$("panel"),rows=[];
    function add(parent,tag,text=""){
        const el=document.createElement(tag);
        el.textContent=text;
        parent.append(el);
        return el;
    }
    function render(){
        const month=date.getFullYear()+"-"+pad(date.getMonth()+1);
        $("selector").value=month;
        $("mes").textContent=date.toLocaleDateString("es-AR",{month:"long",year:"numeric"});
        $("alternar").href="?v="+(calendar?"resumen":"calendario")+"&mes="+month;
        $("alternar").textContent=calendar?"Ver resumen":"Ver calendario";
        history.replaceState(null,"","?v="+view+"&mes="+month);
        const orders=mensual(rows,month,calendar).filter(p=>!calendar||p.etapa!=="Cancelado");
        panel.replaceChildren();
        $("aviso").textContent=calendar?"Entregas aprobadas y pendientes. Elegí un día para ver sus pedidos.":"Por fecha de entrega · Importes en ARS · Variación frente al mes anterior · Tendencia de 6 meses";
        function list(items,label){
            const box=$("pedidos");
            box.replaceChildren();
            add(box,"h2",label+" · "+items.length);
            if(!items.length) add(box,"p","Sin pedidos para este período.");
            for(const p of items){
                const link=add(box,"a");
                link.href="vista-previa.html?id="+encodeURIComponent(p.id);
                add(link,"strong",p.entrega.slice(8)+"/"+month.slice(5)+" · "+p.cliente);
                add(link,"span",p.pedido+" · "+(calendar&&p.etapa?p.etapa:p.estado));
                add(link,"strong",money(p.total));
            }
        }
        if(calendar){
            const grid=add(panel,"div");
            grid.className="dias";
            for(const day of ["Lu","Ma","Mi","Ju","Vi","Sá","Do"]) add(grid,"strong",day);
            for(let i=0;i<(date.getDay()+6)%7;i++) add(grid,"span");
            const last=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
            for(let n=1;n<=last;n++){
                const items=orders.filter(p=>p.entrega===month+"-"+pad(n));
                const b=add(grid,"button",n);
                b.disabled=!items.length;
                if(items.length) add(b,"small",items.length);
                b.setAttribute("aria-label",n+" de "+$("mes").textContent+", pedidos: "+items.length);
                b.setAttribute("aria-pressed","false");
                b.onclick=()=>{
                    const selected=b.getAttribute("aria-pressed")==="true";
                    grid.querySelectorAll("button").forEach(el=>el.setAttribute("aria-pressed","false"));
                    b.setAttribute("aria-pressed",String(!selected));
                    if(selected) list(orders,"Mes completo");
                    else list(items,n+" de "+$("mes").textContent);
                };
            }
            add(panel,"p","El círculo indica la cantidad de pedidos. Volvé a tocar el día para ver todo el mes.");
        }else{
            dashboard({panel,add,rows,month,orders,now,money});
        }
        add(panel,"section").id="pedidos";
        list(orders,calendar?"Mes completo":"Pedidos aprobados");
    }
    function update(){
        try{render();}
        catch(error){panel.replaceChildren();$("aviso").textContent=error.message;}
    }
    try{
        for(let start=0;;start+=250){
            const {data,error}=await db.from("cotizaciones_vigentes").select("id,propuesta").order("id").range(start,start+249);
            if(error) throw error;
            rows.push(...data.map(r=>({...r.propuesta,id:r.id})));
            if(data.length<250) break;
        }
        if(calendar){
            try{
                const {estados}=await import("./produccion.js");
                const map=await estados(db);
                for(const p of rows)p.etapa=map.get(p.id)?.etapa;
            }catch{
                const warning=document.createElement("p");
                warning.textContent="No se pudieron consultar los estados de producción. Se muestran los presupuestos, incluidos posibles pedidos cancelados.";
                panel.before(warning);
            }
        }
        $("selector").onchange=()=>{const value=$("selector").value;if(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)){date=new Date(value+"-01T12:00");update();}};
        $("antes").onclick=()=>{date.setMonth(date.getMonth()-1);update();};
        $("despues").onclick=()=>{date.setMonth(date.getMonth()+1);update();};
        $("hoy").onclick=()=>{date=current();update();};
        update();
    }catch{ $("aviso").textContent="No pudimos cargar los pedidos. Recargá la página para reintentar."; }
},{once:true});
function informe(rows,month){
    const [year,m]=month.split("-").map(Number);
    const series=Array.from({length:12},(_,i)=>{
        const date=new Date(year,m-12+i,1);
        const key=date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");
        const orders=mensual(rows,key,false);
        const sums=importes(orders);
        return {...sums,key,date,costos:sums.total-sums.ganancia,pedidos:orders.length};
    });
    const states=new Map(["Aprobado","Pendiente","Rechazado","Vencido"].map(s=>[s,0]));
    const names=new Map();
    for(const p of rows){
        if(!p.entrega?.startsWith(month+"-") || !states.has(p.estado)) continue;
        states.set(p.estado,states.get(p.estado)+1);
        if(p.estado!=="Aprobado") continue;
        const name=p.pedido?.trim().replace(/\s+/g," ") || "Sin nombre";
        const key=name.toLocaleLowerCase("es-AR");
        if(!names.has(key)) names.set(key,{name,count:0});
        names.get(key).count++;
    }
    return {series,states,ranking:[...names.values()].sort((a,b)=>b.count-a.count).slice(0,5)};
}

function dashboard({panel,add,rows,month,orders,now,money}){
    const {series,states,ranking}=informe(rows,month);
    const current=series[11],previous=series[10];
    const cash=n=>money(n/100).replace(/,00$/,"");
    const percent=(n,d)=>d?(n/d).toLocaleString("es-AR",{style:"percent",maximumFractionDigits:2}):"—";
    const colors=["#8c3a5b","#75b789","#e5b04a","#c87a98","#b4a0c9","#2e7d4f"];
    const labels=["Ventas aprobadas","Ganancia estimada","Ingredientes","Mano de obra","Materiales","Pedidos aprobados"];
    const keys=["total","ganancia","recetas","trabajo","materiales","pedidos"];
    function box(parent,cls,tag="div",text=""){
        const el=add(parent,tag,text);
        el.className=cls;
        return el;
    }
    function section(parent,title){
        const el=box(parent,"ficha","article");
        add(el,"h2",title);
        return el;
    }
    function svg(parent,tag,attrs){
        const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
        for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
        parent.append(el);
        return el;
    }
    const kpis=box(panel,"indicadores");
    keys.forEach((key,i)=>{
        const card=box(kpis,"ficha","article");
        const row=box(card,"fila");
        const icon=box(row,"simbolo","span",["$","↗","◒","◷","◇","✓"][i]);
        icon.style.background=colors[i]+"26";
        icon.setAttribute("aria-hidden","true");
        const diff=current[key]-previous[key];
        const change=previous[key]?(diff>0?"+":"")+percent(diff,previous[key]):"Sin base";
        box(row,"cambio","span",change).title="Variación frente al mes anterior";
        add(card,"h2",labels[i]);
        const line=box(card,"fila");
        add(line,"strong",i===5?current[key]:cash(current[key]));
        const values=series.slice(-6).map(d=>d[key]);
        const peak=Math.max(1,...values);
        const mini=svg(line,"svg",{viewBox:"0 0 84 36","aria-hidden":true,width:84});
        svg(mini,"polyline",{points:values.map((v,j)=>(2+16*j)+","+(33-30*v/peak)).join(" "),stroke:colors[i],fill:"none","stroke-width":3,"stroke-linejoin":"round"});
        if(i===0) add(card,"small","Importes aprobados por fecha de entrega. No indican cobros.");
        if(i===1) add(card,"small","Margen estimado "+percent(current.ganancia,current.total)+" · Descuenta ingredientes, materiales y mano de obra.");
    });
    const charts=box(panel,"graficos");
    const dist=section(charts,"¿Cómo se distribuyen tus ventas?");
    if(!current.total) add(dist,"p","Sin ventas aprobadas para distribuir.");
    else{
        const ring=box(dist,"anillo");
        const center=box(ring,"centro");
        const reset=()=>{center.replaceChildren();add(center,"small","Total ventas");add(center,"strong",cash(current.total));};
        reset();
        let start=0;
        const stops=[];
        for(let i=1;i<=4;i++){
            const amount=current[keys[i]],end=start+100*amount/current.total;
            stops.push(colors[i]+" "+start+"% "+end+"%");
            start=end;
            const b=box(dist,"categoria","button");
            add(b,"i").style.background=colors[i];
            add(b,"span",labels[i]);
            add(b,"small",percent(amount,current.total));
            add(b,"strong",cash(amount));
            b.onmouseenter=b.onfocus=b.onclick=()=>{
                center.replaceChildren();
                add(center,"small",labels[i]);
                add(center,"strong",cash(amount));
            };
            b.onmouseleave=b.onblur=reset;
        }
        ring.style.background="conic-gradient("+stops.join(",")+")";
    }
    const trend=section(charts,"Evolución de tu negocio");
    const tabs=box(trend,"pestanas");
    const legend=box(trend,"leyenda");
    ["Ventas","Costos","Ganancia"].forEach((name,i)=>{
        const item=add(legend,"span",name);
        item.style.borderColor=[colors[0],"#dfb1be","#378257"][i];
    });
    const plot=box(trend,"curva");
    const detail=box(trend,"detalle");
    detail.setAttribute("aria-live","polite");
    function draw(n){
        for(const b of tabs.children) b.setAttribute("aria-pressed",b.value===String(n));
        plot.replaceChildren();
        const data=series.slice(-n);
        const max=Math.max(1,...data.map(d=>d.total));
        const width=Math.max(340,n*43+64),step=(width-64)/n;
        const chart=svg(plot,"svg",{viewBox:"0 0 "+width+" 236",width:"100%",style:"min-width:"+width+"px"});
        const points=[];
        for(let j=0;j<=4;j++){
            const y=202-j*46;
            svg(chart,"line",{x1:61,x2:width,y1:y,y2:y,stroke:"#eae0e4","stroke-dasharray":"4 3"});
            svg(chart,"text",{x:56,y:y+4,"text-anchor":"end"}).textContent=(max*j/400).toLocaleString("es-AR",{notation:"compact",maximumFractionDigits:1});
        }
        data.forEach((d,i)=>{
            const x=64+step*(i+.5),w=Math.min(22,step*.32);
            const group=svg(chart,"g",{tabindex:0,role:"button"});
            const desc=d.date.toLocaleDateString("es-AR",{month:"long",year:"numeric"})+" · Ventas "+cash(d.total)+" · Costos "+cash(d.costos)+" · Ganancia "+cash(d.ganancia);
            group.setAttribute("aria-label",desc);
            const show=()=>{detail.textContent=desc;};
            group.onmouseenter=group.onfocus=group.onclick=show;
            group.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();show();}};
            if(i===n-1) show();
            [d.total,d.costos].forEach((v,k)=>{
                const h=184*v/max;
                svg(group,"rect",{x:x+(k?1:-w-1),y:202-h,width:w,height:h,rx:3,fill:k?"#dfb1be":colors[0]});
            });
            svg(group,"text",{x,y:223,"text-anchor":"middle"}).textContent=d.date.toLocaleDateString("es-AR",{month:"short"}).slice(0,3);
            svg(group,"rect",{x:x-step/2,y:0,width:step,height:230,fill:"transparent"});
            points.push([x,202-184*d.ganancia/max]);
        });
        svg(chart,"polyline",{points:points.join(" "),fill:"none",stroke:"#378257","stroke-width":3,"pointer-events":"none"});
        for(const [cx,cy] of points) svg(chart,"circle",{cx,cy,r:4,fill:"#378257",stroke:"white","pointer-events":"none"});
        plot.scrollLeft=plot.scrollWidth;
    }
    for(const n of [3,6,12]){
        const b=add(tabs,"button",n+" meses");
        b.value=n;
        b.onclick=()=>draw(n);
    }
    draw(6);
    const lower=box(panel,"inferior");
    function bar(card,name,count,max,color){
        const line=box(card,"fila");
        add(line,"span",name);
        add(line,"strong",count);
        const fill=add(box(card,"pista"),"div");
        fill.style.width=(max?count/max*100:0)+"%";
        fill.style.background=color;
    }
    const status=section(lower,"Estado de presupuestos");
    const issued=[...states.values()].reduce((a,b)=>a+b,0);
    add(status,"p",issued+" emitidos · Aprobación "+percent(current.pedidos,issued));
    [...states].forEach(([name,count],i)=>bar(status,name+"s",count,issued,["#2e7d4f",colors[2],"#bb4b55","#8c7b83"][i]));
    const top=section(lower,"Productos más pedidos");
    add(top,"p",ranking.length?"Top 5 por nombre de pedido aprobado":"Sin pedidos aprobados este mes.");
    ranking.forEach(({name,count},i)=>bar(top,name,count,ranking[0].count,colors[i]));
    const upcoming=section(lower,"Próximas entregas");
    const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
    const next=orders.filter(p=>Date.parse(p.entrega)>=today).slice(0,3);
    if(!next.length) add(upcoming,"p","Sin próximas entregas aprobadas en este mes.");
    for(const p of next){
        const days=(Date.parse(p.entrega)-today)/86400000;
        const link=box(upcoming,"entrega","a");
        link.href="vista-previa.html?id="+encodeURIComponent(p.id);
        add(link,"strong",p.entrega.slice(8)+"/"+month.slice(5)+" · "+(days===0?"Hoy":days===1?"Mañana":"En "+days+" días"));
        add(link,"span",p.cliente+" · "+p.pedido);
        add(link,"b",money(p.total));
    }
    add(upcoming,"a","Ver calendario →").href="?v=calendario&mes="+month;
}

