"use strict";

function crearTorreCarrera(mapPanel,towerToggle) {
 const towerHome=document.querySelector("main");
 const viewport=mapPanel.querySelector("#map3DViewport");
 const towerStage=document.createElement("div");
 towerStage.className="map3d-stage";
 const canvas=document.createElement("div");
 canvas.className="map3d-canvas";
 viewport.before(towerStage);
 const sidebar=document.createElement("div");
 sidebar.className="map3d-side";
 sidebar.hidden=true;
 towerStage.append(canvas,sidebar);
 canvas.append(viewport);

 const towerToolbar=document.createElement("button");
 towerToolbar.id="mapRaceTowerToggle";
 towerToolbar.type="button";
 towerToolbar.textContent="Torre de carrera";
 towerToolbar.setAttribute("aria-controls","raceTower");
 const radarButton=document.createElement("button");
 radarButton.type="button";
 radarButton.textContent="Radar meteorológico";
 radarButton.disabled=true;
 radarButton.setAttribute("aria-controls","mapWeatherRadar");
 radarButton.setAttribute("aria-expanded","false");
 mapPanel.querySelector("#map3DFullscreen").after(towerToolbar,radarButton);
 sidebar.insertAdjacentHTML("beforeend",`<section class="map-weather-radar" id="mapWeatherRadar" aria-labelledby="mapRadarTitle" hidden>
  <h2 id="mapRadarTitle">Radar de lluvia</h2>
  <p class="map-radar-caption"></p>
  <iframe title="Radar de lluvia de Windy centrado en el circuito" allow="geolocation 'none'" referrerpolicy="strict-origin-when-cross-origin"></iframe>
  <a target="_blank" rel="noopener noreferrer">Abrir radar en Windy ↗</a>
 </section>`);
 const radar=sidebar.querySelector("#mapWeatherRadar");
 const radarCaption=radar.querySelector(".map-radar-caption");
 const radarFrame=radar.querySelector("iframe");
 const radarLink=radar.querySelector("a");
 towerHome.insertAdjacentHTML("beforeend",`<section class="race-tower" id="raceTower" aria-labelledby="raceTowerTitle" hidden>
 <div class="race-tower-head">
 <h2 id="raceTowerTitle"><span class="race-tower-docked-title" hidden>Torre de carrera</span><button id="moveRaceTower" type="button" aria-label="Mover torre de carrera con las flechas" title="Arrastra para mover o usa las flechas">Torre de carrera <span aria-hidden="true">✥</span></button></h2>
 <button id="closeRaceTower" type="button" aria-label="Cerrar torre de carrera">×</button>
 </div>
 <p id="raceTowerStatus" class="race-tower-status"></p>
 <ol id="raceTowerRows" aria-label="Posiciones de carrera"></ol>
 </section>`);
 const tower=towerHome.querySelector("#raceTower");
 const towerHandle=tower.querySelector("#moveRaceTower");
 const closeButton=tower.querySelector("#closeRaceTower");
 const dockedTitle=tower.querySelector(".race-tower-docked-title");
 const towerStatus=tower.querySelector("#raceTowerStatus");
 const towerRows=tower.querySelector("#raceTowerRows");
 let towerAvailable=false, floatingTowerOpen=false, mapTowerOpen=true, fullscreenTowerOpen=false;
 let towerDrag;
 let radarOpen=false, radarUrl="";

 function syncRaceTower() {
  const docked=!mapPanel.hidden;
  const fullscreen=docked && document.fullscreenElement===mapPanel;
  const parent=docked?sidebar:towerHome;
  if (tower.parentElement!==parent) {
   if (docked) sidebar.prepend(tower);
   else towerHome.append(tower);
  }
  tower.hidden=!towerAvailable || !(fullscreen?fullscreenTowerOpen:docked?mapTowerOpen:floatingTowerOpen);
  if (towerToggle) towerToggle.hidden=!towerAvailable || docked;
  towerToolbar.hidden=!towerAvailable || !docked;
  towerToggle?.setAttribute("aria-expanded",String(!docked && !tower.hidden));
  towerToolbar.setAttribute("aria-expanded",String(docked && !tower.hidden));
  towerHandle.hidden=docked;
  dockedTitle.hidden=!docked;
  if (!docked) radarOpen=false;
  syncRadar();
  fitRaceTower();
 }

 function syncRadar() {
  const open=!mapPanel.hidden && radarOpen && Boolean(radarUrl);
  radarButton.disabled=!radarUrl;
  radarButton.setAttribute("aria-expanded",String(open));
  radar.hidden=!open;
  sidebar.hidden=radar.hidden && (tower.parentElement!==sidebar || tower.hidden);
  if (open && radarFrame.getAttribute("src")!==radarUrl) radarFrame.src=radarUrl;
  if (!open && radarFrame.hasAttribute("src")) radarFrame.removeAttribute("src");
 }

 function setCircuit(circuit) {
  const points=circuit?.points??[];
  if (!points.length) {
   radarUrl="";
   syncRadar();
   return;
  }
  // Center on the circuit, using the same GeoJSON coordinates as the 3D map.
  const [west,south,east,north]=points.reduce(([minX,minY,maxX,maxY],[lon,lat])=>[
   Math.min(minX,lon),Math.min(minY,lat),Math.max(maxX,lon),Math.max(maxY,lat)
  ],[Infinity,Infinity,-Infinity,-Infinity]);
  const lat=((south+north)/2).toFixed(4), lon=((west+east)/2).toFixed(4);
  const options=new URLSearchParams({
   type:"map",location:"coordinates",zoom:"8",overlay:"radar",product:"radar",
   marker:"true",message:"false",metricTemp:"°C",metricRain:"mm",lat,lon
  });
  radarUrl="https://embed.windy.com/embed.html?"+options;
  radarCaption.textContent=[circuit.name,"Observación actual"].filter(Boolean).join(" · ");
  radarLink.href=radarUrl;
  syncRadar();
 }

 radarButton.onclick=()=>{
  radarOpen=!radarOpen;
  syncRadar();
 };

 function positionRaceTower(x,y) {
  const maxX=document.documentElement.clientWidth-tower.offsetWidth;
  const maxY=document.documentElement.clientHeight-tower.offsetHeight;
  tower.style.setProperty("--tower-right","auto");
  tower.style.setProperty("--tower-left",Math.max(0,Math.min(x,maxX))+"px");
  tower.style.setProperty("--tower-top",Math.max(0,Math.min(y,maxY))+"px");
 }

 function fitRaceTower() {
  if (tower.hidden || !mapPanel.hidden || !tower.style.getPropertyValue("--tower-left")) return;
  positionRaceTower(tower.offsetLeft,tower.offsetTop);
 }

 if (towerToggle) towerToggle.onclick=()=>{
  floatingTowerOpen=!floatingTowerOpen;
  syncRaceTower();
  if (!tower.hidden) towerHandle.focus();
 };
 towerToolbar.onclick=()=>{
  if (document.fullscreenElement===mapPanel) fullscreenTowerOpen=!fullscreenTowerOpen;
  else mapTowerOpen=!mapTowerOpen;
  syncRaceTower();
 };
 closeButton.onclick=()=>{
  if (mapPanel.hidden) towerToggle?.click();
  else towerToolbar.click();
  (mapPanel.hidden?towerToggle:towerToolbar)?.focus();
 };
 document.addEventListener("fullscreenchange",()=>{
  fullscreenTowerOpen=false;
  syncRaceTower();
 });
 towerHandle.onpointerdown=event=>{
  if (!event.isPrimary || event.button!==0) return;
  towerDrag={x:event.clientX-tower.offsetLeft,y:event.clientY-tower.offsetTop};
  towerHandle.setPointerCapture(event.pointerId);
 };
 towerHandle.onpointermove=event=>{
  if (!towerDrag || !towerHandle.hasPointerCapture(event.pointerId)) return;
  positionRaceTower(event.clientX-towerDrag.x,event.clientY-towerDrag.y);
 };
 towerHandle.onlostpointercapture=()=>{towerDrag=null;};
 towerHandle.onkeydown=event=>{
  const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if (!offset) return;
  event.preventDefault();
  positionRaceTower(tower.offsetLeft+offset[0]*20,tower.offsetTop+offset[1]*20);
 };
 tower.onkeydown=event=>{
  if (event.key==="Escape") closeButton.click();
 };
 window.addEventListener("resize",fitRaceTower);

 function render(message,rows=[]) {
  if (!towerAvailable) {
   towerAvailable=true;
   syncRaceTower();
  }
  setStatus(message);
  towerRows.replaceChildren(...rows.map(row=>{
   const item=document.createElement("li");
   const position=document.createElement("span");
   const name=document.createElement("span");
   const color=String(row.color??"").replace(/^#/,"");
   if (/^[a-f\d]{6}$/i.test(color??"")) item.style.setProperty("--team","#"+color);
   position.textContent=row.position??"—";
   name.textContent=row.name??"—";
   item.append(position,name);
   return item;
  }));
  fitRaceTower();
 }

 function setStatus(message) {
  towerStatus.textContent=message;
  fitRaceTower();
 }

 function clear() {
  towerAvailable=floatingTowerOpen=fullscreenTowerOpen=false;
  towerRows.replaceChildren();
  syncRaceTower();
 }

 new MutationObserver(syncRaceTower).observe(mapPanel,{attributes:true,attributeFilter:["hidden"]});
 syncRaceTower();
 return {render,setStatus,clear,setCircuit};
}
