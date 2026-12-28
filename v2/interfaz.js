(()=>{
 const scriptBase=document.currentScript?.src?new URL('.',document.currentScript.src):new URL('.',location.href);
 import(new URL('fechas.js',scriptBase).href).then(m=>m.mejorarFechas(document)).catch(()=>{});
 const body=document.body;
 function theme(dark){
  body.classList.toggle('dark',dark);
  document.documentElement.dataset.bsTheme=dark?'dark':'light';
 }
 theme(localStorage.getItem('dc2-tema')==='oscuro');
 if(!document.querySelector('#salir'))return;
 const paths={
  clipboard:'M9 5H5v16h14V5h-4M9 3h6v4H9ZM8 12h8m-8 4h6',
  wallet:'M3 6h18v14H3ZM3 6l14-3v3M21 11h-6v5h6',
  sparkle:'M10 3l2.5 7L20 13l-7.5 2.5L10 23l-2.5-7.5L1 13l6.5-3ZM19 2v6m-3-3h6',
  home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  calendar:'M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M7 14h2m4 0h3M7 17h2',
  chart:'M3 3v18h18M7 16v-4m5 4V6m5 10V9',
  file:'M5 3h10l4 4v14H5ZM14 3v5h5M9 12h6m-6 4h4',
  copy:'M8 8h13v13H8ZM4 16H3V3h13v1',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  book:'M4 20V5q0-2 3-2h13v15H7q-3 0-3 3h16M9 8h7m-7 4h4',
  leaf:'M4 18Q0 6 21 3q0 19-15 16M3 22 15 10',
  box:'M3 7l9-4 9 4v10l-9 4-9-4ZM3 7l9 4 9-4M12 11v10M8 5l9 4',
  layers:'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5',
  cart:'M6 6h15l-1.5 9h-12ZM6 6 5 3H2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  store:'M3 9l1.5-5h15L21 9M4 9v11h16V9M9 20v-6h6v6M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0',
  cash:'M2 7h20v10H2ZM12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4ZM6 12h.01M18 12h.01',
  truck:'M1 5h14v11H1ZM15 9h4l4 4v3h-8ZM6 19a2 2 0 1 0 0-4 2 2 0 1 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 1 0 0 4Z',
  wrench:'M14.7 6.3a4 4 0 0 0 5.4 5.4l-9.9 9.9a2 2 0 0 1-2.8-2.8l9.9-9.9a4 4 0 0 0-2.6-2.6Z',
  chef:'M6 14h12v5H6ZM7 14a4 4 0 0 1-1-7.8A5 5 0 0 1 18 6.2 4 4 0 0 1 17 14',
  cake:'M4 13h16v7H4ZM6 13v-3h12v3M12 6v4M12 4a1 1 0 1 0 0 2',
  calc:'M5 2h14v20H5ZM9 7h6M9 12h1m4 0h1m-6 5h1m4 0h1',
  plus:'M12 4v16M4 12h16', menu:'M4 6h16M4 12h16M4 18h16',
  moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  exit:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5', close:'M6 6l12 12M6 18 18 6'
 };
 const icon=k=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
 const links=[
 ['home','Inicio','inicio.html'],['calendar','Calendario','agenda.html?v=calendario'],['chart','Resumen','agenda.html?v=resumen'],
 ['file','Presupuestos','presupuestos.html'],['copy','Plantillas','plantillas.html'],['user','Clientes','clientes.html'],
 ['book','Recetario','catalogos.html#fichas'],['leaf','Ingredientes','catalogos.html#ingrediente'],['box','Materiales','catalogos.html#material'],
 ['calc','Calculadora','inicio.html#precios'],['plus','Nuevo presupuesto','nuevo-presupuesto.html'],['clipboard','Pedidos y producción','pedidos.html'],['wallet','Pagos y señas','pagos.html'],['sparkle','Dulce IA','ia.html'],['user','Mi suscripción','plan.html'],['layers','Inventario','inventario.html'],['cart','Lista de compras','compras.html'],['store','Catálogo digital','catalogo.html'],['cash','Finanzas y caja','finanzas.html'],['truck','Proveedores','proveedores.html'],['wrench','Herramientas','herramientas.html'],['chef','Modo cocina','modo-cocina.html'],['cake','Mesa dulce','mesa-dulce.html']
 ];
 const link=(i,label=links[i][1])=>'<a data-route="'+i+'" href="'+links[i][2]+'" title="'+links[i][1]+'" aria-label="'+links[i][1]+'">'+icon(links[i][0])+'<span>'+label+'</span></a>';
 const rail=document.createElement('aside');
 rail.id='dc-rail';
 rail.innerHTML='<div class="dc-brand"><a href="inicio.html"><b>DC</b><span>Dulce Control<small>Mi taller</small></span></a><button aria-label="Cerrar menú">'+icon('close')+'</button></div><nav aria-label="Secciones">'+[0,11,1,2,18,13,3,22,12,17,4,5,6,21,7,8,15,16,19,20,9,14].map(i=>({0:'General',3:'Ventas',6:'Mi taller'}[i]?'<small>'+({0:'General',3:'Ventas',6:'Mi taller'}[i])+'</small>':'')+link(i)).join('')+'</nav>'+link(10);
 body.prepend(rail);
 const header=document.querySelector('#dc-head');
 header.querySelector('#toggle').innerHTML=icon('menu');
 header.querySelector('#salir').innerHTML=icon('exit')+'<span>Cerrar sesión</span>';
 const toggle=document.querySelector('#toggle'),mode=document.querySelector('#tema');
 function paint(){
  mode.innerHTML=icon(body.classList.contains('dark')?'sun':'moon');
  mode.title=body.classList.contains('dark')?'Usar modo claro':'Usar modo oscuro';
  mode.setAttribute('aria-label',mode.title);
 }
 paint();
 mode.onclick=()=>{theme(!body.classList.contains('dark'));localStorage.setItem('dc2-tema',body.classList.contains('dark')?'oscuro':'claro');paint()};
 const bottom=document.createElement('nav');
 bottom.id='dc-bottom';
 bottom.setAttribute('aria-label','Accesos rápidos');
 bottom.innerHTML=link(0)+link(11,'Pedidos')+link(10,'Crear')+link(1,'Agenda')+'<button aria-expanded="false" aria-controls="dc-rail">'+icon('menu')+'Más</button>';
 body.append(bottom);
 const more=bottom.querySelector('button'),close=rail.querySelector('button');
 const narrow=matchMedia('(max-width: 1023px)');
 const veil=document.createElement('div');veil.id='dc-veil';body.append(veil);
 let opener;
 function drawer(open,from){
  body.classList.toggle('drawer',open);
  for(const b of [more,toggle])b.setAttribute('aria-expanded',String(narrow.matches?open:!body.classList.contains('mini')));
  for(const el of [header,bottom,document.querySelector('main')])el.inert=open;
  if(open){opener=from;close.focus()}else if(opener){opener.focus();opener=null}
 }
 body.classList.toggle('mini',localStorage.getItem('dc2-mini')==='1');
 drawer(false);
 toggle.onclick=()=>{
  if(narrow.matches)return drawer(true,toggle);
  const mini=body.classList.toggle('mini');localStorage.setItem('dc2-mini',mini?'1':'0');drawer(false);
 };
 more.onclick=()=>drawer(true,more);
 close.onclick=veil.onclick=()=>drawer(false);
 rail.onclick=e=>{if(e.target.closest('a')&&narrow.matches)drawer(false)};
 narrow.onchange=()=>drawer(false);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&body.classList.contains('drawer'))drawer(false)});
 function current(){
  const page=location.pathname.split('/').pop();
  const id=page==='agenda.html'?(new URLSearchParams(location.search).get('v')==='calendario'?1:2):
   page==='catalogos.html'?({'#ingrediente':7,'#material':8}[location.hash]??6):
   page==='inicio.html'&&location.hash==='#precios'?9:links.findIndex(x=>x[2]===page);
  header.querySelector('.pagina').textContent=links[id]?.[1]||(page==='importar.html'?'Importar recetas':'Vista previa');
  for(const a of document.querySelectorAll('[data-route]')){
   if(Number(a.dataset.route)===id)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
 }
 current();window.addEventListener('hashchange',current);
})();
