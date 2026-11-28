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
let weather=null;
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
  for (const value of [position,number,driver,team,time,difference,laps,...(showBest?[best]:[])]) {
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
 mapButton.setAttribute("aria-expanded","true");
 mapPanel.scrollIntoView({block:"start"});
 try {
  mapLoad??=import("./mapa-entrenamientos-3d.js?v=11").then(module=>module.createMap3D(el));
  map=await mapLoad;
  if (mapPanel.hidden || !circuit) return;
  map.setContext(circuit);
  livePositions.setMap(map,circuit.id);
  map.show();
 } catch {
  mapLoad=null;
  el("map3DStatus").textContent="No se ha podido cargar el mapa 3D.";
 }
}

function closeMap() {
 mapPanel.hidden=true;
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

function renderLive(data) {
 const [observed,session,lines]=data.data??[];
 const meta=data.racedetailsfeed?.[1];
 const phase=data.sessionfeed?.[1]?.Value;
 const date=Date.parse(observed && (/(?:Z|[+-]\d\d:\d\d)$/i.test(observed)?observed:observed+"Z"));
 const age=Date.now()-date;
 const stateOk=/^(started|suspended|aborted)$/i.test(phase??"");
 const latest=/^(finished|finalised|ended)$/i.test(phase??"") && age<15*60000;
 const rows=Object.values(lines??{}).filter(row=>row?.driver?.RacingNumber!=null);
 if (!meta || session?.DataWithheld || !rows.length || !Number.isFinite(age) || age< -15000 ||
  (!latest && (!stateOk || age>90000))) {
  el("results").hidden=true;
  status.textContent="No hay una sesión en directo confirmada para esta categoría.";
  weather=null;
  renderMapWeather();
  livePositions.reset();
  return;
 }
 const match=String(meta.Round).match(/\d+/)?.[0];
 const round=rounds.find(event=>String(event.round)===match && meta.Season?.includes("2026") &&
  [event.name,event.circuit].some(name=>name?.toLowerCase()===String(meta.Race).toLowerCase()||name?.toLowerCase()===String(meta.Circuit).toLowerCase()));
 const entry=round?.sessions.find(item=>item.name===(liveSessionNames[meta.Session]??meta.Session));
 if (round) {
  if (circuit?.id!==round.track) renderCircuit(round);
  el("officialRound").href=round.source;
  el("officialRound").hidden=false;
 }
 const driverInfo=new Map((round?.sessions??[]).flatMap(s=>s.rows.map(r=>[String(r[1]),r])));
 const isRace=session?.Session==="Race";
 const time=data.timefeed?.[2];
 const track=data.trackfeed?.[1]?.Value;
 const flag=({"2":"Bandera amarilla","4":"Coche de seguridad","5":"Bandera roja","6":"Coche de seguridad virtual"})[track];
 status.textContent=[latest?"Últimos tiempos · sesión terminada":phase==="Started"?"En directo":"Sesión interrumpida",
  meta.Race,liveSessionNames[meta.Session]??meta.Session,phase==="Started"&&time&&"Quedan "+time,flag].filter(Boolean).join(" · ");
 el("timeLabel").textContent=isRace?"Última vuelta / estado":"Mejor tiempo / estado";
 el("bestLabel").hidden=!isRace;
 document.querySelectorAll(".live-sector").forEach(th=>th.hidden=false);
 el("rows").replaceChildren();
 const estimateRows=[];
 rows.sort((a,b)=>(Number(a.position?.Value)||Infinity)-(Number(b.position?.Value)||Infinity));
 for (const row of rows) {
  const id=String(row.driver.RacingNumber), info=driverInfo.get(id);
  const name=row.driver.FullName??row.driver.BroadcastName??id, color=info?.[8];
  const status=row.status?.Retired?"Abandono":row.status?.InPit?"En boxes":row.status?.PitOut?"Saliendo de boxes":row.status?.Stopped?"Detenido":null;
  const sectors=[1,2,3].map(id=>Object.values(row.sectors??{}).find(sector=>Number(sector.Id)===id));
  const tr=document.createElement("tr");
  if (/^[a-f\d]{6}$/i.test(color??"")) tr.style.setProperty("--team","#"+color);
  const values=[row.position?.Value,id,name,info?.[3],status??(isRace?row.last?.Value:row.best?.Value),
   row.gap?.Value,row.laps?.Value,...(isRace?[row.best?.Value]:[]),...sectors.map(s=>s?.Value)];
  for (const value of values) tr.insertCell().textContent=value==="."?"—":visibleValue(value);
  el("rows").append(tr);
  estimateRows.push({RacingNumber:id,Tla:row.driver.TLA??id,TeamColour:color,Position:row.position?.Value,
   NumberOfLaps:row.laps?.Value,GapToLeader:row.gap?.Value,Sectors:sectors,LastLapTime:row.last,
   InPit:Boolean(row.status?.InPit),PitOut:Boolean(row.status?.PitOut),Stopped:Boolean(row.status?.Stopped),Retired:Boolean(row.status?.Retired)});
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

el("liveMode").onclick=()=>{
 const button=el("liveMode");
 if (disconnect) {
  disconnect();
  disconnect=null;
  livePositions.reset();
  weather=null;
  renderMapWeather();
  button.setAttribute("aria-pressed","false");
  button.textContent="En directo";
  roundsSelect.disabled=!rounds.length;
  sessionSelect.disabled=false;
  updateRound();
  return;
 }
 button.setAttribute("aria-pressed","true");
 button.textContent="Volver a resultados";
 roundsSelect.disabled=sessionSelect.disabled=true;
 el("results").hidden=true;
 status.textContent="Conectando con el cronometraje oficial…";
 disconnect=conectarCronometraje(category.hub,category.feed,renderLive,message=>{
  status.textContent=message;
  el("results").hidden=true;
  livePositions.reset();
 });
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
  status.textContent="No se han podido cargar las rondas. Puedes consultar el calendario oficial.";
  return;
 }
 rounds=schedule.value;
 if (tracks.status==="fulfilled") features=tracks.value.features;
 setOptions(roundsSelect,rounds.map(round=>[round.id,round.round+". "+round.name+" · "+shortDate.format(new Date(round.start+"T12:00:00"))]));
 const last=rounds.findLastIndex(round=>round.sessions.some(session=>session.rows.length));
 roundsSelect.selectedIndex=last<0?0:last;
 if (disconnect) roundsSelect.disabled=true;
 else updateRound();
}

roundsSelect.onchange=updateRound;
sessionSelect.onchange=renderResults;
mapButton.onclick=openMap;
el("map3DClose").onclick=()=>{closeMap();mapButton.focus();};
void load();
