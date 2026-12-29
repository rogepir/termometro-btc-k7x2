(function(){
"use strict";
var D = window.DATA;
var $ = function(id){return document.getElementById(id);};
var esc = function(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
// ---------- fallo al cargar los datos ----------
var FECHA_RE=/^\d{4}-\d{2}-\d{2}$/;
function esLocal(){return location.protocol==="file:"||/^(localhost|127\.0\.0\.1)$/.test(location.hostname);}
function formaDatos(d){ // claves que faltan o no tienen la forma esperada (la página las usa sin comprobar)
  if(!d||typeof d!=="object") return ["DATA"];
  var f=[];
  if(typeof d.n!=="number"||!isFinite(d.n)||d.n<1||d.n%1!==0) f.push("n");
  if(!FECHA_RE.test(d.inicio)) f.push("inicio");
  if(!FECHA_RE.test(d.ultimo_dia)) f.push("ultimo_dia");
  ["familias","ind","fuentes"].forEach(function(k){if(!Array.isArray(d[k])) f.push(k);});
  return f;
}
function falloDatos(detalle){
  var el=$("principal"), tb=document.querySelector(".tabbar"); if(!el) return;
  if(tb) tb.hidden=true;
  el.innerHTML="<div class='aviso' role='alert'><b>No se han podido cargar los datos.</b> Comprueba tu conexión y vuelve a intentarlo.<div class='row' style='margin-top:8px'><button type='button' id='reintentar'>Reintentar</button></div>"+
    (esLocal()?"<p style='margin:8px 0 0;font-size:12px'>Para el programador: falta o está mal formado <b>hoy.js</b>, que genera <b>src/beta_actualizar.py</b>."+(detalle?" Detalle: "+esc(detalle):"")+"</p>":"")+"</div>";
  $("reintentar").onclick=function(){location.reload();};
}
var FALTAN=formaDatos(D);
if(FALTAN.length){ // hoy.js no cargó (window.DATA indefinido) o llegó con otra forma
  falloDatos(D?"faltan o son incorrectos: "+FALTAN.join(", "):"window.DATA no está definido (no cargó hoy.js)");
  return;
}
var N = D.n, ULT = N-1;
(function revive(x){ // {__u: último} = serie de n días con solo su último valor; el resto llega con el histórico
  Object.keys(x).forEach(function(k){var y=x[k]; if(y&&typeof y==="object"){ if("__u" in y){var a=new Array(N); a[ULT]=y.__u; x[k]=a;} else revive(y);} });
})(D);
// ---------- histórico (se carga bajo demanda) ----------
var HIST=false, histP=null, histErr=null;
function mezcla(d,h){Object.keys(h).forEach(function(k){var y=h[k]; if(y==null)return; if(Array.isArray(y)&&y.length===N) d[k]=y; else mezcla(d[k],y);});}
function histSoportado(){return typeof DecompressionStream!=="undefined"&&typeof Response!=="undefined"&&typeof Blob!=="undefined"&&typeof Blob.prototype.stream==="function";}
// Fallo del histórico: se ve en su pantalla (con «Reintentar»), en la nota del panel de fecha y en la de FRELDI.
function errHist(e){
  var sin=!!(e&&e.sinSoporte), nf=$("notaF");
  histErr=sin?"Tu navegador no puede abrir el histórico; actualízalo.":"No se ha podido cargar el histórico.";
  $("histError").innerHTML="<div class='aviso' style='margin:10px 0 0'><b>"+histErr+"</b>"+(sin?"":" Comprueba tu conexión y vuelve a intentarlo.<div class='row' style='margin-top:8px'><button type='button' id='histReintentar'>Reintentar</button></div>"+
    (esLocal()?"<p style='margin:8px 0 0;font-size:12px'>Para el programador: no se pudo leer <b>historico.js</b>, que genera <b>src/beta_actualizar.py</b>."+(e&&e.message?" Detalle: "+esc(e.message):"")+"</p>":""))+"</div>";
  $("histNota").textContent=histErr;
  if(nf) nf.textContent=histErr;
  $("grafNota").textContent="";
}
function cargaHist(){
  if(histP) return histP;
  histErr=null; $("histError").innerHTML=""; $("grafNota").textContent="Cargando el histórico…";
  var s=null;
  histP=new Promise(function(ok,mal){
    if(!histSoportado()){var x=new Error("sin DecompressionStream");x.sinSoporte=true;mal(x);return;}
    s=document.createElement("script");s.src="historico.js";s.onload=ok;s.onerror=function(){mal(new Error("no se pudo cargar historico.js"));};document.head.appendChild(s);})
  .then(function(){
    if(typeof window.HIST_GZ!=="string") throw new Error("historico.js no trae datos");
    var b=atob(window.HIST_GZ),u=new Uint8Array(b.length); for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }).then(function(t){mezcla(D,JSON.parse(t));window.HIST_GZ=null;HIST=true;$("grafNota").textContent="";});
  histP.catch(function(e){
    if(!(e&&e.sinSoporte)) histP=null; // tras un fallo normal se puede reintentar; sin soporte no tiene sentido
    if(s&&s.parentNode) s.parentNode.removeChild(s);
    errHist(e);
  });
  return histP;
}
$("histError").addEventListener("click",function(e){if(e.target.id==="histReintentar")conHist(grafico);});
// Pide el histórico y luego ejecuta fn. Nunca deja una promesa rechazada sin capturar: el fallo de carga ya se ha mostrado (aquí solo se repite en la nota del panel de fecha).
function conHist(fn){return cargaHist().then(fn,function(){if(histErr)$("histNota").textContent=histErr;}).catch(function(e){if(window.console)console.error(e);});}
// ---------- versiones disponibles según los datos, formato de números y estado ----------
var V2 = D.v2 || null, DOSA = D.dos || null, V3 = D.v3 || null, DOS = V3 || DOSA;
var f1 = function(x,d){return x==null?"—":x.toLocaleString("es-ES",{minimumFractionDigits:d==null?1:d,maximumFractionDigits:d==null?1:d});};

// ---------- fechas ----------
var base = Date.UTC(+D.inicio.slice(0,4), +D.inicio.slice(5,7)-1, +D.inicio.slice(8,10));
function iso(i){return new Date(base+i*864e5).toISOString().slice(0,10);}
function idxDe(s){return Math.round((Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))-base)/864e5);}
function larga(s){return new Date(s+"T00:00:00Z").toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});}
function corta(s){return new Date(s+"T00:00:00Z").toLocaleDateString("es-ES",{day:"2-digit",month:"short",year:"2-digit",timeZone:"UTC"});}
function diaSemana(s){var t=new Date(s+"T00:00:00Z").toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});return t.charAt(0).toUpperCase()+t.slice(1);}

// ---------- estado ----------
var S = {i:ULT, ver:(V3?"v3":(DOSA?"dos":(V2?"v2":"v1"))), sec:false, rango:2, abiertos:{}, pan:"hoy", barra:"lenta", sel:null};
var RANGOS=[["Todo",0],["5 años",5*365],["2 años",2*365],["1 año",365]];
// Preferencias guardadas: cada campo se valida por separado (lista blanca o tipo y rango); lo que no sea válido se ignora y queda el valor por defecto.
function leeAbiertos(ab){var o={}; if(!ab||typeof ab!=="object"||Array.isArray(ab)) return o; Object.keys(ab).forEach(function(k){var v=ab[k]; if(/^[\w:.-]{1,40}$/.test(k)&&k!=="__proto__"&&(typeof v==="boolean"||v===0||v===1)) o[k]=v;}); return o;}
try{var g=JSON.parse(localStorage.getItem("termo_v4")||"{}"); if(g&&typeof g==="object"&&!Array.isArray(g)){ if(g.ver==="v1"||(g.ver==="v2"&&V2)||(g.ver==="dos"&&DOSA)||(g.ver==="v3"&&V3)) S.ver=g.ver; if(g.sec) S.sec=true; if(typeof g.rango==="number"&&g.rango>=0&&g.rango<RANGOS.length&&g.rango%1===0) S.rango=g.rango; S.abiertos=leeAbiertos(g.ab); if(/^(hoy|ind|his|mas)$/.test(typeof g.pan==="string"?g.pan:"")) S.pan=g.pan; if(g.barra==="rapida") S.barra="rapida";}}catch(e){}
function guarda(){try{localStorage.setItem("termo_v4",JSON.stringify({ver:S.ver,sec:S.sec,rango:S.rango,ab:S.abiertos,pan:S.pan,barra:S.barra}));}catch(e){}}
function es2(){return S.ver==="v2"&&!!V2;}
function selDos(){DOS=(S.ver==="v3"&&V3)?V3:DOSA;}
selDos();
function esD(){return (S.ver==="dos"||S.ver==="v3")&&!!DOS;}
function esV3(){return S.ver==="v3"&&!!V3;}

function v10(a,i){if(!a)return null;var x=a[i];return x==null||x<0?null:x/10;}
function barra(i){return esD()?v10(DOS.rapida,i):(es2()?v10(V2.Bamp,i):v10(S.sec?D.B2:D.B,i));}
function arrBarra(){return esD()?DOS.rapida:(es2()?V2.Bamp:(S.sec?D.B2:D.B));}
function zonaDe(b){return b==null?"medio":(b<=25?"compra":(b>=75?"venta":"medio"));}
var ZT={compra:"ZONA DE BAJOS",venta:"ZONA DE ALTOS",medio:"ZONA INTERMEDIA"};
var ZC={compra:"ZONA DE BAJOS",venta:"ZONA DE ALTOS",medio:"NEUTRAL"};
var INDX={}; D.ind.forEach(function(m){INDX[m.id]=m;});

// ---------- valores en bruto (solo versión local) ----------
var PUB = !!D.publico;
function fmtRaw(f,x){
  if(x==null) return "—";
  if(f==="flag") return x>=0.5?"sí":"no";
  if(f==="int") return Math.round(x).toLocaleString("es-ES");
  if(f==="n1") return f1(x,1); if(f==="n2") return f1(x,2);
  if(f==="pct1") return f1(x*100,1)+" %"; if(f==="pct2") return f1(x*100,2)+" %"; if(f==="pct3") return f1(x*100,3)+" %";
  return String(x);
}
function rawTxt(id,i){
  if(PUB||!D.raw||!D.raw[id]) return "";
  return D.raw[id].map(function(r){return esc(r.l)+" = "+esc(fmtRaw(r.f,r.v[i]));}).join(" · ");
}
function rawHtml(id,i){var t=rawTxt(id,i); return t?"<div class='raw'>"+t+"</div>":"";}

// ---------- avisos ----------
function avisos(){
  var mal = D.fuentes.filter(function(f){return f.estado!=="ok";});
  var h="";
  if(D.descarga && D.descarga.length) h+="<div class='aviso'><b>Fallo en la última actualización:</b> "+D.descarga.map(function(d){return esc(d.paso)+" ("+esc(d.error)+")";}).join("; ")+". Se usa el último dato guardado de esas fuentes.</div>";
  if(mal.length) h+="<div class='aviso'><b>"+mal.length+" fuente"+(mal.length>1?"s":"")+" con aviso</b> (datos atrasados). Detalle en Más › Fuentes de datos.</div>";
  var hoy=Date.now(), ult=Date.UTC(+D.ultimo_dia.slice(0,4),+D.ultimo_dia.slice(5,7)-1,+D.ultimo_dia.slice(8,10)), dias=Math.floor((hoy-ult)/864e5);
  if(dias>3) h="<div class='aviso'><b>Datos antiguos:</b> el último día calculado es el "+esc(larga(D.ultimo_dia))+" (hace "+dias+" días). La actualización automática puede estar fallando"+(PUB?".":"; revisa el registro en <code>logs/</code>.")+"</div>"+h;
  if(PUB) h="<div class='aviso pubnota'><b>Versión pública: solo puntuaciones.</b> Sin precio de BTC, sin valores en bruto de los indicadores y sin precios en los episodios. La versión completa solo existe en local.</div>"+h;
  $("avisos").innerHTML=h;
}
// Avisos que no se reescriben en cada pintado (para no repetir el anuncio a los lectores de pantalla).
var AVISO_PUESTO={};
function ponAviso(id,h){if(AVISO_PUESTO[id]===h)return; AVISO_PUESTO[id]=h; $(id).innerHTML=h;}
function avisoRed(){ponAviso("avisoRed",navigator.onLine===false?"<div class='aviso'>Sin conexión: estás viendo los últimos datos guardados.</div>":"");}

// ---------- una fila de indicador (versiones antiguas) ----------
function mideTxt(m){return esc((m.mide||"").replace("zona de compra","zona de bajos"));}   // ese texto viene de src/v3.py, que está sellado: se adapta al mostrarlo
function zonaChip(z){return z==="venta"?"<span class='chip v'>zona de altos</span>":(z==="compra"?"<span class='chip c'>zona de bajos</span>":"");}
function tDe(id,i){return v10((DOS&&DOS.TC[id])||V2.T[id],i);}
function indV2(m,i){
  var t=tDe(m.id,i), off=t==null||(m.unilado&&Math.abs(t-50)<0.01), z=(t==null||off)?"":(t>=75?"venta":(t<=25?"compra":""));
  var h="<div class='ind'><div class='nom'>"+esc(m.nombre)+" <span class='num'>("+esc(m.id)+")</span> "+zonaChip(z)+(t==null?"<span class='chip warn'>sin dato este día</span>":(off?"<span class='chip'>apagado</span>":""))+(m.peso?"<span class='chip'>peso "+m.peso+"</span>":"")+"</div>";
  h+="<div class='mide'>"+mideTxt(m)+"</div>"+rawHtml(m.id,i);
  h+="<div class='tg"+(off?" off":"")+"'><div><i style='left:"+(t==null?50:t)+"%'></i></div><span>"+(t==null?"—":(off?"50 · fuera":"Tª "+Math.round(t)))+"</span></div></div>";
  return h;
}
function indV1(m,i){
  var c=D.c[m.id]?v10(D.c[m.id],i):null, v=D.v[m.id]?v10(D.v[m.id],i):null;
  var zc=c!=null&&c>=75, zv=v!=null&&v>=75;
  function fila(k,x,cls,ex){return ex?"<span>"+k+"</span><span class='num'>solo zona de "+(k==="Bajos"?"altos":"bajos")+"</span><span></span>":"<span>"+k+"</span><div class='bar "+cls+"'><b style='width:"+(x==null?0:x)+"%'></b></div><span>"+(x==null?"—":Math.round(x))+"</span>";}
  var h="<div class='ind'><div class='nom'>"+esc(m.nombre)+" <span class='num'>("+esc(m.id)+")</span> "+(zv?"<span class='chip v'>zona de altos</span>":"")+(zc?"<span class='chip c'>zona de bajos</span>":"")+(c==null&&v==null?"<span class='chip warn'>sin dato este día</span>":"")+"</div>";
  h+="<div class='mide'>"+mideTxt(m)+"</div>"+rawHtml(m.id,i)+"<div class='bars'>"+(m.lados==="venta"?fila("Bajos",null,"c",1):fila("Bajos",c,"c"))+(m.lados==="compra"?fila("Altos",null,"v",1):fila("Altos",v,"v"))+"</div></div>";
  return h;
}

// ---------- pantalla Hoy ----------
function cuenta(ms,i){var r={Xv:0,Xc:0,N:0}; ms.forEach(function(m){if(m.info)return; var t=tDe(m.id,i); if(t==null)return; r.N++; if(t>=75)r.Xv++; else if(t<=25)r.Xc++;}); return r;}
function deBarra(re){return DOS.ind.filter(function(m){return !m.info&&re.test(m.familia);});}
function veredicto(i,pal,ape,det,z){
  var pr=(!PUB&&D.px&&D.px[i]>0)?" · BTC "+Math.round(D.px[i]).toLocaleString("es-ES")+" $":"";
  var en=i===ULT&&!!EC&&esV3();
  return "<div class='veredicto'><div class='num'>"+(en?esc(diaSemana(EC.dia))+" · hoy, en curso (se cierra a las 24:00 UTC)":esc(diaSemana(iso(i)))+" · "+(i===ULT?"último día completo":"día consultado")+pr)+"</div>"+
    "<div class='ver-l'><span class='ver-p z-"+z+"'>"+pal+"</span><span class='ver-a'>"+ape+"</span></div><p>"+det+"</p>"+
    (i===ULT?"":"<button class='link' id='volver'>Volver al último día ›</button>")+"</div>";
}
function principalDos(i){
  function num(b,h){if(b==null)return "—";if(h!=null&&(Math.abs(h/100-25)<0.5||Math.abs(h/100-75)<0.5))return f1(h/100,2);return f1(b,1);}
  function termo(nom,sub,b,h){var z=zonaDe(b),fz=z==="compra"?"fc":(z==="venta"?"fv":"fm"),p=b==null?0:Math.max(0,Math.min(100,b));
    return "<div class='termo'><h2>"+esc(nom)+"</h2><p class='num'>"+esc(sub)+"</p><div class='termo-c'><div class='tubo' role='img' aria-label='"+esc(nom)+": "+(b==null?"sin dato":f1(b,1)+" de 100, "+(z==="medio"?"zona ":"")+ZC[z].toLowerCase())+"'><div class='vidrio'><div class='merc "+fz+"' style='height:"+p+"%'></div></div><div class='bulbo "+fz+"'></div></div>"+
      "<div class='escala' aria-hidden='true'><span class='e100'>100</span><span class='e75'>75 · altos</span><span class='e25'>25 · bajos</span><div class='lectura'><span class='big'>"+num(b,h)+"</span><span class='pill z-"+z+"'>"+ZC[z].replace("ZONA DE ","")+"</span></div></div></div></div>";}
  function rep(nom,ms){var r={c:0,m:0,v:0,x:0}; ms.forEach(function(m){var t=tt(m.id); if(t==null)r.x++; else if(t<=25)r.c++; else if(t>=75)r.v++; else r.m++;});
    var s=function(k,cl){return r[k]?"<span class='"+cl+"' style='flex:"+r[k]+"'></span>":"";}, txt=r.c+" en bajos · "+r.m+" neutral · "+r.v+" en altos"+(r.x?" · "+r.x+" sin dato":"");
    return "<div class='rep'><div class='rep-h'><b>"+esc(nom)+" · "+ms.length+"</b><span class='num'>"+txt+"</span></div><div class='rep-b' role='img' aria-label='"+esc(nom)+": "+txt+"'>"+s("c","fc")+s("m","fm")+s("v","fv")+s("x","fx")+"</div></div>";}
  function tr(x){if(x==null)return "—";x=x/10;return (x>=1?"▲ +":(x<=-1?"▼ ":"▬ "))+Math.round(x);}
  var v3=esV3(), en=i===ULT&&!!EC&&v3, ECT={}; if(en) EC.ind.forEach(function(x){ECT[x.id]=x.T;});
  var tt=function(id){return en&&(id in ECT)?ECT[id]:tDe(id,i);};
  var c=en?EC.conf:DOS.conf[i], ra=en?EC.rapida:v10(DOS.rapida,i), la=en?EC.lenta:v10(DOS.lenta,i), bj=en?EC.bajista:(DOS.bajista?DOS.bajista[i]:null);
  // En curso: la tendencia resta la rápida de hace 7 y 30 días, que llega con el histórico. Sin él se ve «—» y se repinta al cargarlo.
  var r7=en?v10(DOS.rapida,ULT-6):null, r30=en?v10(DOS.rapida,ULT-29):null;
  if(en&&!HIST&&(r7==null||r30==null)) conHist(principal);
  var t7=en?(r7==null?null:Math.round((EC.rapida-r7)*10)):DOS.t7[i], t30=en?(r30==null?null:Math.round((EC.rapida-r30)*10)):DOS.t30[i];
  var E={1:["Zona de altos","confirmada","Las dos barras están en zona de altos.","venta"],"-1":["Zona de bajos","confirmada","Las dos barras están en zona de bajos.","compra"],2:["Zona de altos","sin confirmar","Solo una barra está en zona de altos.","venta"],"-2":["Zona de bajos","sin confirmar","Solo una barra está en zona de bajos.","compra"]};
  var e=E[c]||["Neutral","sin señal","Ninguna barra está en zona de bajos ni de altos.","medio"];
  var h=veredicto(i,e[0],e[1],e[2]+(en?" Cierre de ayer: lenta "+f1(v10(DOS.lenta,i),1)+" · rápida "+f1(v10(DOS.rapida,i),1)+".":""),e[3]);
  h+="<div class='card termos'>"+termo("Lenta",v3?"Techos y suelos de ciclo":"Media de 3 días",la,en?EC.lenta100:(DOS.lenta100?DOS.lenta100[i]:null))+termo("Rápida",v3?"Retrocesos en la tendencia":"Sin suavizar",ra,en?EC.rapida100:(DOS.rapida100?DOS.rapida100[i]:null))+"</div>";
  if(v3) h+=goldenHoy(i);
  var ICO="<svg width='20' height='20' viewBox='0 0 20 20' aria-hidden='true'><path d='M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5'/></svg>";
  if(v3&&ra!=null&&ra<=25&&bj===1) h+="<div class='nota-w' role='note'>"+ICO+"<div><b>Rebote.</b> La rápida marca zona de bajos contra la tendencia bajista (necesita ≤ 10).</div></div>";
  if(v3&&ra!=null&&ra>=75&&bj===0) h+="<div class='nota-w' role='note'>"+ICO+"<div><b>Recogida.</b> La rápida marca zona de altos contra la tendencia alcista (necesita ≥ 90).</div></div>";
  h+="<div class='ctx'>"+(v3?"<div><div class='num' style='font-size:12px'>Mercado</div><div class='v'>"+(bj===1?"Bajista":(bj===0?"Alcista":"—"))+"</div><div class='d'>"+(bj===1?"Precio bajo":"Precio frente a")+" su media de 200 días</div></div>":"")+
     "<div><div class='num' style='font-size:12px'>Tendencia de la rápida</div><div class='v'>"+tr(t7)+" <small>7 d</small></div><div class='v' style='margin:0'>"+tr(t30)+" <small>30 d</small></div></div></div>";
  h+="<div class='card'><div class='rep-t'><h2>Qué dicen los indicadores</h2><button class='link' data-pan='ind'>Ver todos ›</button></div>"+
     (v3?rep("Lenta",deBarra(/^Lenta/))+rep("Rápida",deBarra(/^Rápida/)):rep("Indicadores",DOS.ind.filter(function(m){return !m.info;})))+
     "<div class='leyenda' aria-hidden='true'><span><i class='fc'></i>zona de bajos</span><span><i class='fm'></i>neutral</span><span><i class='fv'></i>zona de altos</span><span><i class='fx'></i>sin dato</span></div></div>";
  return h;
}
function principal(){
  var i=S.i, b=barra(i), z=zonaDe(b), h="";
  if(esD()){$("principal").innerHTML=principalDos(i);return;}
  var etq = es2()?"Barra v2":(S.sec?"Barra v1 por indicadores":"Barra v1 por familias");
  h+="<div class='num'>"+etq+": <b style='color:var(--ink)'>"+f1(b)+"</b> de 100</div>";
  var sinAmp = es2()?v10(V2.B,i):null;
  h+="<div class='gauge' role='img' aria-label='Barra de 0 a 100, valor "+f1(b)+"'><i style='left:"+(b==null?50:b)+"%'></i>"+(sinAmp!=null?"<u title='sin amplificar' style='left:"+sinAmp+"%'></u>":"")+"</div>";
  h+="<div class='gticks'><span>0</span><span>25</span><span>75</span><span>100</span></div>";
  var Xv,Nv,Xc,Nc;
  if(es2()){
    var a=v10(V2.A,i), fa=V2.fac[i]<0?null:V2.fac[i]/100;
    h+="<p class='num' style='margin:8px 0 0'>Sin amplificar (círculo): <b>"+f1(sinAmp)+"</b> · Atención en Google: <b>"+(a==null?"sin dato":Math.round(a))+"</b>"+(fa==null?"":" → factor ×"+f1(fa,2))+"</p>";
    Xv=V2.cont.Xv[i];Nv=V2.cont.Nv[i];Xc=V2.cont.Xc[i];Nc=V2.cont.Nc[i];
  } else {Xv=D.cont.Xv[i];Nv=D.cont.Nv[i];Xc=D.cont.Xc[i];Nc=D.cont.Nc[i];}
  h+="<div class='contador'><div class='c-v'><b>"+Xv+" de "+Nv+"</b> indicadores en zona de altos</div><div class='c-c'><b>"+Xc+" de "+Nc+"</b> indicadores en zona de bajos</div></div>";
  var fams=es2()?V2.familias:D.familias;
  h+="<details style='margin-top:8px'><summary class='num'>▸ Por familia</summary><div class='tw'><table><tr><th>Familia</th>"+(es2()?"<th>Peso</th><th>Temp.</th>":"")+"<th>Altos</th><th>Bajos</th></tr>"+
     fams.map(function(f){
       if(es2()){var c=V2.contf[f],t=v10(V2.F[f],i);return "<tr><td>"+esc(f)+"</td><td>"+f1(V2.pesos[f],1)+"</td><td>"+(t==null?"—":Math.round(t))+"</td><td>"+c.Xv[i]+" de "+c.N[i]+"</td><td>"+c.Xc[i]+" de "+c.N[i]+"</td></tr>";}
       var c1=D.contf[f];return "<tr><td>"+esc(f)+"</td><td>"+c1.Xv[i]+" de "+c1.Nv[i]+"</td><td>"+c1.Xc[i]+" de "+c1.Nc[i]+"</td></tr>";}).join("")+"</table></div></details>";
  if(!es2()){
    var em=D.familias.map(function(f){var x=D.empuje[f][i];return {f:f,e:x==null?0:x/100};}).sort(function(a,b){return Math.abs(b.e)-Math.abs(a.e);}).slice(0,3);
    h+="<h3>Las 3 familias que más empujan</h3><ul class='empuje'>"+em.map(function(x){return "<li>"+esc(x.f)+": <b class='"+(x.e>0.05?"neg":x.e<-0.05?"pos":"")+"'>"+(x.e>0.05?"empuja hacia altos":x.e<-0.05?"empuja hacia bajos":"casi neutra")+"</b> <span class='num'>("+(x.e>0?"+":"")+f1(x.e,1)+" puntos)</span></li>";}).join("")+"</ul>";
  }
  $("principal").innerHTML=veredicto(i,z==="compra"?"Zona de bajos":(z==="venta"?"Zona de altos":"Neutral"),z==="medio"?"zona intermedia":"",etq+": "+f1(b)+" de 100.",z)+"<div class='card'>"+h+"</div>";
}

// ---------- provisional (día en curso; solo en local; nunca se escribe en el registro en papel) ----------
var PROV=null, EC=null, EDAD={hoy_parcial:"hoy (parcial)",hoy_completo:"hoy (completo)",ayer:"ayer"};
function edadTxt(x){return x.edad==="antiguo"?"más antiguo ("+corta(x.fecha)+")":EDAD[x.edad];}
function fechaCalc(P){var c=P&&typeof P.calculado_utc==="string"?P.calculado_utc:""; return new Date(c.replace(" UTC","").replace(" ","T")+"Z");} // fecha inválida (NaN) si falta calculado_utc
function provisional(){
  var el=$("provisional"), h="<div class='prov'><div class='eyebrow'>Hoy en curso · de dónde salen los datos</div>";
  var P=PROV;
  if(!P){el.innerHTML=h+"<p class='num' style='margin:4px 0 0'>"+(PUB?"El día en curso aún no está disponible; se actualiza solo. Mientras tanto se ve el último día cerrado.":"Hoy en curso aún no calculado: se recalcula con cada actualización (o con <b>VER_PROVISIONAL.bat</b>). Mientras tanto se ve el último día cerrado.")+"</p></div>";return;}
  if(P.estado!=="ok"){el.innerHTML=h+"<div class='aviso' style='margin:6px 0 0'>"+esc(P.mensaje||"No se pudo calcular.")+"</div><p class='num'>Intento: "+esc(P.calculado_utc||"")+"</p></div>";return;}
  var t=fechaCalc(P), tOk=!isNaN(t.getTime()), hora=tOk?t.toLocaleString("es-ES",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"—";
  var av="";
  if(P.dia!==new Date().toISOString().slice(0,10)||!tOk||Date.now()-t>6*36e5) av+="<div class='aviso' style='margin:8px 0 0'><b>Caducada:</b> se calculó el "+esc(hora)+". Mientras no se recalcule se ve el último día cerrado"+(PUB?".":"; ejecuta VER_PROVISIONAL.bat o la actualización.")+"</div>";
  if(D.ultimo_dia!==P.ultimo_cerrado) av+="<div class='aviso' style='margin:8px 0 0'>La barra oficial llega al "+esc(D.ultimo_dia)+" y el día en curso parte del "+esc(P.ultimo_cerrado)+": no son comparables hasta que se actualicen.</div>";
  function bp(nom,b,of){var z=zonaDe(b);return "<div class='b2'><div class='row'><b>"+esc(nom)+"</b><span class='sp'></span><span class='zt z-"+z+"'>"+ZC[z]+" · "+(b==null?"—":f1(b,1))+"</span></div><div class='gauge' role='img' aria-label='"+esc(nom)+" provisional: "+f1(b,1)+" de 100'><i style='left:"+(b==null?50:b)+"%'></i></div>"+(of==null?"":"<div class='num'>Oficial cerrada ("+esc(D.ultimo_dia)+"): "+f1(of,1)+"</div>")+"</div>";}
  var M={1:"zona de altos confirmada","-1":"zona de bajos confirmada",2:"zona de altos sin confirmar","-2":"zona de bajos sin confirmar",0:""};
  var ofR=DOS?v10(DOS.rapida,ULT):null, ofL=DOS?v10(DOS.lenta,ULT):null, c=P.cuenta;
  var ayer=P.ind.filter(function(x){return /^usa el valor de ayer/.test(x.nota);});
  h+="<div class='num' style='font-size:12px'>"+esc(larga(P.dia))+" · calculada el "+esc(hora)+" · "+P.n_hoy+" de "+P.n_total+" indicadores con dato de hoy. Entra en el registro en papel cuando cierre el día.</div>"+av;
  h+="<details data-k='m:prov'"+abre("m:prov")+"><summary>Qué dato usa cada indicador</summary>"+bp("Rápida",P.rapida,ofR)+bp("Lenta",P.lenta,ofL);
  h+="<p class='tend'><b>"+P.n_hoy+" de "+P.n_total+"</b> indicadores usan dato de hoy ("+c.hoy_parcial+" parciales, "+c.hoy_completo+" completos); "+c.ayer+" usan el de ayer y "+c.antiguo+" uno más antiguo. Lenta: <b>"+P.n_hoy_lenta+" de "+P.n_lenta+"</b> · rápida: <b>"+P.n_hoy_rapida+" de "+P.n_rapida+"</b> (v3; los informativos no cuentan).</p>";
  if(ayer.length) h+="<p class='num'>Con la vela de hoy sin cerrar salen sesgados a la baja (volumen o rango), así que usan el valor de ayer: <b>"+ayer.map(function(x){return esc(x.id);}).join(", ")+"</b>.</p>";
  h+="<div class='tw'><table><tr><th>Indicador</th><th>Temp.</th><th>Edad del dato</th><th>Fuente</th></tr>"+
     P.ind.map(function(x){var w=x.edad==="hoy_parcial"||x.edad==="hoy_completo";return "<tr><td>"+esc(x.id)+" · "+esc(x.nombre)+"<div class='num'>"+(x.barra==="lenta"?"lenta":(x.barra==="rapida"?"rápida":"informativo"))+"</div></td><td>"+(x.T==null?"—":Math.round(x.T))+"</td><td><span class='chip"+(w?"":" warn")+"'>"+esc(edadTxt(x))+"</span><div class='num'>"+esc(x.nota)+"</div></td><td>"+esc(x.fuente)+"</td></tr>";}).join("")+"</table></div>";
  h+="<p class='pie'>"+(P.fuentes_hoy||[]).map(function(f){return esc(f.fuente)+": "+(f.ok?"ok":esc(f.detalle));}).join(" · ")+"</p></details></div>";
  el.innerHTML=h;
}
function cargaProv(){
  var s=document.createElement("script");s.src="provisional.js?"+Date.now();
  s.onload=function(){
    try{
      PROV=window.PROVISIONAL||null;var P=PROV;EC=(P&&P.estado==="ok"&&P.dia===new Date().toISOString().slice(0,10)&&P.ultimo_cerrado===D.ultimo_dia&&Date.now()-fechaCalc(P)<6*36e5)?P:null;provisional();if(EC)principal();
    }catch(e){ // provisional.js con otra forma (faltan campos): se ignora y se ve el último día cerrado
      if(window.console)console.error(e); PROV=null; EC=null; provisional();
    }
  };s.onerror=function(){provisional();};
  document.head.appendChild(s);
}

// ---------- derivados (solo v1) ----------
function derivados(){
  var el=$("derivados");
  if(S.ver!=="v1"){el.style.display="none";return;}
  el.style.display="block";
  var i=S.i, B=D.brutos||{}, ds=D.ind.filter(function(m){return m.familia==="Derivados";});
  if(PUB){el.innerHTML="<h2>Derivados y posicionamiento</h2><p class='pie'>Datos de Binance, desde 2020-09.</p><details><summary class='num'>▸ Los "+ds.length+" indicadores de derivados</summary>"+ds.map(function(m){return indV1(m,i);}).join("")+"</details>";return;}
  function cel(t,k,fmt){var x=B[k]?B[k].v[i]:null,p=B[k]?B[k].pm[i]:null;return "<div><div class='num'>"+t+"</div><div class='v'>"+(x==null?"sin dato":fmt(x))+"</div><div class='num'>"+(p==null?"":f1(p,0)+" % entre el mín. y el máx. históricos")+"</div></div>";}
  el.innerHTML="<h2>Derivados y posicionamiento</h2><div class='d-grid'>"+cel("Ratio compra/venta taker (D08)","D08",function(x){return f1(x,2);})+cel("Largo/corto grandes traders (D09)","D09",function(x){return f1(x,2);})+
     cel("Largo/corto cuentas (D10)","D10",function(x){return f1(x,2);})+cel("Interés abierto (BTC)","OI",function(x){return Math.round(x).toLocaleString("es-ES");})+"</div>"+
     "<p class='pie'>Datos de Binance, desde 2020-09. «% entre el mín. y el máx.» usa solo datos hasta ese día.</p><details><summary class='num'>▸ Los "+ds.length+" indicadores de derivados</summary>"+ds.map(function(m){return indV1(m,i);}).join("")+"</details>";
}

// ---------- FRELDI (sin resultados de pruebas) ----------
function vistaF(){
  var el=$("vistaF"), Q=D.franco&&D.franco.freldi; if(!Q){el.innerHTML="<p class='pie'>Sin datos de FRELDI todavía.</p>";$("freldiRes").textContent="Sin datos";return;}
  var i=S.i, a=v10(Q.A,i), b=v10(Q.B,i), z=zonaDe(a), pa=v10(Q.pctA,i), pl=v10(Q.pctL,i), de=Q.des[i];
  $("freldiRes").textContent="A "+f1(a,1)+" · B "+f1(b,1)+(de===1?" · no coincide con la lenta":(de===0?" · de acuerdo con la lenta":""));
  var NOM={F:"Fear & Greed",R:"RSI diario",E:"Distancia a la EMA200",L:"Liquidez neta de la Fed",D:"Dólar (DXY) a 90 días",I:"Atención en Google"};
  var h="<div class='card'><h2>Versión A (percentil)</h2><div class='zona z-"+z+"'>"+ZT[z]+"</div><div class='num'>"+f1(a)+" de 100 · 75 o más = zona de altos, como la barra del termómetro</div>"+
    "<div class='gauge' role='img' aria-label='FRELDI A: "+f1(a)+" de 100'><i style='left:"+(a==null?50:a)+"%'></i></div><div class='gticks'><span>0</span><span>25</span><span>75</span><span>100</span></div></div>";
  h+="<div class='card'><h2>Versión B (tramos fijos)</h2><div class='zona'>"+(b==null?"—":Math.round(b))+" <span class='num'>de 100</span></div><div class='num'>Va al revés que las barras: 75 o más = zona de bajos, como la puntuación de TradingVital. Tramos supuestos: no es su fórmula, que no es pública.</div></div>";
  h+="<div class='card'><h2>Historial: días en zona de bajos y de altos</h2><canvas id='graficoF' height='300' role='img' aria-label='Gráfico histórico de FRELDI B de 0 a 100, con las zonas de bajos (75 o más) y de altos (25 o menos)'></canvas><p class='pie' id='notaF' style='margin:8px 0 0'></p><div class='tw' id='tablaF' style='margin-top:10px'></div><p class='pie' style='margin:6px 0 0'>Días de cada año con FRELDI B ≥ 75 (zona de bajos) o ≤ 25 (zona de altos), y su porcentaje.</p></div>";
  h+="<div class='card'><h2>Las seis letras</h2><div class='tw'><table class='letras'><tr><th scope='col'>Letra</th><th scope='col'>A: percentil</th><th scope='col'>B: puntos (0-10)</th></tr>"+
    ["F","R","E","L","D","I"].map(function(k){var x=v10(Q.letrasA[k],i),y=v10(Q.puntosB[k],i);return "<tr><td>"+k+" · "+NOM[k]+"</td><td>"+(x==null?"—":Math.round(x))+"</td><td>"+(y==null?"—":f1(y,1))+"</td></tr>";}).join("")+"</table></div></div>";
  h+="<div class='card'><h2>Frente a la barra lenta</h2><p class='num'>Las dos en su propio percentil de 4 años, para compararlas en la misma escala.</p><p>FRELDI: <b>"+(pa==null?"—":Math.round(pa))+"</b> · Lenta: <b>"+(pl==null?"—":Math.round(pl))+"</b> "+
    (de===1?"<span class='chip warn'>no están de acuerdo</span>":(de===0?"<span class='chip'>de acuerdo</span>":""))+"</p><p class='pie'>«No están de acuerdo» = una de las dos en zona (≤ 25 o ≥ 75) y la otra no. Esos días se guardan en el registro en papel.</p></div>";
  el.innerHTML=h;
  graficoF(); vistaFtabla();
}

// ---------- gráfica de FRELDI: cuánto ha dado compra y venta ----------
var GF={x0:0,x1:1,W:0,L:40,R:8,T:6};
function diasPorAno(){
  var Q=D.franco.freldi, L3=esV3()?DOS.lenta:null, a={};
  for(var k=0;k<=ULT;k++){var y=iso(k).slice(0,4), b=Q.B[k]; if(b<0)continue; b/=10; var o=a[y]||(a[y]={n:0,fc:0,fv:0,lc:0,lv:0,nl:0}); o.n++; if(b>=75)o.fc++; else if(b<=25)o.fv++;
    if(L3&&L3[k]>=0){o.nl++; if(L3[k]<=250)o.lc++; else if(L3[k]>=750)o.lv++;}}
  return a;
}
function graficoF(){
  var cv=$("graficoF"); if(!cv)return; var Q=D.franco&&D.franco.freldi; if(!Q)return;
  if(!HIST){if(!S.abiertos["m:freldi"])return; $("notaF").textContent="Cargando el histórico…"; conHist(function(){graficoF();vistaFtabla();}); return;}
  var W=cv.clientWidth; if(!W)return; // plegado: se dibuja al abrirlo
  var H=PUB?220:300, dpr=window.devicePixelRatio||1, L=GF.L,R=GF.R,T=GF.T, hp=PUB?0:Math.round((H-T-24)*0.42), gap=PUB?0:16, hb=H-T-hp-gap-18, yb=T+hp+gap;
  cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr); cv.style.height=H+"px";
  var c=cv.getContext("2d"); c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,W,H);
  var n=RANGOS[S.rango][1], a=n?Math.max(0,ULT-n):0, b=ULT; GF.x0=a; GF.x1=b; GF.W=W;
  var X=function(k){return L+(k-a)/Math.max(1,b-a)*(W-L-R);}, YB=function(v){return yb+hb-(v/100)*hb;};
  var mn=Infinity,mx=0; if(!PUB) for(var k=a;k<=b;k++){var p=D.px[k]; if(p>0){mn=Math.min(mn,p);mx=Math.max(mx,p);}}
  var lmn=Math.log(Math.max(mn,1)*0.9), lmx=Math.log(Math.max(mx,2)*1.1), YP=function(p){return T+hp-(Math.log(p)-lmn)/(lmx-lmn)*hp;};
  var ink=css("--ink"),mut=css("--mut"),line=css("--line"),cc=css("--compra-f"),cv_=css("--venta-f");
  c.font="11px system-ui,sans-serif"; c.textAlign="right"; c.fillStyle=mut; c.lineWidth=1;
  c.fillStyle=css("--compra-s"); c.fillRect(L,YB(100),W-L-R,YB(75)-YB(100)); c.fillStyle=css("--venta-s"); c.fillRect(L,YB(25),W-L-R,YB(0)-YB(25));   // en FRELDI B alto = compra
  c.strokeStyle=line; [0,25,50,75,100].forEach(function(v){var y=Math.round(YB(v))+.5;c.beginPath();c.moveTo(L,y);c.lineTo(W-R,y);c.stroke();c.fillStyle=mut;c.fillText(v,L-4,y+4);});
  c.textAlign="center"; var y0=+iso(a).slice(0,4), y1=+iso(b).slice(0,4);
  for(var y=y0+1;y<=y1;y++){var k2=idxDe(y+"-01-01"); if(k2>=a&&k2<=b){var x=Math.round(X(k2))+.5; c.strokeStyle=line;c.beginPath();c.moveTo(x,T);c.lineTo(x,yb+hb);c.stroke(); if((y1-y0<6)||y%2===0){c.fillStyle=mut;c.fillText(y,x,H-4);}}}
  if(!PUB){c.strokeStyle=mut;c.lineWidth=1.2;c.beginPath();var ini=false;for(var k=a;k<=b;k++){var p=D.px[k];if(p<=0)continue;var x=X(k),y=YP(p);if(!ini){c.moveTo(x,y);ini=true;}else c.lineTo(x,y);}c.stroke();}
  var trazo=function(arr,col,w,inv,dash){c.strokeStyle=col;c.lineWidth=w;c.setLineDash(dash||[]);c.beginPath();var ini=false;for(var k=a;k<=b;k++){var v=arr[k];if(v<0||v==null){ini=false;continue;}v=v/10;if(inv)v=100-v;var x=X(k),y=YB(v);if(!ini){c.moveTo(x,y);ini=true;}else c.lineTo(x,y);}c.stroke();c.setLineDash([]);};
  if(esV3()) trazo(DOS.lenta,css("--acento"),1.2,true,[3,3]);          // lenta v3 invertida (alto = compra), para compararla
  trazo(Q.B,ink,1.6,false);
  for(var k=a;k<=b;k++){var v=Q.B[k]; if(v<0)continue; v/=10; if(v>=75||v<=25){c.fillStyle=v>=75?cc:cv_;c.fillRect(X(k)-.7,YB(v)-1,1.6,2.6);}}
  var xs=X(S.i); c.strokeStyle=css("--acento");c.lineWidth=1.5;c.beginPath();c.moveTo(xs,T);c.lineTo(xs,yb+hb);c.stroke();
  var bv=v10(Q.B,S.i); if(bv!=null){c.fillStyle=css("--acento");c.beginPath();c.arc(xs,YB(bv),4,0,6.3);c.fill();}
  $("notaF").textContent=(PUB?"":"Arriba, precio de BTC (log). ")+"Abajo, FRELDI B de 0 a 100 (va al revés que las barras) con las bandas ≥ 75 (zona de bajos, verde) y ≤ 25 (zona de altos, rojo)"+(esV3()?"; la línea azul discontinua es la lenta v3 invertida, para compararlas.":".")+" Toca o arrastra para cambiar de día.";
}
function vistaFtabla(){
  var el=$("tablaF"); if(!el||!HIST)return; var a=diasPorAno(), ys=Object.keys(a).sort(), pc=function(x,n){return n?Math.round(100*x/n)+" %":"—";}, v3=esV3();
  el.innerHTML="<table><tr><th>Año</th><th>FRELDI bajos</th><th>FRELDI altos</th>"+(v3?"<th>Lenta v3 bajos</th><th>Lenta v3 altos</th>":"")+"</tr>"+
    ys.map(function(y){var o=a[y];return "<tr><td>"+y+(y===iso(ULT).slice(0,4)?" <span class='num'>(en curso)</span>":"")+"</td><td>"+o.fc+" <span class='num'>"+pc(o.fc,o.n)+"</span></td><td>"+o.fv+" <span class='num'>"+pc(o.fv,o.n)+"</span></td>"+(v3?"<td>"+o.lc+" <span class='num'>"+pc(o.lc,o.nl)+"</span></td><td>"+o.lv+" <span class='num'>"+pc(o.lv,o.nl)+"</span></td>":"")+"</tr>";}).join("")+"</table>";
}
(function(){var drag=false,cv=$("graficoF"); if(!cv)return;
  var gxF=function(ev){var r=cv.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width*GF.W,k=Math.round(GF.x0+(x-GF.L)/(GF.W-GF.L-GF.R)*(GF.x1-GF.x0));return Math.max(0,Math.min(ULT,k));};
  cv.addEventListener("pointerdown",function(e){if(!HIST)return;drag=true;try{cv.setPointerCapture(e.pointerId);}catch(x){} irA(gxF(e),true);});
  cv.addEventListener("pointermove",function(e){if(drag)irA(gxF(e),true);});
  cv.addEventListener("pointerup",function(){drag=false;});cv.addEventListener("pointercancel",function(){drag=false;});})();

// ---------- francotiradores (sin resultados de pruebas) ----------
function franco(){
  var el=$("franco"), Q=D.franco; if(!Q){el.innerHTML="";$("francoRes").innerHTML="";return;}
  var i=S.i, est=function(m){var a=Q.estados[m.id];return a?a[i]:null;}, on=Q.lista.filter(function(m){return est(m)===1;});
  $("francoRes").innerHTML=on.length?"<span class='chip warn'>"+on.length+" de "+Q.lista.length+"</span>":"<span class='chip'>ninguno</span>";
  var orden=on.concat(Q.lista.filter(function(m){return est(m)!==1;}));
  el.innerHTML="<p class='mide' style='margin:0 0 4px'>Señales que se encienden pocas veces, cerca de un posible suelo o techo. No cuentan en las barras.</p>"+
    orden.map(function(m){var x=est(m);return "<div class='ind'><div class='nom'>"+esc(m.nombre)+" <span class='num'>("+esc(m.lado)+")</span> "+(x===1?"<span class='chip "+(m.lado==="suelo"?"c":"v")+"'>ENCENDIDO</span>":(x===0?"<span class='chip'>apagado</span>":"<span class='chip warn'>sin dato este día</span>"))+"</div><div class='mide'>"+mideTxt(m)+"</div></div>";}).join("");
}

// ---------- golden de bajos ----------
function goldenDia(i){ // estado de la golden el día i, o null si no hay datos (la versión pública no los lleva)
  var G=D.golden, e=G&&G.estado?G.estado[i]:null; if(e==null) return null;
  var s=iso(i), av=G.episodios.filter(function(x){return x.inicio<=s;}), act=e>0?av[av.length-1]:null, ks=Object.keys(G.textos);
  return {G:G, e:e, act:act, previos:av.filter(function(x){return x!==act;}), ks:ks, si:ks.filter(function(k){return G.razones[k][i]===1;}).length, dia:G.dia[i], max:G.desde_max[i], antes:G.antes[i]};
}
function goldenChip(g){return g.e===2?"<span class='chip warn'>reforzada</span>":(g.e===1?"<span class='chip warn'>encendida</span>":(g.e===-1?"<span class='chip'>sin dato este día</span>":"<span class='chip'>apagada</span>"));}
function goldenBajada(g,i){ // cuánto más bajó el precio tras los avisos cuyo plazo ya había terminado el día i
  var c=g.G.episodios.filter(function(x){return x.caida!=null&&Date.parse(x.inicio)+g.G.dias_resultado*864e5<=Date.parse(iso(i));}).map(function(x){return x.caida;});
  if(!c.length) return "";
  if(c.length===1) return " Tras el único aviso anterior ya terminado, el precio aún llegó a bajar un "+c[0]+" % más.";
  return " Tras los "+c.length+" avisos anteriores ya terminados, el precio aún llegó a bajar entre un "+Math.min.apply(null,c)+" % y un "+Math.max.apply(null,c)+" % más.";
}
function goldenHoy(i){ // tarjeta de la pantalla Hoy: solo si está encendida o si falta un dato que podría encenderla
  var g=goldenDia(i); if(!g||g.e===0) return "";
  var h="<section class='card golden' aria-labelledby='golTit'><h2 id='golTit'>Golden de bajos "+goldenChip(g)+"</h2>";
  if(g.e===-1) h+="<p>Falta algún dato (casi siempre, el de la red de Bitcoin) y sin él no se puede saber. El último día con datos estaba "+(g.antes>0?"encendida":"apagada")+".</p>";
  else{
    h+="<p><b>"+g.si+" de "+g.ks.length+" razones a la vez.</b> "+(g.dia===1?"Primer día encendida":"Lleva "+g.dia+" días encendida desde el "+larga(g.act.inicio))+" (con el cierre del "+larga(iso(i)).replace(/ de \d+$/,"")+").</p>";
    h+="<p>Señala una zona, no el día exacto."+goldenBajada(g,i)+"</p>";
    if(g.e===2) h+="<p class='sec'>Reforzada: han pasado "+g.max+" días desde el máximo (pide "+g.G.reforzada_desde+"). Se apoya en solo 3 ciclos.</p>";
  }
  return h+"<button class='link' data-pan='mas' data-abre='m:golden'>Ver las razones ›</button></section>";
}
function golden(){ // bloque de la pantalla Más
  var i=S.i, g=goldenDia(i), el=$("golden"); $("dGolden").hidden=!g; if(!g){el.innerHTML="";$("goldenRes").innerHTML="";return;}
  var mes=function(x){return new Date(x.inicio+"T00:00:00Z").toLocaleDateString("es-ES",{month:"long",year:"numeric",timeZone:"UTC"});};
  $("goldenRes").innerHTML=goldenChip(g);
  el.innerHTML="<p class='mide'>Sale muy pocas veces: cuando coinciden al menos "+g.G.minimo+" de estas "+g.ks.length+" razones. No suma en las barras. El "+larga(iso(i))+": <b>"+g.si+" de "+g.ks.length+"</b>.</p>"+
    g.ks.map(function(k){var x=g.G.razones[k][i]; return "<div class='raz'><b class='"+(x===1?"si'>✓ Sí":(x===0?"no'>No":"no'>Sin dato"))+"</b><span>"+esc(g.G.textos[k])+"</span></div>";}).join("")+
    (g.previos.length?"<p class='mide'><b>Avisos anteriores</b> (calculados hacia atrás): "+g.previos.map(mes).join(", ")+".</p>":"")+
    "<p class='mide'>Si no sale, no quiere decir que no haya suelo: en junio de 2021 no salió. Son muy pocos casos para darla por demostrada.</p>";
}

// ---------- familias ----------
function abre(k){return S.abiertos[k]?" open":"";}
function famV2(f,i){
  var ms=V2.ind.filter(function(m){return m.familia===f;}), c=V2.contf[f], t=v10(V2.F[f],i);
  var h="<details class='fam' data-k='f:"+esc(f)+"'"+abre("f:"+f)+"><summary><span class='fn'>"+esc(f)+"</span><span class='num'>"+ms.length+" indicadores"+(V2.pesos[f]!==1?" · peso "+f1(V2.pesos[f],1):"")+"</span><span class='sp'></span>"+
        "<span class='chip'>Tª "+(t==null?"—":Math.round(t))+"</span><span class='chip v'>altos "+c.Xv[i]+"/"+c.N[i]+"</span><span class='chip c'>bajos "+c.Xc[i]+"/"+c.N[i]+"</span></summary><div class='fam-body'>";
  return h+ms.map(function(m){return indV2(m,i);}).join("")+"</div></details>";
}
function famDos(f,i){
  var ms=DOS.ind.filter(function(m){return m.familia===f;}), c=cuenta(ms,i);
  return "<details class='fam' data-k='f:"+esc(f)+"'"+abre("f:"+f)+"><summary><span class='fn'>"+esc(f)+"</span><span class='num'>"+ms.length+" indicadores</span><span class='sp'></span><span class='chip v'>altos "+c.Xv+"/"+c.N+"</span><span class='chip c'>bajos "+c.Xc+"/"+c.N+"</span></summary><div class='fam-body'>"+ms.map(function(m){return indV2(m,i);}).join("")+"</div></details>";
}
function famV1(f,i){
  var ms=D.ind.filter(function(m){return m.familia===f;});
  var ideas={},orden=[]; ms.forEach(function(m){if(!ideas[m.idea]){ideas[m.idea]=[];orden.push(m.idea);}ideas[m.idea].push(m);});
  var cf=D.contf[f], vf=v10(D.Vf[f],i), cc=v10(D.Cf[f],i);
  var h="<details class='fam' data-k='f:"+esc(f)+"'"+abre("f:"+f)+"><summary><span class='fn'>"+esc(f)+"</span><span class='num'>"+ms.length+" indicadores</span><span class='sp'></span>"+
        "<span class='chip v'>altos "+cf.Xv[i]+"/"+cf.Nv[i]+(vf!=null?" · "+Math.round(vf):"")+"</span><span class='chip c'>bajos "+cf.Xc[i]+"/"+cf.Nc[i]+(cc!=null?" · "+Math.round(cc):"")+"</span></summary><div class='fam-body'>";
  orden.forEach(function(k){
    var g=ideas[k];
    if(g.length===1){h+=indV1(g[0],i);return;}
    var maxc=null,maxv=null; g.forEach(function(m){var c=D.c[m.id]?v10(D.c[m.id],i):null,v=D.v[m.id]?v10(D.v[m.id],i):null; if(c!=null&&(maxc==null||c>maxc))maxc=c; if(v!=null&&(maxv==null||v>maxv))maxv=v;});
    h+="<details class='idea' data-k='i:"+esc(k)+"'"+abre("i:"+k)+"><summary><span class='fn'>"+esc(D.ideas[k]||k)+"</span><span class='num'>"+g.length+" variantes</span><span class='sp'></span>"+
       "<span class='chip v'>altos máx. "+(maxv==null?"—":Math.round(maxv))+"</span><span class='chip c'>bajos máx. "+(maxc==null?"—":Math.round(maxc))+"</span></summary>"+g.map(function(m){return indV1(m,i);}).join("")+"</details>";
  });
  return h+"</div></details>";
}
function bloqueOtros(i){
  var ms=V2.otros.map(function(id){return INDX[id];}).filter(Boolean);
  var h="<details class='fam' data-k='otros'"+abre("otros")+"><summary><span class='fn'>Otros (no cuentan)</span><span class='num'>"+ms.length+" indicadores · solo informativos</span></summary><div class='fam-body'>"+ms.map(function(m){return indV1(m,i);}).join("")+"</div></details>";
  var a=v10(V2.A,i), fa=V2.fac[i]<0?null:V2.fac[i]/100;
  var tr=V2.trends.map(function(id){return INDX[id];}).filter(Boolean);
  h+="<details class='fam' data-k='trends'"+abre("trends")+"><summary><span class='fn'>Atención en Google (amplificador)</span><span class='num'>no es una familia</span><span class='sp'></span><span class='chip'>A "+(a==null?"—":Math.round(a))+"</span><span class='chip'>×"+(fa==null?"—":f1(fa,2))+"</span></summary><div class='fam-body'>"+
     "<p class='mide'>Cuánto se busca Bitcoin y las criptos en Google frente a su propia historia (media de 5 términos, 0-100). No marca zona de bajos ni de altos: alta atención aleja la barra del centro, baja atención la acerca. Factor = 1 + 0,5 × (A − 50) / 50.</p>"+tr.map(function(m){return indV1(m,i);}).join("")+"</div></details>";
  return h;
}
// v3: mapa de temperaturas + lista que se toca
function zcls(m,t){var off=t!=null&&m.unilado&&Math.abs(t-50)<0.01; return t==null?"n":(off?"m":(t>=75?"v":(t<=25?"c":"m")));}
function famsV3(i){
  var re=S.barra==="rapida"?/^Rápida/:/^Lenta/, fs=DOS.familias.filter(function(f){return re.test(f);});
  var nom=function(f){return f.replace(/^(Lenta|Rápida) · /,"");};
  $("mapaInd").innerHTML=fs.map(function(f){
    return "<div><div class='fn'>"+esc(nom(f))+"</div><div class='pista'>"+DOS.ind.filter(function(m){return m.familia===f;}).map(function(m){var t=tDe(m.id,i);if(t==null)return "";var z=zcls(m,t);
      return "<span class='pt f"+(z==="c"?"c":(z==="v"?"v":"m"))+(S.sel===m.id?" on":"")+"' data-id='"+esc(m.id)+"' style='left:"+t+"%' title='"+esc(m.nombre)+": "+Math.round(t)+"'></span>";}).join("")+"</div></div>";
  }).join("")+"<div class='eje'><span style='left:0'>0</span><span style='left:25%'>25</span><span style='left:50%'>50</span><span style='left:75%'>75</span><span>100</span></div>";
  return fs.map(function(f){
    return "<section style='margin:0 0 16px'><h2 class='seccion'>"+esc(nom(f))+"</h2><div class='lista'>"+DOS.ind.filter(function(m){return m.familia===f;}).map(function(m){
      var t=tDe(m.id,i), z=zcls(m,t), on=S.sel===m.id, off=t!=null&&z==="m"&&m.unilado&&Math.abs(t-50)<0.01, r=rawTxt(m.id,i);
      return "<button class='fila"+(on?" on":"")+"' data-id='"+esc(m.id)+"' aria-pressed='"+on+"'><span class='caja z"+z+"'>"+(t==null?"—":(off?"off":Math.round(t)))+"</span><span class='txt'><span class='nom'>"+esc(m.nombre)+"</span><span class='mide'>"+mideTxt(m)+"</span>"+
        (on?"<span class='lect'>"+esc(m.id)+(t==null?" · sin dato este día":(off?" · apagado":""))+(r?" · "+r:"")+"</span>":"")+"</span></button>";}).join("")+"</div></section>";
  }).join("");
}
function familias(){
  var i=S.i, v3=esV3();
  $("tabsBarra").hidden=!v3; $("mapaInd").hidden=!v3; $("dInfo").hidden=!v3;
  $("famSub").textContent=v3?"Los que suman en las barras. Temperatura de 0 (zona de bajos) a 100 (zona de altos). Toca uno para ver su lectura.":"Familias e indicadores de esta versión.";
  if(v3){
    var n=function(re){return deBarra(re).length;};
    $("tabL").textContent="Lenta · "+n(/^Lenta/); $("tabR").textContent="Rápida · "+n(/^Rápida/);
    $("tabL").setAttribute("aria-selected",S.barra!=="rapida"); $("tabR").setAttribute("aria-selected",S.barra==="rapida");
    $("tabL").tabIndex=S.barra!=="rapida"?0:-1; $("tabR").tabIndex=S.barra==="rapida"?0:-1; // tabulador itinerante: solo la pestaña activa entra en el orden de tabulación
    $("familias").setAttribute("role","tabpanel"); $("familias").setAttribute("aria-labelledby",S.barra==="rapida"?"tabR":"tabL");
    $("familias").innerHTML=famsV3(i);
    $("infoBody").innerHTML="<h3>Liquidez y dólar · solo se ven</h3>"+DOS.ind.filter(function(m){return m.info;}).map(function(m){return indV2(m,i);}).join("")+"<h3>Otros</h3>"+bloqueOtros(i);
  } else {
    $("familias").removeAttribute("role"); $("familias").removeAttribute("aria-labelledby");
    $("familias").innerHTML=esD()?DOS.familias.map(function(f){return famDos(f,i);}).join("")+bloqueOtros(i):es2()?V2.familias.map(function(f){return famV2(f,i);}).join("")+bloqueOtros(i):D.familias.map(function(f){return famV1(f,i);}).join("");
  }
}
function elige(id){S.sel=S.sel===id?null:id; familias();}
$("familias").addEventListener("click",function(e){var b=e.target.closest(".fila");if(b)elige(b.getAttribute("data-id"));});
$("mapaInd").addEventListener("click",function(e){var b=e.target.closest(".pt");if(b)elige(b.getAttribute("data-id"));});
function eligeBarra(b,foco){S.barra=b;S.sel=null;guarda();familias();if(foco)$(b==="rapida"?"tabR":"tabL").focus();}
$("tabL").onclick=function(){eligeBarra("lenta");};
$("tabR").onclick=function(){eligeBarra("rapida");};
// teclado de las pestañas (patrón ARIA): flechas izquierda/derecha cambian de pestaña (con vuelta), Inicio y Fin van a la primera y a la última
$("tabsBarra").addEventListener("keydown",function(e){
  var k=e.key, ir=k==="ArrowLeft"||k==="ArrowRight"?(S.barra==="rapida"?"lenta":"rapida"):(k==="Home"?"lenta":(k==="End"?"rapida":null));
  if(!ir||e.altKey||e.ctrlKey||e.metaKey) return;
  e.preventDefault(); if(ir!==S.barra) eligeBarra(ir,true);
});

// ---------- episodios ----------
function episodios(){
  var eps=(esD()?DOS.episodios:(es2()?V2.episodios.Bamp:(S.sec?D.episodios.B2:D.episodios.B))).slice().reverse();
  $("epTit").textContent="Episodios en zona · "+(esD()?"barra rápida":(es2()?"barra v2":(S.sec?"v1 por indicadores":"v1 por familias")));
  function pc(x,d){return x==null?"":" · <span class='"+(x<0?"neg":"pos")+"'>"+(x>0?"+":"")+f1(x,1)+" % a "+d+" d</span>";}
  function fila(e){var cmp=e.lado!=="venta";return "<button class='ep' data-d='"+esc(e.ini)+"'><span class='ep-m "+(cmp?"fc":"fv")+"'></span><span class='ep-t'><b>"+(cmp?"Zona de bajos":"Zona de altos")+" · "+esc(corta(e.ini))+" → "+(e.fin===D.ultimo_dia?"en curso":esc(corta(e.fin)))+"</b><span class='num' style='font-size:12px'>"+e.dias+" días · "+(cmp?"mín. ":"máx. ")+f1(e.ext)+(e.conf?" · confirmado":"")+(PUB?"":pc(e.r30,30)+pc(e.r90,90))+"</span></span><span class='ep-p'>"+(PUB||e.precio==null?"":e.precio.toLocaleString("es-ES")+" $")+"</span></button>";}
  var h=eps.slice(0,6).map(fila).join("");
  if(eps.length>6) h+="<details class='ep-mas' data-k='m:eps'"+abre("m:eps")+"><summary>Ver los "+(eps.length-6)+" anteriores</summary>"+eps.slice(6).map(fila).join("")+"</details>";
  if(!eps.length) h="<p class='num' style='padding:12px 14px;margin:0'>Ningún episodio desde "+esc(D.inicio.slice(0,4))+".</p>";
  var nc=eps.filter(function(e){return e.lado==="compra";}).length;
  $("episodios").innerHTML=h;
  $("epNota").style.display= nc?"none":"block"; $("epNota").textContent= nc? "" : "Con esta barra no hay ningún episodio de zona de bajos desde "+D.inicio.slice(0,4)+": no ha bajado de 25.";
}
$("episodios").addEventListener("click",function(e){var b=e.target.closest(".ep");if(b){irA(idxDe(b.getAttribute("data-d")));irPan("hoy");}});

// ---------- fuentes y ajustes ----------
function fuentes(){
  var mal=D.fuentes.filter(function(f){return f.estado!=="ok";}).length;
  $("fuentesRes").textContent=D.fuentes.length+" fuentes · "+(mal?mal+" con aviso":"todas al día");
  var h="<p class='pie' style='margin:0 0 6px'>Actualizado: "+esc(D.generado)+" · último día completo: "+esc(D.ultimo_dia)+". Si una fuente falla se usa su último dato guardado (los arrastres duran como máximo 3 días).</p><div class='tw'><table class='src'><tr><th>Fuente</th><th>Último dato</th><th>Estado</th><th>Indicadores</th></tr>";
  D.fuentes.forEach(function(f){h+="<tr><td>"+esc(f.nombre)+"</td><td>"+(f.ultimo?esc(f.ultimo):"—")+"</td><td>"+(f.estado==="ok"?"ok":"<span class='chip warn'>"+esc(f.estado)+"</span> "+esc(f.aviso))+"</td><td>"+esc(f.deps)+"</td></tr>";});
  $("fuentes").innerHTML=h+"</table></div>";
}
function como(){
  var h="<ul>"+
   "<li>Cada indicador se compara con <b>su propia historia de los últimos 4 años</b> (sin mirar al futuro). Su temperatura va de 0 (zona de bajos) a 100 (zona de altos); 50 es neutro.</li>";
  if(V3){h+="<li><b>Dos barras v3:</b> la <b>lenta</b> busca techos y suelos de ciclo (valoración on-chain, caída desde el máximo, media de 200 semanas, Mayer, RSI semanal, S&P 500, dólar invertido y atención en Google como un indicador más); la zona de bajos se atenúa si la caída es menor del 45 % y la de altos si el Mayer no está alto; la barra se mueve con la fuerza de la señal. La <b>rápida</b> busca retrocesos (RSI, EMA50, Fear & Greed, funding, ratio largo/corto…), con un empujón de ±5 de los francotiradores; en mercado bajista la señal de zona de bajos se atenúa (necesita ≤ 10 para llegar a zona) y se marca «rebote». Liquidez y dólar (menos L04) se ven pero no suman. Las anteriores siguen en Más › Versiones antiguas.</li>";}
  if(DOSA){h+="<li><b>Rápida:</b> la v2 con más indicadores (cambios a 7 y 30 días de RSI, Fear & Greed y funding), pesos 3, 2 o 1 según cómo fueron en 2018–2021 y la mediana en lugar de la media, reescalada con su propia historia. Sin suavizar.</li><li><b>Lenta:</b> la v2 reescalada, con media de 3 días.</li><li><b>Confirmado:</b> las dos en la misma zona ese día. <b>Tendencia:</b> cuánto ha cambiado la rápida en 7 y 30 días.</li>";}
  if(V2){h+="<li><b>v2:</b> cada familia pesa lo mismo (Liquidez/dólar, la mitad) y vale la media de sus indicadores. Los avisos y los indicadores de un solo lado solo cuentan los días que están encendidos. La barra es la media de las familias. La atención en Google la amplifica o la apaga (factor = 1 + 0,5 × (A − 50) / 50); el círculo marca la barra sin amplificar.</li>";}
  h+="<li><b>v1:</b> barra por familias (B = 50 + (V − C) / 2) o por indicadores, con todos los indicadores de la primera versión. Se conserva para el registro en papel.</li>"+
   "<li>Zonas: ≤ 25 zona de bajos, ≥ 75 zona de altos. Los datos de días pasados usan las fechas de publicación de entonces, pero las cifras de FRED y DefiLlama son las actuales y Google Trends se reescala al bajarse.</li></ul>";
  $("comoTxt").innerHTML=h;
}
function ajustes(){
  var OP=[["v3","Dos barras v3",!!V3],["dos","Dos barras (anterior)",!!DOSA],["v2","v2",!!V2],["v1","v1",true]].filter(function(o){return o[2];});
  $("optVer").innerHTML=OP.map(function(o){var on=S.ver===o[0];return "<button data-v='"+o[0]+"' aria-pressed='"+on+"' class='"+(on?"on":"")+"'>"+o[1]+"</button>";}).join("");
  Array.prototype.forEach.call($("optVer").querySelectorAll("button"),function(b){b.onclick=function(){S.ver=b.getAttribute("data-v");S.sel=null;guarda();todo();};});
  $("verRes").textContent="En uso: "+OP.filter(function(o){return o[0]===S.ver;})[0][1];
  $("swSecL").style.display=S.ver==="v1"?"flex":"none"; $("swSec").checked=S.sec;
  $("verTxt").textContent=esV3()?"":(S.ver==="dos"?"dos barras":(es2()?"v2":"v1")); $("verTxt").style.display=esV3()?"none":"";
}
$("swSec").onchange=function(){S.sec=this.checked;guarda();todo();};

// ---------- gráfico ----------
function rangos(){
  $("rangos").innerHTML=RANGOS.map(function(r,k){return "<button data-k='"+k+"' aria-pressed='"+(S.rango===k)+"'>"+r[0]+"</button>";}).join("");
  Array.prototype.forEach.call($("rangos").querySelectorAll("button"),function(b){b.onclick=function(){S.rango=+b.getAttribute("data-k");guarda();rangos();grafico();};});
  var L=function(c,t){return "<span><i style='background:var("+c+")'></i>"+t+"</span>";};
  $("leyG").innerHTML=(esD()?L("--acento","Lenta")+L("--ink","Rápida"):L(es2()?"--ink":"--mut","Barra"))+(PUB?"":L("--mut","Precio BTC (log)"))+(esV3()&&D.golden?L("--aviso","Golden de bajos"):"");
}
var G={x0:0,x1:1,L:44,R:8,T:6,H:360,hp:0,hb:0,yb:0};
function css(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim();}
function trayecto(){
  var card=$("trayCard"); if(!esD()||!HIST){card.hidden=true;return;}
  var pts=[]; for(var j=11;j>=0;j--){var k=S.i-7*j; if(k<0)continue; var r=v10(DOS.rapida,k), l=v10(DOS.lenta,k); if(r!=null&&l!=null)pts.push([r,l,k]);}
  if(!pts.length){card.hidden=true;return;}
  card.hidden=false;
  var celdas=[["soft",""],["venta-bg",""],["venta-s","ZONA DE ALTOS"],["compra-bg",""],["bg",""],["venta-bg",""],["compra-s","ZONA DE BAJOS"],["compra-bg",""],["soft",""]];
  var h=celdas.map(function(c,n){return "<div style='background:var(--"+c[0]+");"+(n===2?"color:var(--venta);text-align:right":(n===6?"color:var(--compra)":""))+"' aria-hidden='true'>"+c[1]+"</div>";}).join("");
  h+="<svg viewBox='0 0 100 100' preserveAspectRatio='none' aria-hidden='true'><path d='"+pts.map(function(p,n){return (n?"L":"M")+p[0].toFixed(2)+" "+(100-p[1]).toFixed(2);}).join("")+"'/></svg>";
  pts.forEach(function(p,n){var ult=n===pts.length-1,s=ult?16:6+n*0.4;h+="<span class='p"+(ult?" hoy":"")+"' aria-hidden='true' style='left:"+p[0]+"%;top:"+(100-p[1])+"%;"+(ult?"":"width:"+s+"px;height:"+s+"px;opacity:"+(0.2+n*0.06).toFixed(2))+"'></span>";});
  var u=pts[pts.length-1]; h+="<span class='et' aria-hidden='true' style='left:"+u[0]+"%;top:"+(100-u[1])+"%'>"+(S.i===ULT?"hoy":esc(corta(iso(S.i))))+"</span>";
  $("tray").innerHTML=h;
  $("tray").setAttribute("aria-label","Rápida "+f1(u[0],1)+" y lenta "+f1(u[1],1)+" el "+larga(iso(S.i))+"; hace "+(pts.length-1)+" semanas: rápida "+f1(pts[0][0],0)+" y lenta "+f1(pts[0][1],0)+".");
}
function grafico(){
  if(!HIST){if(!histErr) $("grafNota").textContent="Cargando el histórico…"; return;}
  trayecto();
  var cv=$("grafico"), W=cv.clientWidth; if(!W) return; // pantalla oculta: se dibuja al abrirla
  G.H=esD()?420:320;
  var dpr=window.devicePixelRatio||1, H=G.H, ht=esD()?90:0;
  cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr); cv.style.height=H+"px";
  var c=cv.getContext("2d"); c.setTransform(dpr,0,0,dpr,0,0); c.clearRect(0,0,W,H);
  var n=RANGOS[S.rango][1], a=n?Math.max(0,ULT-n):0, b=ULT; G.x0=a; G.x1=b; G.W=W;
  var L=G.L,R=G.R,T=G.T, hp=PUB?0:Math.round((H-T-28-ht)*0.45), gap=PUB?0:18, hb=H-T-hp-gap-18-ht-(ht?14:0); G.hp=hp; G.hb=hb; G.yb=T+hp+gap;
  var X=function(k){return L+(k-a)/Math.max(1,b-a)*(W-L-R);};
  var mn=Infinity,mx=0; if(!PUB) for(var k=a;k<=b;k++){var p=D.px[k]; if(p>0){mn=Math.min(mn,p);mx=Math.max(mx,p);}}
  if(PUB){mn=1;mx=2;}
  var lmn=Math.log(mn*0.9), lmx=Math.log(mx*1.1), YP=function(p){return T+hp-(Math.log(p)-lmn)/(lmx-lmn)*hp;}, YB=function(v){return G.yb+hb-(v/100)*hb;};
  var ink=css("--ink"),mut=css("--mut"),line=css("--line"),cc=css("--compra-f"),cv_=css("--venta-f");
  c.font="11px system-ui,sans-serif"; c.textAlign="right"; c.fillStyle=mut; c.strokeStyle=line; c.lineWidth=1;
  if(!PUB)[1000,3000,10000,30000,100000,300000].forEach(function(p){if(p>=mn*0.9&&p<=mx*1.1){var y=Math.round(YP(p))+.5;c.beginPath();c.moveTo(L,y);c.lineTo(W-R,y);c.stroke();c.fillText(p>=1000?(p/1000)+"k":p,L-4,y+4);}});
  c.fillStyle=css("--compra-s"); c.fillRect(L,YB(25),W-L-R,YB(0)-YB(25)); c.fillStyle=css("--venta-s"); c.fillRect(L,YB(100),W-L-R,YB(75)-YB(100));
  var ge=esV3()&&D.golden&&D.golden.estado; // golden de bajos: franja dorada los días encendida (más marcada si reforzada)
  if(ge){var gd=(W-L-R)/Math.max(1,b-a), gy=PUB?G.yb:T, g0=-1; c.fillStyle=css("--aviso"); for(var kg=a;kg<=b+1;kg++){var gv=kg<=b&&ge[kg]>0?ge[kg]:0; if(g0>=0&&gv!==ge[g0]){c.globalAlpha=ge[g0]===2?.45:.25; var gx0=X(g0)-gd/2; c.fillRect(gx0,gy,Math.max(1.5,X(kg-1)+gd/2-gx0),G.yb+hb-gy); g0=-1;} if(gv&&g0<0) g0=kg;} c.globalAlpha=1;} // tramos seguidos en un solo rectángulo, para no tapar el precio
  c.strokeStyle=line; [0,25,50,75,100].forEach(function(v){var y=Math.round(YB(v))+.5;c.beginPath();c.moveTo(L,y);c.lineTo(W-R,y);c.stroke();c.fillStyle=mut;c.fillText(v,L-4,y+4);});
  c.textAlign="center"; var y0=+iso(a).slice(0,4), y1=+iso(b).slice(0,4);
  for(var y=y0+1;y<=y1;y++){var k2=idxDe(y+"-01-01"); if(k2>=a&&k2<=b){var x=Math.round(X(k2))+.5; c.strokeStyle=line;c.beginPath();c.moveTo(x,T);c.lineTo(x,G.yb+hb);c.stroke(); if((y1-y0<6)||y%2===0){c.fillStyle=mut;c.fillText(y,x,H-4);}}}
  c.strokeStyle=mut; c.lineWidth=1.3; c.beginPath(); var ini=false;
  if(!PUB){for(var k=a;k<=b;k++){var p=D.px[k]; if(p<=0)continue; var x=X(k),y=YP(p); if(!ini){c.moveTo(x,y);ini=true;}else c.lineTo(x,y);} c.stroke();}
  var arr=arrBarra();
  if(es2()){ // barra sin amplificar, fina y punteada
    c.strokeStyle=mut; c.globalAlpha=.55; c.lineWidth=1; c.setLineDash([3,3]); c.beginPath(); ini=false;
    for(var k=a;k<=b;k++){var v0=V2.B[k]; if(v0<0){ini=false;continue;} var x0=X(k),y0_=YB(v0/10); if(!ini){c.moveTo(x0,y0_);ini=true;}else c.lineTo(x0,y0_);} c.stroke(); c.setLineDash([]); c.globalAlpha=1;
  }
  if(esD()){ // lenta, en color de acento, bajo la rápida
    c.strokeStyle=css("--acento"); c.lineWidth=1.8; c.beginPath(); ini=false;
    for(var k=a;k<=b;k++){var vl=DOS.lenta[k]; if(vl<0){ini=false;continue;} var xl=X(k),yl=YB(vl/10); if(!ini){c.moveTo(xl,yl);ini=true;}else c.lineTo(xl,yl);} c.stroke();
    // tendencia de la rápida: cambio a 7 y 30 días, panel propio
    var yt0=G.yb+hb+14, YT=function(x){return yt0+ht/2-(x/100)*(ht/2);};
    c.strokeStyle=line; c.lineWidth=1; [100,0,-100].forEach(function(x){var yy=Math.round(YT(x))+.5;c.beginPath();c.moveTo(L,yy);c.lineTo(W-R,yy);c.stroke();c.fillStyle=mut;c.textAlign="right";c.fillText(x>0?"+"+x:x,L-4,yy+4);});
    [[DOS.t30,mut,1],[DOS.t7,ink,1.2]].forEach(function(o){c.strokeStyle=o[1];c.lineWidth=o[2];c.beginPath();var on=false;for(var k=a;k<=b;k++){var q=o[0][k];if(q==null){on=false;continue;}var xx=X(k),yy=YT(q/10);if(!on){c.moveTo(xx,yy);on=true;}else c.lineTo(xx,yy);}c.stroke();});
    c.textAlign="left"; c.fillStyle=mut; c.fillText("Tendencia de la rápida: 7 días (oscura), 30 días (gris)",L+4,yt0+11);
  }
  c.lineWidth=esD()?1:1.4; c.strokeStyle=(es2()||esD())?ink:mut; c.beginPath(); ini=false;
  for(var k=a;k<=b;k++){var v=arr[k]; if(v<0){ini=false;continue;} var x=X(k),y=YB(v/10); if(!ini){c.moveTo(x,y);ini=true;}else c.lineTo(x,y);} c.stroke();
  for(var k=a;k<=b;k++){var v=arr[k]; if(v<0)continue; v/=10; if(v>=75||v<=25){var col=v>=75?cv_:cc; c.fillStyle=col; var x=X(k); c.fillRect(x-.7,YB(v)-1,1.6,2.6); if(!PUB&&D.px[k]>0&&(!esD()||Math.abs(DOS.conf[k])===1)){c.beginPath();c.arc(x,YP(D.px[k]),2.1,0,6.3);c.fill();}}}
  var xs=X(S.i); c.strokeStyle=css("--acento"); c.lineWidth=1.5; c.beginPath(); c.moveTo(xs,T); c.lineTo(xs,G.yb+hb+(ht?14+ht:0)); c.stroke();
  c.fillStyle=css("--acento"); if(!PUB&&D.px[S.i]>0){c.beginPath();c.arc(xs,YP(D.px[S.i]),4,0,6.3);c.fill();}
  var bv=barra(S.i); if(bv!=null){c.beginPath();c.arc(xs,YB(bv),4,0,6.3);c.fill();}
  $("grafNota").textContent=notaGraf();
  graficoF();
}
function notaGraf(){
  var zon=esD()?"los puntos marcan los días confirmados":"los puntos marcan los días en zona";
  var gol=esV3()&&D.golden?" Las franjas doradas son los días con la golden de bajos encendida.":"";
  return (PUB?"La barra de 0 a 100 con las bandas ≤ 25 (zona de bajos) y ≥ 75 (zona de altos). La línea azul vertical es el día consultado."
    :"Arriba, precio de BTC (Bitstamp, log); "+zon+". Abajo, la barra de 0 a 100 con las bandas ≤ 25 (zona de bajos) y ≥ 75 (zona de altos). La línea azul vertical es el día consultado.")+gol;
}
function gx(ev){var cv=$("grafico"),r=cv.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width*G.W;var k=Math.round(G.x0+(x-G.L)/(G.W-G.L-G.R)*(G.x1-G.x0));return Math.max(0,Math.min(ULT,k));}
(function(){var drag=false,cv=$("grafico");
  cv.addEventListener("pointerdown",function(e){if(!HIST)return;drag=true;try{cv.setPointerCapture(e.pointerId);}catch(x){} irA(gx(e),true);});
  cv.addEventListener("pointermove",function(e){if(drag)irA(gx(e),true);});
  cv.addEventListener("pointerup",function(){drag=false;});cv.addEventListener("pointercancel",function(){drag=false;});})();

// ---------- pantallas ----------
var PANT={hoy:"sHoy",ind:"sInd",his:"sHis",mas:"sMas"};
function irPan(p){
  S.pan=p; guarda();
  Object.keys(PANT).forEach(function(k){$(PANT[k]).hidden=k!==p;});
  Array.prototype.forEach.call(document.querySelectorAll(".tabbar button"),function(b){if(b.getAttribute("data-pan")===p)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
  window.scrollTo(0,0);
  if(p==="his") conHist(grafico);
}
function abreBloque(k){var d=k&&document.querySelector(".mas>details[data-k='"+k+"']"); if(d){d.open=true;d.querySelector("summary").focus();}}
document.addEventListener("click",function(e){var b=e.target.closest("[data-pan]");if(b){irPan(b.getAttribute("data-pan"));abreBloque(b.getAttribute("data-abre"));return;} if(e.target.id==="volver")irA(ULT);});
document.addEventListener("toggle",function(e){var d=e.target,k=d&&d.getAttribute&&d.getAttribute("data-k");if(k){S.abiertos[k]=d.open?1:0;guarda();if(k==="m:freldi"&&d.open){graficoF();vistaFtabla();}}},true);
Array.prototype.forEach.call(document.querySelectorAll(".mas>details[data-k]"),function(d){d.open=!!S.abiertos[d.getAttribute("data-k")];});

// ---------- navegación por días ----------
function irA(i,suave){if(!HIST){conHist(function(){irA(i,suave);grafico();});return;} S.i=Math.max(0,Math.min(ULT,i)); if(suave){principal();derivados();golden();franco();familias();cabFecha();grafico();vistaF();}else todo();}
function cabFecha(){
  var s=iso(S.i); $("fecha").value=s; $("fecha").min=D.inicio; $("fecha").max=D.ultimo_dia;
  $("fechaTxt").textContent=larga(s); $("fechaCorta").textContent=corta(s);
  $("histNota").textContent= S.i===ULT ? "Último día completo. Cálculo causal: solo usa datos publicados hasta ese día." :
    "Así estaba el termómetro el "+larga(s)+" (solo datos publicados hasta ese día).";
  $("prev").disabled=S.i<=0; $("next").disabled=S.i>=ULT;
}
function todo(){
  selDos();
  if(PUB) $("epPrecio").textContent="";
  if(PUB) document.title="Termómetro BTC (pública)";
  ajustes();como();cabFecha();principal();derivados();golden();franco();familias();episodios();fuentes();avisos();rangos();vistaF();grafico();$("pie").textContent="Datos generados "+D.generado+".";}
// ---------- arranque, eventos globales y service worker ----------
$("prev").onclick=function(){irA(S.i-1);};$("next").onclick=function(){irA(S.i+1);};$("hoy").onclick=function(){irA(ULT);};
$("fecha").onchange=function(){if(this.value){irA(idxDe(this.value));}};
$("fechaBtn").onclick=function(){var p=$("fechaPanel"),ab=p.hidden;p.hidden=!ab;this.setAttribute("aria-expanded",ab);if(ab)$("fecha").focus();};
document.addEventListener("keydown",function(e){if(e.target&&/INPUT|TEXTAREA/.test(e.target.tagName)&&e.target.type!=="checkbox")return;if(e.target&&e.target.getAttribute&&e.target.getAttribute("role")==="tab")return;if(e.key==="ArrowLeft")irA(S.i-1);else if(e.key==="ArrowRight")irA(S.i+1);});
window.addEventListener("resize",function(){grafico();});
$("tema").onclick=function(){var r=document.documentElement,oscuro=(r.getAttribute("data-theme")||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"))==="dark";r.setAttribute("data-theme",oscuro?"light":"dark");try{localStorage.setItem("termo_tema",oscuro?"light":"dark");}catch(e){} grafico();};
try{var th=localStorage.getItem("termo_tema"); if(th==="light"||th==="dark") document.documentElement.setAttribute("data-theme",th);}catch(e){}
try{todo();avisoRed();cargaProv();irPan(S.pan);}catch(e){ // datos con una forma que la página no espera
  if(window.console)console.error(e); falloDatos(e&&e.message);
}
window.addEventListener("online",avisoRed); window.addEventListener("offline",avisoRed);
(function(){var cv=$("grafico"),pide=function(){conHist(grafico);};
  if("IntersectionObserver" in window){var o=new IntersectionObserver(function(es){if(es[0].isIntersecting){o.disconnect();pide();}},{rootMargin:"200px"});o.observe(cv);} else pide();})();
if(PUB&&"serviceWorker" in navigator&&/^http/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(function(){});
})();
