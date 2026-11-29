"use strict";

function crearRadarMeteorologico(panel) {
 const tiles=panel.querySelector(".map-radar-tiles");
 const caption=panel.querySelector(".map-radar-caption");
 const coverage=panel.querySelector(".map-radar-coverage");
 const image=panel.querySelector(".map-radar-image");
 const status=panel.querySelector(".map-radar-status");
 const timeline=panel.querySelector("input");
 const weatherTime=new Intl.DateTimeFormat("es-ES",{timeStyle:"short"});
 const zoom=7, grid=2**zoom, refreshInterval=5*60*1000;
 let center, viewKey, frameData, loadedAt=0, timer, visible=false, revision=0;
 let basemapKey, coverageKey, hasCoverage=null;
 let loading;

 function setCircuit(circuit) {
  const points=circuit?.points??[];
  const [west,south,east,north]=points.reduce(([minX,minY,maxX,maxY],[lon,lat])=>[
   Math.min(minX,lon),Math.min(minY,lat),Math.max(maxX,lon),Math.max(maxY,lat)
  ],[Infinity,Infinity,-Infinity,-Infinity]);
  const lat=(south+north)/2, lon=(west+east)/2;
  const next=Number.isFinite(lat)&&Number.isFinite(lon)?{lat,lon}:null;
  const key=next && [lat.toFixed(4),lon.toFixed(4)].join("/");
  if (key!==viewKey) {
   center=next;
   viewKey=key;
   revision++;
   image.hidden=true;
   coverage.hidden=true;
   coverage.removeAttribute("src");
   coverageKey=null;
   timeline.hidden=true;
   if (visible && center) void refresh();
  }
  caption.textContent=circuit?.name??"";
  return Boolean(center);
 }

 function drawBasemap() {
  if (basemapKey===viewKey) return;
  basemapKey=viewKey;
  const x=grid*(center.lon+180)/360-.5;
  const latitude=Math.max(-85.0511,Math.min(85.0511,center.lat))*Math.PI/180;
  const y=grid*(1-Math.asinh(Math.tan(latitude))/Math.PI)/2-.5;
  const baseX=Math.floor(x), baseY=Math.floor(y);
  const images=[];
  for (const dx of [0,1]) {
   for (const dy of [0,1]) {
    const tileY=baseY+dy;
    if (tileY<0 || tileY>=grid) continue;
    const tile=document.createElement("img");
    tile.alt="";
    tile.draggable=false;
    tile.style.left=((baseX+dx-x)*100)+"%";
    tile.style.top=((tileY-y)*100)+"%";
    tile.src="https://tile.openstreetmap.org/"+zoom+"/"+((baseX+dx+grid)%grid)+"/"+tileY+".png";
    images.push(tile);
   }
  }
  tiles.replaceChildren(...images);
 }

 async function radarFrames() {
  if (frameData && Date.now()-loadedAt<refreshInterval) return frameData;
  loading??=fetch("https://api.rainviewer.com/public/weather-maps.json",{signal:AbortSignal.timeout(10000)})
   .then(async response=>{
    if (!response.ok) throw Error("Radar no disponible");
    const data=await response.json();
    const frames=(data.radar?.past??[]).filter(frame=>Number.isFinite(frame.time)&&/^\/v2\/radar\/[a-z0-9]+$/i.test(frame.path));
    if (data.host!=="https://tilecache.rainviewer.com" || !frames.length) throw Error("Radar sin imágenes");
    frameData={host:data.host,frames};
    loadedAt=Date.now();
    return frameData;
   }).finally(()=>{loading=null;});
  return loading;
 }

 function updateStatus() {
  const frame=frameData?.frames[Number(timeline.value)];
  if (!frame || !visible) return;
  const time=weatherTime.format(frame.time*1000);
  const label=hasCoverage===false?"Sin cobertura de radar en el circuito":
   hasCoverage===true?"Imagen de radar de las "+time:"Imagen de las "+time+" · Cobertura sin confirmar";
  status.textContent=label;
  timeline.setAttribute("aria-valuetext",time);
 }

 function showFrame() {
  if (!visible || !center || !frameData) return;
  const frame=frameData.frames[Number(timeline.value)];
  if (!frame) return;
  const url=frameData.host+frame.path+"/256/"+zoom+"/"+viewKey+"/2/1_0.png";
  if (image.getAttribute("src")!==url) {
   image.hidden=true;
   image.src=url;
  }
  updateStatus();
 }

 image.onload=()=>{image.hidden=!visible;};
 image.onerror=()=>{
  image.hidden=true;
  if (visible) status.textContent="La imagen de radar no se pudo cargar.";
 };
 coverage.onload=()=>{
  const sample=document.createElement("canvas");
  sample.width=sample.height=1;
  const ctx=sample.getContext("2d");
  if (!ctx) return;
  try {
   ctx.drawImage(coverage,Math.floor(coverage.naturalWidth/2),Math.floor(coverage.naturalHeight/2),1,1,0,0,1,1);
   hasCoverage=ctx.getImageData(0,0,1,1).data[3]<128;
  } catch {hasCoverage=null;}
  updateStatus();
 };
 coverage.onerror=()=>{coverage.hidden=true;hasCoverage=null;updateStatus();};
 timeline.oninput=showFrame;

 async function refresh() {
  if (!visible || !center) return;
  const requested=revision;
  drawBasemap();
  if (!frameData || coverageKey!==viewKey) status.textContent="Cargando radar…";
  try {
   const previousTime=frameData?.frames[Number(timeline.value)]?.time;
   const followsLatest=!frameData || coverageKey!==viewKey || Number(timeline.value)===frameData.frames.length-1;
   const {host,frames}=await radarFrames();
   if (requested!==revision || !visible) return;
   if (coverageKey!==viewKey) {
    coverageKey=viewKey;
    hasCoverage=null;
    coverage.hidden=false;
    coverage.src=host+"/v2/coverage/0/256/"+zoom+"/"+viewKey+"/0/0_0.png";
   }
   timeline.max=String(frames.length-1);
   const selected=frames.findIndex(frame=>frame.time===previousTime);
   timeline.value=String(followsLatest || selected<0 ? frames.length-1 : selected);
   timeline.hidden=frames.length<2;
   showFrame();
  } catch {
   if (requested!==revision || !visible) return;
   timeline.hidden=true;
   image.hidden=true;
   status.textContent="El radar no está disponible. Vuelve a abrirlo para reintentar.";
  }
 }

 function setVisible(next) {
  if (next===visible) return;
  visible=next;
  revision++;
  if (visible) {
   void refresh();
   timer=setInterval(refresh,refreshInterval);
  } else clearInterval(timer);
 }

 return {setCircuit,setVisible};
}
