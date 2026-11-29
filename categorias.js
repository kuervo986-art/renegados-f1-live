"use strict";

const series={
 f2:{name:"Fórmula 2",file:"f2",feed:"F2",hub:"https://ltss.fiaformula2.com",site:"https://www.fiaformula2.com",calendar:"/en/racing/2026"},
 f3:{name:"Fórmula 3",file:"f3",feed:"F3",hub:"https://ltss.fiaformula2.com",site:"https://www.fiaformula3.com",calendar:"/en/racing/2026"},
 academy:{name:"F1 Academy",file:"aca",feed:"F1 Academy",hub:"https://f2f3-prod-livetiming.azurewebsites.net",site:"https://www.f1academy.com",calendar:"/Racing-Series/Calendar"}
};
const requested=new URLSearchParams(location.search).get("serie");
const key=Object.hasOwn(series,requested)?requested:"f2";
const category=series[key];
const el=id=>document.getElementById(id);
const roundsSelect=el("round"), sessionSelect=el("session");
const status=el("data-status"), mapPanel=el("map3DPanel"), mapButton=el("openMap");
const shortDate=new Intl.DateTimeFormat("es-ES",{day:"numeric",month:"short"});
const dateTime=new Intl.DateTimeFormat("es-ES",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZoneName:"short"});
let rounds=[], features=[], circuit, map, mapLoad, disconnect;
let weather=null, raceFlags={};
let openLiveOnLoad=key==="f2";
let lastRace, lastRaceNotices;
const raceSnapshotLifetime=2*60*60000;
const livePositions=createLivePositionEstimate(el("map3DLive"));

document.body.classList.add(key);
document.title=category.name+" · RENEGADOS RACING LIVE";
el("category").textContent=category.name;
document.querySelector('[data-series="'+key+'"]').setAttribute("aria-current","page");
el("officialTiming").href=category.site+"/livetiming/index.html";
el("officialCalendar").href=category.site+category.calendar;

function setOptions(select,entries) {
 select.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
 select.disabled=!entries.length;
}

function visibleValue(value) {
 const translations={DNF:"Abandono",DNS:"No salió",DSQ:"Descalificado",NC:"Sin clasificar",DNQ:"No se clasificó",
  "NOT CLASSIFIED":"Sin clasificar","NOT STARTED":"No salió","NO TIME":"Sin tiempo",RET:"Abandono"};
 if (value==null || String(value).trim()==="" || value==="-") return "—";
 const text=String(value);
 return translations[text.toUpperCase()]??text;
}

function lapSeconds(value) {
 const match=String(value??"").match(/^(\d+):(\d{2}\.\d+)$/);
 return match ? 60*Number(match[1])+Number(match[2]) : null;
}

function renderResults() {
 const round=rounds[roundsSelect.selectedIndex];
 const session=round?.sessions[sessionSelect.selectedIndex];
 const table=el("results");
 el("tyreLabel").hidden=key!=="f2";
 const tyreStatus=el("tyre-status");
 tyreStatus.hidden=key!=="f2" || !session?.rows.length;
 tyreStatus.textContent="Los resultados oficiales no incluyen el compuesto por piloto.";
 document.querySelectorAll(".live-sector").forEach(th=>th.hidden=true);
 table.hidden=!session?.rows.length;
 el("rows").replaceChildren();
 if (!session) {
  status.textContent="El calendario oficial no muestra sesiones para esta ronda.";
  return;
 }
 const start=Date.parse(session.start);
 const scheduled=Number.isFinite(start) ? dateTime.format(start) : "";
 if (!session.rows.length) {
  status.textContent=[scheduled,"Consulta el enlace oficial de la ronda para ver si hay resultados publicados."].filter(Boolean).join(" · ");
  return;
 }
 el("officialRound").href=session.source??round.source;
 status.textContent=[session.provisional?"Resultados provisionales publicados":"Resultados publicados",scheduled].filter(Boolean).join(" · ");
 el("timeLabel").textContent=session.race?"Tiempo de carrera / estado":"Mejor tiempo";
 const showBest=session.race&&session.rows.some(row=>row[7]);
 el("bestLabel").hidden=!showBest;
 const leader=lapSeconds(session.rows[0][4]);
 for (const [position,number,driver,team,time,gap,laps,best,color] of session.rows) {
  const tr=document.createElement("tr");
  if (/^[a-f\d]{6}$/i.test(color??"")) tr.style.setProperty("--team","#"+color);
  const seconds=lapSeconds(time);
  const delta=position==="1"||position===1||gap==="0" ? null :
   gap || (!session.race && leader!=null && seconds!=null ? (seconds-leader).toFixed(3) : null);
  const difference=/^[\d.]+s?$/.test(delta??"") ? "+"+String(delta).replace(/s$/,"")+" s" : delta;
  for (const value of [position,number,driver,team,time,difference,laps,...(showBest?[best]:[]),...(key==="f2"?[null]:[])]) {
   tr.insertCell().textContent=visibleValue(value);
  }
  el("rows").append(tr);
 }
}

function renderCircuit(round) {
 const feature=features.find(item=>item.properties.id===round.track);
 circuit=feature ? {id:round.track,name:round.circuit,points:feature.geometry.coordinates} : null;
 mapButton.disabled=!circuit;
 el("circuitHeading").textContent=round.circuit||round.name;
 if (!circuit) {
  for(const id of ["outline","course"]) el(id).removeAttribute("d");
  el("referenceMarks").replaceChildren();
  el("mapNote").textContent="Trazado no disponible.";
  closeMap();
  return;
 }
 const correction=Math.cos(circuit.points[0][1]*Math.PI/180);
 const planar=circuit.points.map(([x,y])=>[x*correction,y]);
 const xs=planar.map(p=>p[0]),ys=planar.map(p=>p[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const scale=Math.min(420/(maxX-minX),187/(maxY-minY));
 const project=([x,y])=>[240+(x-(minX+maxX)/2)*scale,120-(y-(minY+maxY)/2)*scale];
 const path=planar.map((point,index)=>(index?"L":"M")+project(point).map(value=>value.toFixed(1)).join(" ")).join(" ")+"Z";
 for (const id of ["outline","course"]) el(id).setAttribute("d",path);
 const marks=marcasCircuito(planar,circuit.id);
 dibujarMarcasCircuito(el("referenceMarks"),marks,project,1.2,[448,31]);
 el("mapNote").textContent=marks.finish?"Línea de meta aproximada y sentido de marcha.":"Trazado del circuito.";
 map?.setContext(circuit);
 livePositions.setMap(map,circuit.id);
}

function updateRound() {
 const round=rounds[roundsSelect.selectedIndex];
 if (!round) return;
 const link=el("officialRound");
 link.href=round.source;
 link.hidden=false;
 setOptions(sessionSelect,round.sessions.map((session,i)=>[i,session.name]));
 const last=round.sessions.findLastIndex(session=>session.rows.length);
 sessionSelect.selectedIndex=last<0?0:last;
 renderResults();
 renderCircuit(round);
}

async function openMap() {
 mapPanel.hidden=false;
 syncRaceTower();
 mapButton.setAttribute("aria-expanded","true");
 mapPanel.scrollIntoView({block:"start"});
 try {
  mapLoad??=import("./mapa-entrenamientos-3d.js?v=13").then(module=>module.createMap3D(el));
  map=await mapLoad;
  if (mapPanel.hidden || !circuit) return;
  map.setContext(circuit);
  map.setRaceFlags(raceFlags);
  livePositions.setMap(map,circuit.id);
  map.show();
 } catch {
  mapLoad=null;
  el("map3DStatus").textContent="No se ha podido cargar el mapa 3D.";
 }
}

function closeMap() {
 mapPanel.hidden=true;
 syncRaceTower();
 mapButton.setAttribute("aria-expanded","false");
 map?.hide();
}

function renderMapWeather() {
 const node=el("map3DWeather");
 node.hidden=!weather;
 node.textContent=textoMeteorologiaMapa(weather);
}

const liveSessionNames={
 Practice:"Entrenamientos libres","Free Practice":"Entrenamientos libres",Qualifying:"Clasificación",
 "Sprint Race":"Carrera sprint","Feature Race":"Carrera principal","Feature Race 1":"Carrera principal 1",
 "Feature Race 2":"Carrera principal 2","Reverse Grid Race":"Carrera con parrilla invertida",
 "Opening Race":"Carrera de apertura"
};

const escapeText=value=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const timeOfNotice=new Intl.DateTimeFormat("es-ES",{timeStyle:"medium"});
function renderF2Notices(data,finished=false,empty="No hay avisos de esta sesión.") {
 const panel=el("fia");
 const notices=data ? avisosPistaCategorias(data,finished) : {snippets:[],flags:{}};
 raceFlags=notices.flags;
 map?.setRaceFlags(raceFlags);
 const {current,when}=notices;
 const time=Date.parse(when && (/(?:Z|[+-]\d\d:\d\d)$/i.test(when)?when:when+"Z"));
 const currentStatus=current ? '<article class="fia-'+fiaTone({Flag:current.flag,Message:current.message})+'">'+
  (Number.isFinite(time)?'<time>'+timeOfNotice.format(time)+'</time>':'')+
  '<div class="flag">Estado de pista</div>'+escapeText(current.message)+'</article>' : "";
 const comments=notices.snippets.slice(-25).reverse().map(note=>'<article class="fia-'+fiaTone({text:note})+
  '"><div class="flag">Comentario del cronometraje</div>'+mensajeFiaHtml(note,escapeText)+'</article>').join("");
 const next=currentStatus+comments||'<p class="fia-empty">'+escapeText(empty)+'</p>';
 if(panel.dataset.content!==next){
  const previousScroll=panel.scrollTop;
  panel.innerHTML=next;
  panel.dataset.content=next;
  if(previousScroll)panel.scrollTop=previousScroll;
 }
}

function feedDate(value) {
 return Date.parse(value && (/(?:Z|[+-]\d\d:\d\d)$/i.test(value)?value:value+"Z"));
}

const tower=el("raceTower"), towerToggle=el("toggleRaceTower"), towerHandle=el("moveRaceTower");
const towerStage=el("map3DStage"), towerToolbar=el("mapRaceTowerToggle");
const towerHome=tower.parentElement;
let towerAvailable=false, floatingTowerOpen=false, mapTowerOpen=true, fullscreenTowerOpen=false;
let towerDrag;

function syncRaceTower() {
 if (key!=="f2") return;
 const docked=!mapPanel.hidden;
 const fullscreen=document.fullscreenElement===mapPanel;
 const parent=docked?towerStage:towerHome;
 if (tower.parentElement!==parent) parent.append(tower);
 tower.hidden=!towerAvailable || !(fullscreen?fullscreenTowerOpen:docked?mapTowerOpen:floatingTowerOpen);
 towerToggle.hidden=!towerAvailable || docked;
 towerToolbar.hidden=!towerAvailable || !docked;
 towerToggle.setAttribute("aria-expanded",String(!docked && !tower.hidden));
 towerToolbar.setAttribute("aria-expanded",String(docked && !tower.hidden));
 towerHandle.hidden=docked;
 tower.querySelector(".race-tower-docked-title").hidden=!docked;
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

towerToggle.onclick=()=>{
 floatingTowerOpen=!floatingTowerOpen;
 syncRaceTower();
 if (!tower.hidden) towerHandle.focus();
};
towerToolbar.onclick=()=>{
 if (document.fullscreenElement===mapPanel) fullscreenTowerOpen=!fullscreenTowerOpen;
 else mapTowerOpen=!mapTowerOpen;
 syncRaceTower();
};
el("closeRaceTower").onclick=()=>{
 if (mapPanel.hidden) towerToggle.click();
 else towerToolbar.click();
 (mapPanel.hidden?towerToggle:towerToolbar).focus();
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
 if (event.key==="Escape") el("closeRaceTower").click();
};
window.addEventListener("resize",fitRaceTower);

function renderRaceTower(message,rows=[],drivers=new Map()) {
 if (key!=="f2") return;
 if (!towerAvailable) {
  towerAvailable=true;
  syncRaceTower();
 }
 el("raceTowerStatus").textContent=message;
 el("raceTowerRows").replaceChildren(...rows.map(row=>{
  const item=document.createElement("li");
  const position=document.createElement("span");
  const name=document.createElement("span");
  const color=drivers.get(String(row.driver.RacingNumber))?.[8];
  if (/^[a-f\d]{6}$/i.test(color??"")) item.style.setProperty("--team","#"+color);
  position.textContent=visibleValue(row.position?.Value);
  name.textContent=row.driver.FullName??row.driver.BroadcastName??row.driver.RacingNumber;
  item.append(position,name);
  return item;
 }));
 fitRaceTower();
}

function keepRaceSnapshot(sessionKey) {
 if (!lastRace || (sessionKey && lastRace.sessionKey!==sessionKey) ||
  Date.now()-lastRace.date>=raceSnapshotLifetime) return false;
 const message="Últimos datos de carrera · "+timeOfNotice.format(lastRace.date)+" · Esperando actualización";
 const summary=[lastRace.details,message].filter(Boolean).join(" · ");
 status.textContent=summary;
 el("raceTowerStatus").textContent=summary;
 fitRaceTower();
 livePositions.reset();
 return true;
}

function neumáticoCategoría(row) {
 const raw=row.tyre?.Compound??row.tyre?.Value??row.tyreCompound??row.Compound;
 const compounds={
  SOFT:{label:"Blando",className:"soft"},MEDIUM:{label:"Medio",className:"medium"},
  HARD:{label:"Duro",className:"hard"},SUPERSOFT:{label:"Superblando",className:"soft"},
  INTERMEDIATE:{label:"Intermedio",className:"inter"},WET:{label:"Lluvia",className:"wet"}
 };
 return compounds[String(raw??"").toUpperCase().replace(/[^A-Z]/g,"")]??null;
}

function renderLive(data) {
 const [observed,session,lines]=data.data??[];
 const meta=data.racedetailsfeed?.[1];
 const phase=data.sessionfeed?.[1]?.Value;
 const date=feedDate(observed);
 const age=Date.now()-date;
 const stateOk=/^(started|suspended|aborted)$/i.test(phase??"");
 const latest=/^(finished|finalised|ended)$/i.test(phase??"") && age<15*60000;
 const rows=Object.values(lines??{}).filter(row=>row?.driver?.RacingNumber!=null);
 const isRace=session?.Session==="Race";
 const raceKey=meta && [meta.Season,meta.Round,meta.Session,meta.Date].join("|");
 const isF2Race=key==="f2" && isRace;
 const pausedRace=isF2Race && /^(suspended|aborted)$/i.test(phase??"") && age<raceSnapshotLifetime;
 const invalid=!meta || session?.DataWithheld || !rows.length || !Number.isFinite(age) || age< -15000 ||
  (!latest && (!stateOk || (age>90000 && !pausedRace)));
 if (invalid) {
  if (!session?.DataWithheld && !/^(finished|finalised|ended)$/i.test(phase??"") && keepRaceSnapshot(raceKey)) return;
  lastRace=lastRaceNotices=null;
  renderRaceTower("Esperando el cronometraje de carrera.");
  el("results").hidden=true;
  el("tyre-status").hidden=true;
  status.textContent="No hay una sesión en directo confirmada para esta categoría.";
  weather=null;
  renderMapWeather();
  livePositions.reset();
  renderF2Notices(null,false,"No hay avisos de una sesión activa.");
  return;
 }
 const match=String(meta.Round).match(/\d+/)?.[0];
 const round=rounds.find(event=>String(event.round)===match && meta.Season?.includes("2026") &&
  [event.name,event.circuit].some(name=>name?.toLowerCase()===String(meta.Race).toLowerCase()||name?.toLowerCase()===String(meta.Circuit).toLowerCase()));
 if (isF2Race) {
  const previous=lastRaceNotices?.key===raceKey ? lastRaceNotices : null;
  lastRaceNotices={
   key:raceKey,
   trackfeed:data.trackfeed?.[1]?.Value!=null ? data.trackfeed : previous?.trackfeed,
   commentaryfeed:data.commentaryfeed?.[0]?.length ? data.commentaryfeed : previous?.commentaryfeed
  };
  renderF2Notices(lastRaceNotices,latest);
 } else {
  lastRace=lastRaceNotices=null;
  renderF2Notices(data,latest);
 }
 const entry=round?.sessions.find(item=>item.name===(liveSessionNames[meta.Session]??meta.Session));
 if (round) {
  if (circuit?.id!==round.track) renderCircuit(round);
  el("officialRound").href=round.source;
  el("officialRound").hidden=false;
 }
 const driverInfo=new Map((round?.sessions??[]).flatMap(s=>s.rows.map(r=>[String(r[1]),r])));
 const enabled=value=>value===true || value===1 || value==="1";
 const time=data.timefeed?.[2];
 const track=(isF2Race?lastRaceNotices.trackfeed:data.trackfeed)?.[1]?.Value;
 const flag=({"2":"Bandera amarilla","4":"Coche de seguridad","5":"Bandera roja","6":"Coche de seguridad virtual"})[track];
 const statusParts=[latest?"Últimos tiempos · sesión terminada":phase==="Started"?"En directo":"Sesión interrumpida",
  meta.Race,liveSessionNames[meta.Session]??meta.Session,phase==="Started"&&time&&"Quedan "+time,flag,
  pausedRace&&age>90000&&"Últimos datos de las "+timeOfNotice.format(date)];
 el("timeLabel").textContent=isRace?"Última vuelta / estado":"Mejor tiempo / estado";
 el("bestLabel").hidden=!isRace;
 const confirmedTyres=rows.filter(row=>neumáticoCategoría(row)).length;
 const showTyres=key==="f2" || confirmedTyres>0;
 el("tyreLabel").hidden=!showTyres;
 const tyreStatus=el("tyre-status");
 tyreStatus.hidden=key==="f2"?confirmedTyres===rows.length:confirmedTyres>0;
 tyreStatus.textContent=confirmedTyres>0
  ?"— indica que el cronometraje no ha confirmado el compuesto de ese piloto."
  :"El cronometraje oficial no indica el neumático de cada piloto.";
 document.querySelectorAll(".live-sector").forEach(th=>th.hidden=false);
 el("rows").replaceChildren();
 const estimateRows=[];
 rows.sort((a,b)=>(Number(a.position?.Value)||Infinity)-(Number(b.position?.Value)||Infinity));
 if (isF2Race) {
  const laps=Number(rows[0].laps?.Value);
  const state=latest?"Sesión terminada":phase==="Started"?"En directo":"Sesión interrumpida";
  const comments=lastRaceNotices.commentaryfeed?.[0]??[];
  const pitExit=comments.findLast(note=>typeof note==="string" &&
   /^\s*PIT (?:LANE )?EXIT (?:IS )?(?:OPEN|CLOSED)[.!]?\s*$/i.test(note));
  const pitStatus=pitExit && (/CLOSED/i.test(pitExit)?"Salida de boxes cerrada":"Salida de boxes abierta");
  const lapText=Number.isInteger(laps)&&laps>0&&(laps===1?"1 vuelta completada":laps+" vueltas completadas");
  const details=[lapText,flag,pitStatus].filter(Boolean).join(" · ");
  statusParts.push(lapText,pitStatus);
  renderRaceTower([state,details,"Actualizado a las "+timeOfNotice.format(date)].filter(Boolean).join(" · "),rows,driverInfo);
  lastRace=latest ? null : {sessionKey:raceKey,date,details};
 } else {
  towerAvailable=floatingTowerOpen=fullscreenTowerOpen=false;
  syncRaceTower();
 }
 status.textContent=statusParts.filter(Boolean).join(" · ");
 for (const row of rows) {
  const id=String(row.driver.RacingNumber), info=driverInfo.get(id);
  const name=row.driver.FullName??row.driver.BroadcastName??id, color=info?.[8];
  const status=enabled(row.status?.Retired)?"Abandono":enabled(row.status?.PitOut)?"Saliendo de boxes":enabled(row.status?.InPit)?"En boxes":enabled(row.status?.Stopped)?"Detenido":null;
  const sectors=[1,2,3].map(id=>Object.values(row.sectors??{}).find(sector=>Number(sector.Id)===id));
  const tr=document.createElement("tr");
  if (/^[a-f\d]{6}$/i.test(color??"")) tr.style.setProperty("--team","#"+color);
  const values=[row.position?.Value,id,name,info?.[3],status??(isRace?row.last?.Value:row.best?.Value),
   row.gap?.Value,row.laps?.Value,...(isRace?[row.best?.Value]:[]),...sectors.map(s=>s?.Value)];
  for (const [index,value] of values.entries()) {
   if (showTyres && index===values.length-3) {
    const tyre=neumáticoCategoría(row);
    const cell=tr.insertCell();
    cell.textContent=tyre?.label??"—";
    if (tyre) cell.className="tyre "+tyre.className;
   }
   tr.insertCell().textContent=value==="."?"—":visibleValue(value);
  }
  el("rows").append(tr);
  estimateRows.push({RacingNumber:id,Tla:row.driver.TLA??id,TeamColour:color,Position:row.position?.Value,
   NumberOfLaps:row.laps?.Value,GapToLeader:row.gap?.Value,Sectors:sectors,LastLapTime:row.last,
   InPit:enabled(row.status?.InPit),PitOut:enabled(row.status?.PitOut),Stopped:enabled(row.status?.Stopped),Retired:enabled(row.status?.Retired)});
 }
 const wx=data.weatherfeed?.[1];
 weather=wx ? {AirTemp:wx.airtemp,TrackTemp:wx.tracktemp,Humidity:wx.humidity,WindSpeed:wx.windspeed,Rainfall:wx.rainfall} : null;
 renderMapWeather();
 el("results").hidden=false;
 if (round && features.some(feature=>feature.properties.id===round.track)) {
  livePositions.update({Lines:estimateRows},{
   Key:meta.Season+"|"+meta.Round+"|"+meta.Session,Name:isRace?"Race":entry?.name,SessionStatus:phase
  },Date.now());
 } else livePositions.reset();
}

function toggleLiveMode() {
 const button=el("liveMode");
 if (disconnect) {
  disconnect();
  disconnect=null;
  lastRace=lastRaceNotices=null;
  towerAvailable=floatingTowerOpen=fullscreenTowerOpen=false;
  syncRaceTower();
  livePositions.reset();
  const liveLabel=key==="f2"?"Volver al directo":"En directo";
  renderF2Notices(null,false,`Activa «${liveLabel}» para ver los avisos disponibles.`);
  weather=null;
  renderMapWeather();
  button.setAttribute("aria-pressed","false");
  button.textContent=liveLabel;
  roundsSelect.disabled=!rounds.length;
  sessionSelect.disabled=!rounds.length;
  if (rounds.length) updateRound();
  else status.textContent="No hay rondas disponibles. Puedes consultar el calendario oficial.";
  return;
 }
 button.setAttribute("aria-pressed","true");
 button.textContent=key==="f2"?"Ver histórico":"Volver a resultados";
 roundsSelect.disabled=sessionSelect.disabled=true;
 el("results").hidden=true;
 status.textContent="Conectando con el cronometraje oficial…";
 renderRaceTower("Esperando el cronometraje de carrera.");
 renderF2Notices(null,false,"Esperando el estado de pista…");
 disconnect=conectarCronometraje(category.hub,category.feed,renderLive,message=>{
  if (keepRaceSnapshot()) return;
  lastRace=lastRaceNotices=null;
  renderRaceTower("Reconectando con el cronometraje.");
  status.textContent=message;
  el("results").hidden=true;
  el("tyre-status").hidden=true;
  livePositions.reset();
  renderF2Notices(null,false,"Conexión interrumpida. Esperando avisos recientes.");
 });
}

el("liveMode").onclick=()=>{
 openLiveOnLoad=false;
 toggleLiveMode();
};
window.addEventListener("pagehide",()=>disconnect?.());

async function getJSON(url) {
 const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
 if (!response.ok) throw Error("HTTP "+response.status);
 return response.json();
}

async function load() {
 const [schedule,tracks]=await Promise.allSettled([
  getJSON("./"+category.file+"-temporada-2026.json?v=1"),getJSON("./circuits.geojson?v=1")
 ]);
 if (schedule.status!=="fulfilled") {
  if (openLiveOnLoad) toggleLiveMode();
  else if (!disconnect) status.textContent="No se han podido cargar las rondas. Puedes consultar el calendario oficial.";
  return;
 }
 rounds=schedule.value;
 if (tracks.status==="fulfilled") features=tracks.value.features;
 setOptions(roundsSelect,rounds.map(round=>[round.id,round.round+". "+round.name+" · "+shortDate.format(new Date(round.start+"T12:00:00"))]));
 const last=rounds.findLastIndex(round=>round.sessions.some(session=>session.rows.length));
 roundsSelect.selectedIndex=last<0?0:last;
 if (disconnect) roundsSelect.disabled=true;
 else {
  updateRound();
  if (openLiveOnLoad) toggleLiveMode();
 }
}

roundsSelect.onchange=updateRound;
sessionSelect.onchange=renderResults;
mapButton.onclick=openMap;
el("map3DClose").onclick=()=>{closeMap();mapButton.focus();};
void load();
