"use strict";

// Longitudes de los sectores publicadas en los planos de la FIA de 2026.
const liveEstimateTracks = {
 "ae-2009":[1.203/5.281,2.349/5.281,1.729/5.281],
 "qa-2004":[2.075/5.419,1.594/5.419,1.750/5.419]
};

function createLivePositionEstimate(button) {
 const estimatedDrivers = new Map();
 let estimateSession, map, lengths;
 let estimateReceivedAt = 0;

 function seconds(value) {
  if (value && typeof value === "object") value = value.Value;
  if (typeof value === "string" && /^\d+:\d\d(?:\.\d+)?$/.test(value.trim())) {
   const [minutes,secs] = value.trim().split(":").map(Number);
   return minutes*60+secs;
  }
  const time = Number(value);
  return Number.isFinite(time) && time>0 ? time : null;
 }

 function number(value) {
  return value != null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
 }

 function clearEstimates() {
  estimateSession = null;
  estimateReceivedAt = 0;
  estimatedDrivers.clear();
 }

 function updateEstimates(data,session,receivedAt) {
  const id = String(session.Key??session.Path??[session.Meeting?.Key,session.StartDate,session.Name].join("|"));
  if (!/^(started|active)$/i.test(session.SessionStatus??"")) {
   clearEstimates();
   updateEstimateButton();
   return;
  }
  if (estimateSession!==id || receivedAt-estimateReceivedAt>20000) clearEstimates();
  // El cruce llega entre dos consultas. Compensamos hasta media consulta de retraso.
  const crossedAt = receivedAt-Math.min(4000,(receivedAt-estimateReceivedAt)/2);
  estimateSession = id;
  estimateReceivedAt = receivedAt;

  const race = /^(?:race|sprint(?: race)?)$/i.test(session.Type ?? "") ||
   /^(?:race|sprint(?: race)?|carrera(?: al sprint)?)$/i.test(session.Name ?? "");
  const currentIds = new Set();
  for (const row of Object.values(data.Lines ?? {})) {
   const driver = String(row?.RacingNumber??"");
   if (!/^\d+$/.test(driver)) continue;
   currentIds.add(driver);
   const previous = estimatedDrivers.get(driver);
   const times = [0,1,2].map(i=>seconds(row.Sectors?.[i]));
   const lastTimes = [0,1,2].map(i=>{
    const time = times[i]??seconds(row.Sectors?.[i]?.PreviousValue)??previous?.lastTimes[i];
    return time>=15 && time<=60 ? time : null;
   });
   const laps = number(row.NumberOfLaps);
   const blocked = row.InPit || row.PitOut || row.Stopped || row.Retired;
   let anchor = null;
   if (previous && !blocked) {
    const passed = times.map((time,i)=>time>=15 && time<=120 && time!==previous.times[i] &&
     (previous.times[i]!=null || time!==previous.previousValues[i]));
    if (laps>previous.laps && previous.laps!=null && seconds(row.LastLapTime)>=45) passed[2]=true;
    const changed = passed.reduce((indices,value,i)=>value?[...indices,i]:indices,[]);
    if (changed.length===1) anchor={sector:changed[0],at:crossedAt};
    if (!changed.length && !previous.blocked) anchor=previous.anchor;
   }
   const position = number(row.Position);
   const gap = row.GapToLeader?.Value ?? row.GapToLeader ?? row.TimeDiffToFastest?.Value ?? row.TimeDiffToFastest;
   const lapsBehind = race ? Number(String(gap ?? "").trim().match(/^\+?([1-9]\d*)\s*(?:L(?:APS?)?|V(?:UELTAS?)?)\.?$/i)?.[1] ?? 0) : 0;
   const name = row.Tla??driver;
   const label = (Number.isInteger(position) && position>0 ? "P"+position+" " : "")+name+
    (lapsBehind ? " +"+lapsBehind+"V" : "");
   estimatedDrivers.set(driver,{
    id:driver,name,label,lapsBehind,color:row.TeamColour,blocked,anchor,times,lastTimes,laps,
    previousValues:[0,1,2].map(i=>seconds(row.Sectors?.[i]?.PreviousValue))
   });
  }
  for (const driver of estimatedDrivers.keys()) {
   if (!currentIds.has(driver)) estimatedDrivers.delete(driver);
  }
  updateEstimateButton();
 }

 function estimateProgress(driver,lengths,now) {
  if (!driver?.anchor || now-estimateReceivedAt>20000) return null;
  const next = (driver.anchor.sector+1)%3;
  const length = lengths[next];
  const start = next===0 ? 0 : next===1 ? lengths[0] : 1-length;
  const expected = driver.lastTimes[next]??95*length;
  const age = (now-driver.anchor.at)/1000;
  if (age>expected+8) return null;
  return start+Math.min(.98,Math.max(0,age/expected))*length;
 }

 const estimate = {
  drivers:()=>estimatedDrivers.values(),
  progress:(id,now)=>lengths ? estimateProgress(estimatedDrivers.get(id),lengths,now) : null,
  active:()=>Boolean(lengths && estimateSession) && Date.now()-estimateReceivedAt<=20000
 };

 function updateEstimateButton() {
  const available = Boolean(lengths && estimateSession);
  button.disabled = !map || !available;
  button.title = lengths ? "Disponible durante una sesión en directo" : "Sin estimación por sectores para este circuito";
  map?.setLiveEstimate(available ? estimate : null);
 }

 button.onclick = () => map?.playLiveEstimate();
 updateEstimateButton();

 return {
  update:updateEstimates,
  reset() {
   clearEstimates();
   updateEstimateButton();
  },
  setMap(nextMap,circuitId) {
   if (map && map!==nextMap) map.setLiveEstimate(null);
   map = nextMap;
   lengths = liveEstimateTracks[circuitId];
   updateEstimateButton();
  }
 };
}
