"use strict";

function crearTorreCarrera(mapPanel,towerToggle) {
 const towerHome=document.querySelector("main");
 const viewport=mapPanel.querySelector("#map3DViewport");
 const towerStage=document.createElement("div");
 towerStage.className="map3d-stage";
 const canvas=document.createElement("div");
 canvas.className="map3d-canvas";
 viewport.before(towerStage);
 towerStage.append(canvas);
 canvas.append(viewport);

 const towerToolbar=document.createElement("button");
 towerToolbar.id="mapRaceTowerToggle";
 towerToolbar.type="button";
 towerToolbar.textContent="Torre de carrera";
 towerToolbar.setAttribute("aria-controls","raceTower");
 mapPanel.querySelector("#map3DFullscreen").after(towerToolbar);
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

 function syncRaceTower() {
  const docked=!mapPanel.hidden;
  const fullscreen=docked && document.fullscreenElement===mapPanel;
  const parent=docked?towerStage:towerHome;
  if (tower.parentElement!==parent) parent.append(tower);
  tower.hidden=!towerAvailable || !(fullscreen?fullscreenTowerOpen:docked?mapTowerOpen:floatingTowerOpen);
  if (towerToggle) towerToggle.hidden=!towerAvailable || docked;
  towerToolbar.hidden=!towerAvailable || !docked;
  towerToggle?.setAttribute("aria-expanded",String(!docked && !tower.hidden));
  towerToolbar.setAttribute("aria-expanded",String(docked && !tower.hidden));
  towerHandle.hidden=docked;
  dockedTitle.hidden=!docked;
  fitRaceTower();
 }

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
 return {render,setStatus,clear};
}
