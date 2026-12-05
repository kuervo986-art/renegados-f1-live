"use strict";

const direct = "https://renegados-f1-receptor.onrender.com/api/";
const proxy = "https://renegados-f1-live.onrender.com/api/alternativa/";
const get = id => document.getElementById(id);
const esc = value => String(value ?? "—").replace(/[&<>"']/g, char =>
 ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const timestamp = value => Date.parse(typeof value === "string" && !/(Z|[+-]\d\d:\d\d)$/i.test(value) ? value+"Z" : value);
const timeFormat = new Intl.DateTimeFormat("es-ES",{timeStyle:"medium"});
const lap = value => {
 const text = String(value?.Value ?? value ?? "").trim();
 return /^\d+:\d{2}\.\d{3}$/.test(text) && text!=="0:00.000" ? text : null;
};
const seconds = value => {
 const [minutes,secs] = value.split(":").map(Number);
 return minutes*60+secs;
};
const tyreNames = {SOFT:"Blando",MEDIUM:"Medio",HARD:"Duro",INTERMEDIATE:"Intermedio",WET:"Lluvia extrema"};
const tyreColors = {SOFT:"#ff7e88",MEDIUM:"#ffd275",HARD:"#f5f5f5",INTERMEDIATE:"#70e6aa",WET:"#83bfff"};
let busy = false;
let lastSnapshot;
let meeting, displayedMeeting, circuits, map3DLoad, map3D;
const liveEstimate = createLivePositionEstimate(get("map3DLive"));
const liveCommentary = crearComentariosCarrera(get("qualiCommentaryStatus"),get("qualiCommentaryFeed"));
const raceTower=crearTorreCarrera(get("map3DPanel"));
const comparison = createDriverComparison(get,esc);
let trackFlags = {};
let clocks;
const snapshotKey = "renegados-clasificacion-ultima-v1";
try {
 const saved = JSON.parse(sessionStorage.getItem(snapshotKey) ?? "null");
 if (saved?.data?.Session && Date.now()-saved.receivedAt<86400000) lastSnapshot = saved;
} catch {}

async function read(base,route) {
 const response = await fetch(base+route,{signal:AbortSignal.timeout(12000),cache:"no-store"});
 if (!response.ok) throw Error("HTTP "+response.status);
 const data = await response.json();
 if (base===direct) return data;
 if (data.vigente) return data.datos;
 throw Error("Datos sin verificar");
}

async function liveData() {
 for (const base of [direct,proxy]) {
  try {
   const [health,data] = await Promise.all([read(base,"status"),read(base,base===direct?"leaderboard":"timing")]);
   const age = (Date.now()-timestamp(health.lastMessageAt))/1000;
   if (health.isConnected===true && health.status==="CONNECTED" && age>=-20 && age<90 && data.Session) {
    return {base,data};
   }
  } catch {}
 }
 throw Error("Sin datos recientes");
}

function sessionDate(session,key) {
 const offset = String(session.GmtOffset ?? "").match(/^[+-]\d{2}:\d{2}/)?.[0] ?? "Z";
 return timestamp(String(session[key] ?? "")+offset);
}

function renderFia(events,session,online) {
 const start=fiaSessionStartTime(session);
 const messages=fiaChronology(events,Number.isFinite(start) ? start-900000 : -Infinity);
 trackFlags=online ? fiaFlagsDuringSession(messages,session) : {};
 map3D?.setRaceFlags(trackFlags);
 paintFiaPanel(get("fia"),messages,esc);
}

function bestSectorTimes(data,previous={}) {
 const result = {...previous};
 for (const driver of Object.values(data.Lines ?? {})) {
  const id = driver?.RacingNumber;
  if (!/^\d+$/.test(id ?? "")) continue;
  result[id] = [0,1,2].map(index=>{
   const sector = driver.Sectors?.[index];
   const candidates = [previous[id]?.[index],sector?.Value,sector?.PreviousValue]
    .map(Number).filter(value=>Number.isFinite(value) && value>0);
   return candidates.length ? Math.min(...candidates) : null;
  });
 }
 return result;
}

function renderClocks() {
 if (!clocks) return;
 const {clock,phase,complete,status,online,durations,end} = clocks;
 const now = Date.now();
 for (let round=1;round<=3;round++) {
  const target=get("clock"+round);
  let time=durations[round-1]*1000;
  let hint="Duración prevista de la ronda";
  let estimated=false;
  if (round<phase || (round===phase && (complete || clock?.closed && clock.phase===round))) {
   time=0;
   hint="Ronda terminada";
  } else if (round===phase) {
   time=null;
   hint="Esperando un aviso de la FIA para calcular el tiempo";
   if (online && clock?.phase===round && (status!=="suspended" || clock.runningSince===null)) {
    const paused=clock.runningSince===null;
    time=clock.remaining-(paused ? 0 : Math.max(0,now-clock.runningSince));
    hint=paused ? "Tiempo estimado · reloj en pausa" : "Tiempo restante estimado a partir de los avisos FIA";
    estimated=true;
   }
  }
  const text=time===null ? "—" : formatCountdown(time)+(estimated ? " est." : "");
  if (target.textContent!==text) target.textContent=text;
  target.title=hint;
 }
 const total=get("sessionClock");
 const text=complete ? "0:00" : Number.isFinite(end) ? now>=end ? "Superado" : formatCountdown(end-now) : "—";
 if (total.textContent!==text) total.textContent=text;
 total.title=complete ? "Clasificación finalizada" : "Cuenta atrás hasta el cierre programado";
}

function render({data,events,receivedAt,bestSectors,clockMessages,weather},online) {
 get("map3DWeather").textContent=textoMeteorologiaMapa(weather,online?"":"Última lectura");
 const session = data.Session;
 if (session.Meeting && (!meeting || meeting.Key!==session.Meeting.Key || meeting.Location!==session.Meeting.Location)) {
  meeting = session.Meeting;
  raceTower.setCircuit(null);
  liveEstimate.setMap(null);
  comparison.setMap(null,false);
  if (!get("map3DPanel").hidden) void showCircuit();
 }
 const status = String(session.SessionStatus ?? "").toLowerCase();
 const pending = !status || status==="inactive";
 const sectorTimes = pending ? {} : bestSectors ?? bestSectorTimes(data);
 const lines = Object.values(data.Lines ?? {}).filter(driver=>/^\d+$/.test(driver?.RacingNumber ?? ""));
 const rows = lines.map(driver=>{
  const times = [0,1,2].map(index=>pending ? null : lap(driver.BestLapTimes?.[index] ?? driver.QualifyingTimes?.["Q"+(index+1)]));
  return {driver,times,position:pending ? null : Number(driver.Position)||null};
 }).sort((a,b)=>(a.position ?? Infinity)-(b.position ?? Infinity));
 const leaders = [0,1,2].map(index=>Math.min(...rows.flatMap(row=>row.times[index] ? [seconds(row.times[index])] : [])));
 const sectorLeaders = [0,1,2].map(index=>Math.min(...rows.map(row=>sectorTimes[row.driver.RacingNumber]?.[index] ?? Infinity)));
 const timedPhase = leaders.findLastIndex(Number.isFinite)+1;
 const explicitPhase = [session.QualifyingPart,session.Part,session.QualifyingSession,session.Segment]
  .map(value=>String(value ?? "").match(/^(?:S?Q)?([123])$/i)?.[1]).find(Boolean);
 const durations = qualifyingDurations(session);
 const clock = pending ? null : estimatedQualifyingClock(clockMessages ?? clockEvents(events),sessionDate(session,"StartDate"),durations);
 const phase = pending ? 0 : Math.max(Number(explicitPhase)||0,timedPhase,clock?.phase ?? 1);
 const complete = /^(?:finali[sz]ed|ended)$/.test(status) || (status==="finished" && phase===3);
 const roundEnded = status==="finished" || clock?.phase===phase && clock.closed;
 if (online) liveCommentary.update(session,lines,receivedAt,false,{round:phase,complete,roundEnded});
 else liveCommentary.suspend("Sin datos recientes. Se conservan los últimos comentarios.");
 clocks = {clock,phase,complete,status,online,durations,end:sessionDate(session,"EndDate")};
 renderClocks();
 const q1Cutoff = rows.length>=20 ? Math.ceil((rows.length+10)/2) : 16;
 const cutoff = phase===1 ? q1Cutoff : phase===2 ? 10 : 0;
 const enoughTimes = cutoff>=10 && rows.filter(row=>row.times[phase-1]).length>=cutoff;

 get("status").textContent = [nombreSesion(session.Name ?? session.Type),nombreGranPremio(session.Meeting?.Name),
  (online ? "Actualizado a las " : "Últimos datos recibidos a las ")+timeFormat.format(receivedAt)].filter(Boolean).join(" · ");
 for(let round=1;round<=3;round++){
  get("phase"+round).classList.toggle("on",round===phase);
  get("info"+round).textContent = round>phase ? "Pendiente" : (round<phase || complete || roundEnded) ? "Finalizada" :
   round===timedPhase ? "Última ronda con tiempos" : "Esperando vueltas";
 }
 get("phaseStatus").textContent = !online ? "Mostrando la última clasificación recibida." :
  pending ? "Esperando el inicio de la clasificación." :
  complete ? "Clasificación finalizada." :
  status==="aborted" ? "Ronda interrumpida." :
  status==="suspended" ? "Ronda suspendida." :
  roundEnded ? "Ronda terminada. Esperando confirmación de los eliminados o el inicio de la siguiente ronda." :
  "Las posiciones en zona de eliminación son provisionales.";

 comparison.setRows(rows.map(({driver,times})=>({
  id:driver.RacingNumber,name:driver.Tla??driver.RacingNumber,color:driver.TeamColour,
  best:times[phase-1] ? seconds(times[phase-1]) : null,sectors:sectorTimes[driver.RacingNumber]??[]
 })), phase ? "Mejores sectores de la clasificación · vuelta de la Q"+phase : "Esperando tiempos de clasificación");
 raceTower.render([
  phase ? nombreSesion(session.Name??session.Type)+" · Q"+phase : nombreSesion(session.Name??session.Type),
  (online?"Actualizado a las ":"Últimos datos de las ")+timeFormat.format(receivedAt)
 ].filter(Boolean).join(" · "),rows.map(({driver,position})=>({
  position,name:driver.FullName??driver.Tla??driver.BroadcastName??driver.RacingNumber,color:driver.TeamColour
 })));
 const seenDividers = new Set();
 get("timing").innerHTML = rows.map(({driver,times,position})=>{
  const eliminated = pending || driver.KnockedOut!==true || !position ? 0 :
   position>q1Cutoff ? 1 : position>10 ? 2 : 0;
  const confirmed = eliminated>0 && eliminated<=phase;
  const danger = online && !complete && !confirmed && enoughTimes && position>cutoff;
  const time = times[phase-1];
  const gap = time ? seconds(time)-leaders[phase-1] : null;
  const stint = Object.values(driver.Stints ?? {}).at(-1);
  const compound = (stint?.Compound ?? driver.Compound ?? "").toUpperCase();
  const newTyre = String(stint?.New ?? "").trim().toLowerCase();
  const tyreState = newTyre==="true" ? "Nuevo" : newTyre==="false" ? "Usado" : "";
  const elimination = confirmed ? "Eliminado en Q"+eliminated : danger ? "En zona de eliminación" : null;
  const pit = pending || complete ? null : driver.PitOut===true ? "Saliendo de boxes" : driver.InPit===true ? "En boxes" : null;
  const state = [pit,elimination].filter(Boolean).join(" · ") || "—";
  const color = /^[a-f\d]{6}$/i.test(driver.TeamColour ?? "") ? "#"+driver.TeamColour : "#8294b1";
  const tyreColor = !pending ? tyreColors[compound] : null;
  const sectors = sectorTimes[driver.RacingNumber] ?? [null,null,null];
  const cells = [position,driver.Tla ?? driver.BroadcastName ?? driver.RacingNumber,driver.TeamName,
   ...times,gap===null ? null : gap===0 ? "Líder" : "+"+gap.toFixed(3),!pending ? tyreNames[compound] : null,
   ...sectors.map(value=>value?.toFixed(3)),state];
  const group = confirmed ? "q"+eliminated : danger ? "provisional" : "";
  let divider = "";
  if (group && !seenDividers.has(group)) {
   seenDividers.add(group);
   const label = confirmed ? "Eliminados en Q"+eliminated : "Corte provisional · Q"+phase;
   divider = '<tr class="elimination-divider" data-group="'+group+'"><td colspan="12">'+label+'</td></tr>';
  }
  return divider+'<tr data-team-color="1" style="--team-color:'+color+'" class="'+(danger||confirmed?"danger":"")+'">'+
   cells.map((value,index)=>{
    if (index===7 && tyreColor) {
     const badge = tyreState ? '<span class="tyre-state" title="Estado del juego al montarlo">'+tyreState+'</span>' : "";
     return '<td style="color:'+tyreColor+'">'+esc(value)+badge+'</td>';
    }
    if (index===11 && pit) return '<td><span class="pit-state">'+esc(pit)+'</span>'+
     (elimination ? ' · '+esc(elimination) : '')+'</td>';
    const best = index>=8 && index<=10 && sectors[index-8]===sectorLeaders[index-8];
    return '<td'+(best?' class="best-sector" title="Mejor tiempo del sector"':'')+'>'+esc(value)+'</td>';
   }).join("")+'</tr>';
 }).join("") || '<tr><td colspan="12">Esperando la lista de pilotos.</td></tr>';
 renderFia(events,session,online);
}

async function showCircuit() {
 const current = meeting;
 const status = get("map3DStatus");
 if (!current) {
  status.textContent = "Esperando que el receptor identifique el circuito.";
  return;
 }
 if (displayedMeeting===current) {
  map3D.show();
  return;
 }
 status.textContent = "Preparando el circuito…";
 try {
  circuits ??= fetch("./circuits.geojson",{signal:AbortSignal.timeout(12000)}).then(response=>{
   if (!response.ok) throw Error("Circuitos no disponibles");
   return response.json();
  }).catch(error=>{circuits=undefined;throw error;});
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
  const aliases = {interlagos:"sao paulo",lusail:"losail",sakhir:"bahrain",mexico:"mexico city",spa:"spa francorchamps",montmelo:"barcelona"};
  const names = [current.Location,current.Circuit?.ShortName].map(normalize).filter(Boolean);
  const candidates = names.flatMap(name=>[name,aliases[name]]);
  const course = (await circuits).features.find(feature=>feature.geometry?.type==="LineString" &&
   [feature.properties.location,feature.properties.name].some(name=>candidates.includes(normalize(name))));
  if (meeting!==current || get("map3DPanel").hidden) return;
  if (!course) {
   map3D?.hide();
   get("map3DViewport").hidden = true;
   status.textContent = "Trazado 3D no disponible para este circuito.";
   return;
  }
  map3DLoad ??= import("./mapa-entrenamientos-3d.js?v=14").then(module=>module.createMap3D(get)).catch(error=>{
   map3DLoad=undefined;
   throw error;
  });
  map3D = await map3DLoad;
  if (meeting!==current || get("map3DPanel").hidden) return;
  get("map3DViewport").hidden = false;
  const circuit={name:current.Location ?? current.Circuit?.ShortName,id:course.properties.id,points:course.geometry.coordinates};
  raceTower.setCircuit(circuit);
  map3D.setContext(circuit);
  map3D.setRaceFlags(trackFlags);
  liveEstimate.setMap(map3D,course.properties.id);
  comparison.setMap(map3D,true);
  displayedMeeting = current;
  map3D.show();
 } catch {
  if (meeting===current) status.textContent = "No se pudo abrir el mapa 3D.";
 }
}

async function refresh() {
 if (busy) return;
 busy = true;
 try {
  const {base,data} = await liveData();
  const name = String(data.Session.Name ?? data.Session.Type ?? "");
  if (!/qualif|shootout/i.test(name)) {
   liveEstimate.reset();
   if (lastSnapshot) render(lastSnapshot,false);
   else {
    liveCommentary.suspend("Esperando la próxima clasificación.");
    get("status").textContent = "Sesión del receptor · "+nombreSesion(name);
    get("phaseStatus").textContent = "Esperando la próxima clasificación.";
   }
   return;
  }
  const receivedAt = Date.now();
  liveEstimate.update(data,data.Session,receivedAt);
  const prior = lastSnapshot?.data.Session.Key===data.Session.Key ? lastSnapshot : null;
  const snapshot = {data,receivedAt,events:prior?.events,clockMessages:prior?.clockMessages,bestSectors:bestSectorTimes(data,prior?.bestSectors),weather:prior?.weather};
  render(snapshot,true);
  await Promise.allSettled([
   read(base,"race-control").then(fia=>{
    snapshot.events = fia.RaceControl ?? fia.Messages;
    snapshot.clockMessages = clockEvents(snapshot.events,prior?.clockMessages);
    render(snapshot,true);
   }),
   read(base,"weather").then(weather=>{
    snapshot.weather=weather;
    get("map3DWeather").textContent=textoMeteorologiaMapa(weather);
   })
  ]);
  if (String(data.Session.SessionStatus).toLowerCase()!=="inactive") {
   lastSnapshot = snapshot;
   try { sessionStorage.setItem(snapshotKey,JSON.stringify(snapshot)); } catch {}
  }
 } catch {
  liveEstimate.reset();
  if (lastSnapshot) render(lastSnapshot,false);
  else {
   liveCommentary.suspend("Buscando datos recientes de clasificación…");
   get("status").textContent = "Buscando datos recientes del receptor…";
   raceTower.render("Esperando datos recientes de clasificación.");
  }
 } finally {
  busy = false;
 }
}

get("map3DButton").onclick = () => {
 if (!get("map3DPanel").hidden) {
  get("map3DPanel").scrollIntoView({block:"nearest"});
  return;
 }
 get("map3DPanel").hidden = false;
 get("map3DButton").setAttribute("aria-expanded","true");
 void showCircuit();
};
get("map3DClose").onclick = () => {
 get("map3DPanel").hidden = true;
 get("map3DButton").setAttribute("aria-expanded","false");
 map3D?.hide();
 get("map3DButton").focus();
};
get("refresh").onclick = refresh;
if (lastSnapshot) render(lastSnapshot,false);
void refresh();
setInterval(refresh,5000);
setInterval(renderClocks,1000);
